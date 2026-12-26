import json
import logging
import re
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from ..ai_service import (
    generate_recipe_from_ai,
    parse_recipe_text,
    refine_recipe_with_ai,
)
from ..database import sqlite_conn
from ..food_ai import fill_grams, find_grams_and_foods
from ..food_db import load_foods
from ..nutrition import (
    adapt_recipe,
    meal_target,
    recipe_nutrition,
    scale_macros,
    split_dish,
)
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


logger = logging.getLogger(__name__)

_NAMED_CALORIES = re.compile(r"\d\s*(ккал|калор|k?cal)", re.IGNORECASE)


def recipe_total(request: str, members: list[dict], meal: str) -> int | None:
    """The calories to aim for; None when the request names its own or nobody is chosen."""
    if not members or _NAMED_CALORIES.search(request):
        return None
    return sum(meal_target(member["daily_kcal"], meal) for member in members)


def portion_recipe(
    recipe: dict, members: list[dict], meal: str, total_kcal: int | None
) -> dict:
    """Counts a new recipe, scales it to the total and shares it. Does not save it."""
    if members:
        recipe = {**recipe, "servings": len(members)}
    try:
        recipe = fill_grams(recipe, find_grams_and_foods(recipe))
    except Exception:
        # The recipe is still useful; its calories stay marked as an AI estimate.
        logger.exception("Could not count the calories of a new recipe")
        return {"recipe_data": recipe, "nutrition": None, "portions": None}

    foods = load_foods()
    nutrition = recipe_nutrition(recipe, foods)
    if not nutrition or not nutrition["macros"]["calories"]:
        return {"recipe_data": recipe, "nutrition": nutrition, "portions": None}
    if total_kcal:
        factor = total_kcal / nutrition["macros"]["calories"]
        recipe = {**adapt_recipe(recipe, factor), "adapted": meal}
        nutrition = recipe_nutrition(recipe, foods)
    return {
        "recipe_data": recipe,
        "nutrition": nutrition,
        "portions": share_dish(nutrition["macros"], members, meal)  # type: ignore
        if members
        else None,
    }


# Plain functions, so FastAPI runs the slow Gemini calls off the event loop.
@router.post("/generate")
def generate_recipe(req: GenerateRequest):
    members = find_eaters(req.member_ids)
    total = recipe_total(req.query, members, req.meal)
    recipe = generate_recipe_from_ai(req.query, len(members) or None, total)
    return portion_recipe(recipe, members, req.meal, total)


@router.post("/refine")
def refine_recipe(req: RefineRequest):
    members = find_eaters(req.member_ids)
    total = recipe_total(f"{req.query}\n{req.refinement}", members, req.meal)
    recipe = refine_recipe_with_ai(
        req.current_recipe, req.refinement, len(members) or None, total
    )
    return portion_recipe(recipe, members, req.meal, total)


@router.post("/save")
async def save_recipe(req: SaveRequest):
    return add_recipe(req.original_query, req.recipe_data)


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


def add_recipe(original_query: str, recipe: dict) -> dict:
    with sqlite_conn:
        cursor = sqlite_conn.execute(
            "INSERT INTO saved_recipes (original_query, recipe_json) VALUES (?, ?)",
            (original_query, json.dumps(recipe, ensure_ascii=False)),
        )
    return find_favorite(cursor.lastrowid)  # type: ignore


@router.post("/own")
async def create_own_recipe(form: RecipeInput):
    return add_recipe("", new_own_recipe(form))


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


MemberIds = Annotated[list[int], Query(min_length=1)]


def counted_macros(favorite: dict) -> dict:
    nutrition = favorite["nutrition"]
    if not nutrition or not nutrition["macros"]["calories"]:
        raise HTTPException(status_code=409, detail="Calculate the calories first")
    return nutrition["macros"]


def find_eaters(member_ids: list[int]) -> list[dict]:
    return [find_member(member_id) for member_id in dict.fromkeys(member_ids)]


def share_dish(
    macros: dict, members: list[dict], meal: str, cooked_weight_g: float | None = None
) -> dict:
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
        if round(leftover * 100)  # rounded grams can leave a few kcal
        else None,
    }


def adapt_favorite(favorite: dict, member_ids: list[int], meal: str) -> dict:
    """The adapted recipe with the numbers behind it; nothing is stored."""
    calories = counted_macros(favorite)["calories"]
    members = find_eaters(member_ids)
    target = sum(meal_target(member["daily_kcal"], meal) for member in members)
    recipe = adapt_recipe(favorite["recipe_data"], target / calories)
    return {
        "factor": target / calories,
        "target_kcal": target,
        "recipe": {**recipe, "adapted": meal, "servings": len(members)},
    }


@router.get("/favorites/{recipe_id}/adapted")
async def preview_adapted(recipe_id: int, member_ids: MemberIds, meal: Meal):
    favorite = find_favorite(recipe_id)
    adapted = adapt_favorite(favorite, member_ids, meal)
    nutrition = recipe_nutrition(adapted["recipe"], load_foods())
    return {
        "factor": round(adapted["factor"], 2),
        "target_kcal": adapted["target_kcal"],
        "calories": nutrition["macros"]["calories"],  # type: ignore
        "ingredients": [
            {"name": old["name"], "before": old["amount"], "after": new["amount"]}
            for old, new in zip(
                favorite["recipe_data"]["ingredients"], adapted["recipe"]["ingredients"]
            )
        ],
    }


@router.post("/favorites/{recipe_id}/adapted")
async def save_adapted(recipe_id: int, member_ids: MemberIds, meal: Meal):
    favorite = find_favorite(recipe_id)
    adapted = adapt_favorite(favorite, member_ids, meal)
    return add_recipe(favorite["original_query"], adapted["recipe"])


@router.get("/favorites/{recipe_id}/portions")
async def get_portions(
    recipe_id: int,
    member_ids: MemberIds,
    meal: Meal,
    cooked_weight_g: Annotated[float | None, Query(gt=0, le=50_000)] = None,
):
    macros = counted_macros(find_favorite(recipe_id))
    return share_dish(macros, find_eaters(member_ids), meal, cooked_weight_g)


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
