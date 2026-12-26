import json
import logging
import re
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Body, HTTPException, Query
from pydantic import Field

from ..ai_service import (
    generate_recipe_from_ai,
    parse_recipe_text,
    refine_recipe_with_ai,
)
from ..database import sqlite_conn
from ..eaters import find_eaters
from ..food_ai import estimate_cooked_weight, fill_grams, find_grams_and_foods
from ..food_db import load_foods, load_products
from ..nutrition import (
    adapt_recipe,
    count_shares,
    raw_weight,
    recipe_nutrition,
    scale_cooked_weight,
    scale_macros,
    split_dish,
    with_estimated_weight,
)
from ..recipe_edits import apply_edit, new_own_recipe
from ..schemas import (
    CookedWeightInput,
    GenerateRequest,
    GramsInput,
    Meal,
    ParseRequest,
    RecipeInput,
    RefineRequest,
    SaveRequest,
)

router = APIRouter(prefix="/api/recipes", tags=["Recipes"])


logger = logging.getLogger(__name__)

_NAMED_CALORIES = re.compile(r"\d\s*(ккал|калор|k?cal)", re.IGNORECASE)


def recipe_total(request: str, members: list[dict]) -> int | None:
    """The calories to aim for; None when the request names its own or nobody is chosen."""
    if not members or _NAMED_CALORIES.search(request):
        return None
    return sum(member["target_kcal"] for member in members)


def portion_recipe(
    recipe: dict, members: list[dict], meal: str, total_kcal: int | None
) -> dict:
    """Counts a new recipe, scales it to the total and shares it. Does not save it."""
    if members:
        recipe = {**recipe, "servings": len(members)}
    cooked_weight = recipe.pop("cooked_weight_g", None)
    try:
        recipe = fill_grams(recipe, find_grams_and_foods(recipe))
        recipe = with_estimated_weight(recipe, cooked_weight)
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
        "portions": share_dish(nutrition["macros"], recipe, members)  # type: ignore
        if members
        else None,
    }


# Plain functions, so FastAPI runs the slow Gemini calls off the event loop.
@router.post("/generate")
def generate_recipe(req: GenerateRequest):
    members = find_eaters(req.member_ids, req.meal, req.day)
    total = recipe_total(req.query, members)
    products = [product["name"] for product in load_products()]
    recipe = generate_recipe_from_ai(req.query, len(members) or None, total, products)
    return portion_recipe(recipe, members, req.meal, total)


