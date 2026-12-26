import json
import os
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from ..ai_service import (
    generate_recipe_from_ai,
    parse_recipe_text,
    refine_recipe_with_ai,
)
from ..config import CATALOG_PATH
from ..database import sqlite_conn
from ..food_ai import fill_grams, find_grams_and_foods
from ..food_db import load_foods
from ..nutrition import meal_target, recipe_nutrition, scale_macros, split_dish
from ..recipe_edits import apply_edit, new_own_recipe
from ..schemas import (
    GenerateRequest,
    GramsInput,
    Meal,
    ParseRequest,
    RecipeInput,
    RefineRequest,
    SaveRequest,
)
from .household import find_member

router = APIRouter(prefix="/api/recipes", tags=["Recipes"])


@router.post("/generate")
async def generate_recipe(req: GenerateRequest):
    return generate_recipe_from_ai(req.query)


@router.post("/refine")
async def refine_recipe(req: RefineRequest):
    return refine_recipe_with_ai(req.current_recipe, req.refinement)


@router.post("/save")
async def save_recipe(req: SaveRequest):
    try:
        cursor = sqlite_conn.cursor()
        cursor.execute(
            "INSERT INTO saved_recipes (original_query, recipe_json) VALUES (?, ?)",
            (req.original_query, json.dumps(req.recipe_data, ensure_ascii=False)),
        )
        sqlite_conn.commit()
        return {"status": "success", "message": "Рецепт сохранен"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ошибка БД: {str(e)}")


# A plain function, so FastAPI runs the slow Gemini call off the event loop.
@router.post("/parse")
def parse_recipe(req: ParseRequest):
    return parse_recipe_text(req.text)


def to_favorite(row: tuple, foods: dict) -> dict:
    recipe = json.loads(row[2])
    return {
        "id": row[0],
        "original_query": row[1],
        "recipe_data": recipe,
        "created_at": row[3],
        "nutrition": recipe_nutrition(recipe, foods),
    }


def find_favorite(recipe_id: int) -> dict:
    row = sqlite_conn.execute(
        "SELECT id, original_query, recipe_json, created_at FROM saved_recipes WHERE id = ?",
        (recipe_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Recipe not found")
    return to_favorite(row, load_foods())


def store_recipe(recipe_id: int, recipe: dict) -> dict:
    with sqlite_conn:
        sqlite_conn.execute(
            "UPDATE saved_recipes SET recipe_json = ? WHERE id = ?",
            (json.dumps(recipe, ensure_ascii=False), recipe_id),
        )
    return find_favorite(recipe_id)


@router.post("/own")
async def create_own_recipe(form: RecipeInput):
    with sqlite_conn:
        cursor = sqlite_conn.execute(
            "INSERT INTO saved_recipes (original_query, recipe_json) VALUES (?, ?)",
            ("", json.dumps(new_own_recipe(form), ensure_ascii=False)),
        )
    return find_favorite(cursor.lastrowid)  # type: ignore


@router.put("/favorites/{recipe_id}")
async def update_favorite(recipe_id: int, form: RecipeInput):
    recipe = apply_edit(find_favorite(recipe_id)["recipe_data"], form)
    return store_recipe(recipe_id, recipe)


# A plain function, so FastAPI runs the slow Gemini calls off the event loop.
@router.post("/favorites/{recipe_id}/nutrition")
def calculate_nutrition(recipe_id: int):
    recipe = find_favorite(recipe_id)["recipe_data"]
    try:
        estimates = find_grams_and_foods(recipe)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Could not calculate: {e}")
    # Read again: the recipe may have been edited while Gemini was working.
    recipe = find_favorite(recipe_id)["recipe_data"]
    return store_recipe(recipe_id, fill_grams(recipe, estimates))


@router.put("/favorites/{recipe_id}/grams")
async def correct_grams(recipe_id: int, correction: GramsInput):
    recipe = find_favorite(recipe_id)["recipe_data"]
    rows = recipe["ingredients"]
    index = correction.index
    if index >= len(rows) or rows[index]["name"] != correction.name:
        raise HTTPException(status_code=409, detail="The recipe has changed")
    rows[index].update(grams=correction.grams, grams_source="own")
    return store_recipe(recipe_id, recipe)


@router.get("/favorites/{recipe_id}/portions")
async def get_portions(
    recipe_id: int,
    member_ids: Annotated[list[int], Query(min_length=1)],
    meal: Meal,
    cooked_weight_g: Annotated[float | None, Query(gt=0, le=50_000)] = None,
):
    nutrition = find_favorite(recipe_id)["nutrition"]
    if not nutrition or not nutrition["macros"]["calories"]:
        raise HTTPException(status_code=409, detail="Calculate the calories first")
    macros = nutrition["macros"]
    members = [find_member(member_id) for member_id in dict.fromkeys(member_ids)]
    targets = [meal_target(member["daily_kcal"], meal) for member in members]
    shares, leftover = split_dish(macros["calories"], targets)

    def grams(share: float) -> int | None:
        return round(cooked_weight_g * share) if cooked_weight_g else None

    return {
        "portions": [
            {
                "member_id": member["id"],
                "name": member["name"],
                "target_kcal": target,
                "percent": round(share * 100),
                "macros": scale_macros(macros, share),
                "grams": grams(share),
            }
            for member, target, share in zip(members, targets, shares)
        ],
        "leftover": {
            "percent": round(leftover * 100),
            "calories": round(macros["calories"] * leftover),
            "grams": grams(leftover),
        }
        if leftover
        else None,
    }


@router.get("/favorites")
async def get_favorites():
    try:
        cursor = sqlite_conn.cursor()
        cursor.execute(
            "SELECT id, original_query, recipe_json, created_at FROM saved_recipes ORDER BY id DESC"
        )
        rows = cursor.fetchall()

        foods = load_foods()
        return {"favorites": [to_favorite(row, foods) for row in rows]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ошибка чтения БД: {str(e)}")


@router.delete("/favorites/{recipe_id}")
async def delete_favorite(recipe_id: int):
    try:
        cursor = sqlite_conn.cursor()
        cursor.execute("DELETE FROM saved_recipes WHERE id = ?", (recipe_id,))
        sqlite_conn.commit()
        return {"status": "success", "message": "Рецепт удален из избранного"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ошибка БД: {str(e)}")


@router.get("/catalog")
async def get_catalog():
    if not os.path.exists(CATALOG_PATH):
        return {"catalog": []}
    try:
        with open(CATALOG_PATH, "r", encoding="utf-8") as f:
            catalog = json.load(f)
        return {"catalog": catalog}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ошибка каталога: {str(e)}")