@router.post("/refine")
def refine_recipe(req: RefineRequest):
    members = find_eaters(req.member_ids, req.meal, req.day)
    total = recipe_total(f"{req.query}\n{req.refinement}", members)
    recipe = refine_recipe_with_ai(
        req.current_recipe,
        req.refinement,
        len(members) or None,
        total,
        [product["name"] for product in load_products()],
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
    counted = store_recipe(recipe_id, fill_grams(recipe, estimates))
    try:
        return add_estimated_weight(counted)
    except Exception:
        # The calories are what was asked for; the grams can be estimated later.
        logger.exception("Could not estimate the cooked weight")
        return find_favorite(recipe_id)


def add_estimated_weight(favorite: dict) -> dict:
    """Asks AI what the cooked dish weighs, unless that is known already."""
    asked = favorite["recipe_data"]
    if asked.get("cooked_weight_g") or not raw_weight(asked):
        return favorite
    grams = estimate_cooked_weight(asked)
    current = find_favorite(favorite["id"])
    recipe = current["recipe_data"]
    # Edited or weighed while Gemini was working.
    if recipe["ingredients"] != asked["ingredients"] or recipe.get("cooked_weight_g"):
        return current
    return store_recipe(favorite["id"], with_estimated_weight(recipe, grams))


# A plain function, so FastAPI runs the slow Gemini call off the event loop.
@router.post("/favorites/{recipe_id}/cooked-weight")
def estimate_weight(recipe_id: int):
    favorite = find_favorite(recipe_id)
    counted_macros(favorite)
    try:
        favorite = add_estimated_weight(favorite)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Could not estimate: {e}")
    if not favorite["recipe_data"].get("cooked_weight_g"):
        raise HTTPException(status_code=500, detail="No likely estimate")
    return favorite


@router.put("/favorites/{recipe_id}/cooked-weight")
async def save_weight(recipe_id: int, form: CookedWeightInput):
    recipe = find_favorite(recipe_id)["recipe_data"]
    weighed = {"cooked_weight_g": form.grams, "cooked_weight_source": "own"}
    return store_recipe(recipe_id, {**recipe, **weighed})


@router.put("/favorites/{recipe_id}/grams")
async def correct_grams(recipe_id: int, correction: GramsInput):
    recipe = find_favorite(recipe_id)["recipe_data"]
    rows = recipe["ingredients"]
    index = correction.index
    if index >= len(rows) or rows[index]["name"] != correction.name:
        raise HTTPException(status_code=409, detail="The recipe has changed")
    before = raw_weight(recipe)
    rows[index].update(grams=correction.grams, grams_source="own")
    if recipe.get("cooked_weight_source") == "ai" and before:
        recipe = scale_cooked_weight(recipe, raw_weight(recipe) / before)
    return store_recipe(recipe_id, recipe)


MemberIds = Annotated[list[int], Query(min_length=1)]


def counted_macros(favorite: dict) -> dict:
    nutrition = favorite["nutrition"]
    if not nutrition or not nutrition["macros"]["calories"]:
        raise HTTPException(status_code=409, detail="Calculate the calories first")
    return nutrition["macros"]


def counted_shares(recipe: dict, counts: list[float]) -> tuple[list[float], float]:
    servings = recipe.get("servings")
    if not servings:
        raise HTTPException(status_code=409, detail="Say how many portions it makes")
    if sum(counts) > servings:
        raise HTTPException(status_code=422, detail="The dish makes fewer portions")
    return count_shares(counts, servings)


def share_dish(
    macros: dict,
    recipe: dict,
    members: list[dict],
    counted: tuple[list[float], float] | None = None,
) -> dict:
    """Shares by the people's targets, or by portions they counted themselves."""
    targets = [member["target_kcal"] for member in members]
    shares, leftover = counted or split_dish(macros["calories"], targets)

    servings = recipe.get("servings")
    cooked = recipe.get("cooked_weight_g")
    estimated = recipe.get("cooked_weight_source") == "ai"

    def grams(share: float) -> int | None:
        if not cooked:
            return None
        # A guess must not look exact.
        return round(cooked * share / 10) * 10 if estimated else round(cooked * share)

    return {
        "cooked": {"grams": round(cooked), "estimated": estimated} if cooked else None,
        "portions": [
            {
                "member_id": member["id"],
                "name": member["name"],
                "target_kcal": target,
                "today": member["today"],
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
            "portions": round(leftover * servings, 1) if counted and servings else None,
        }
        if round(leftover * 100)  # rounded grams can leave a few kcal
        else None,
    }


def adapt_favorite(
    favorite: dict, member_ids: list[int], meal: str, day: date | None
) -> dict:
    """The adapted recipe with the numbers behind it; nothing is stored."""
    calories = counted_macros(favorite)["calories"]
    members = find_eaters(member_ids, meal, day)
    target = sum(member["target_kcal"] for member in members)
    recipe = adapt_recipe(favorite["recipe_data"], target / calories)
    recipe.pop("eaten_portions", None)  # they counted portions of the old size
    return {
        "factor": target / calories,
        "target_kcal": target,
        "recipe": {**recipe, "adapted": meal, "servings": len(members)},
    }


@router.get("/favorites/{recipe_id}/adapted")
async def preview_adapted(
    recipe_id: int, member_ids: MemberIds, meal: Meal, day: date | None = None
):
    favorite = find_favorite(recipe_id)
    adapted = adapt_favorite(favorite, member_ids, meal, day)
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
async def save_adapted(
    recipe_id: int, member_ids: MemberIds, meal: Meal, day: date | None = None
):
    favorite = find_favorite(recipe_id)
    adapted = adapt_favorite(favorite, member_ids, meal, day)
    return add_recipe(favorite["original_query"], adapted["recipe"])


@router.get("/favorites/{recipe_id}/portions")
async def get_portions(
    recipe_id: int,
    member_ids: MemberIds,
    meal: Meal,
    day: date | None = None,
    counts: Annotated[list[Annotated[float, Field(ge=0)]] | None, Query()] = None,
):
    """`counts` holds the portions each of `member_ids` eats, in the same order."""
    favorite = find_favorite(recipe_id)
    macros, recipe = counted_macros(favorite), favorite["recipe_data"]
    members = find_eaters(member_ids, meal, day)
    if counts is None:
        return share_dish(macros, recipe, members)
    if len(counts) != len(members):
        raise HTTPException(status_code=422, detail="Give one number per person")
    counted = counted_shares(recipe, counts)
    return share_dish(macros, recipe, members, counted)


@router.put("/favorites/{recipe_id}/servings")
async def set_servings(
    recipe_id: int, servings: Annotated[int, Body(embed=True, ge=1, le=1000)]
):
    recipe = find_favorite(recipe_id)["recipe_data"]
    return store_recipe(recipe_id, {**recipe, "servings": servings})


@router.put("/favorites/{recipe_id}/eaten-portions")
async def remember_eaten_portions(
    recipe_id: int, counts: dict[int, Annotated[float, Field(gt=0, le=100)]]
):
    recipe = find_favorite(recipe_id)["recipe_data"]
    return store_recipe(recipe_id, {**recipe, "eaten_portions": counts})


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
