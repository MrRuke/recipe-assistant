"""Usual meals: prepared once, added to the diary with a few taps."""

from fastapi import APIRouter, HTTPException

from ..database import sqlite_conn
from ..food_db import load_foods
from ..nutrition import food_key, recipe_nutrition
from ..schemas import EatUsualMealInput, UsualMealInput
from ..usual_meals import (
    find_stored,
    keep_amounts,
    load_usual_meals,
    store_usual,
    with_amounts,
)
from .diary import add_entry, meal_json, portion_rows
from .household import find_member
from .recipes import counted_macros, counted_shares, find_favorite

router = APIRouter(prefix="/api/usual-meals", tags=["Usual meals"])


def find_usual(usual_id: int) -> tuple[str, dict]:
    stored = find_stored(usual_id)
    if stored is None:
        raise HTTPException(status_code=404, detail="Usual meal not found")
    return stored


def shown(usual_id: int) -> dict:
    return next(m for m in load_usual_meals(load_foods()) if m["id"] == usual_id)


def checked(form: UsualMealInput, usual_id: int | None = None) -> dict:
    same = sqlite_conn.execute(
        "SELECT id FROM usual_meals WHERE title_key = ?", (food_key(form.title),)
    ).fetchone()
    if same and same[0] != usual_id:
        raise HTTPException(status_code=409, detail="This name is already taken")
    recipe = None
    if form.recipe_id is not None:
        favorite = find_favorite(form.recipe_id)
        counted_macros(favorite)
        counted_shares(favorite["recipe_data"], [form.count])  # type: ignore
        title = favorite["recipe_data"]["title"]
        recipe = {"recipe_id": form.recipe_id, "title": title, "count": form.count}
    rows = [{**item.model_dump(exclude_none=True), "amount": ""} for item in form.items]
    if rows and recipe_nutrition({"ingredients": rows}, load_foods()) is None:
        raise HTTPException(status_code=409, detail="A food has no values yet")
    return {"ingredients": rows, "recipe": recipe, "amounts": {}}


@router.get("")
async def get_usual_meals():
    return {"usual_meals": load_usual_meals(load_foods())}


@router.post("")
async def add_usual_meal(form: UsualMealInput):
    return shown(store_usual(form.title, checked(form)))


@router.put("/{usual_id}")
async def change_usual_meal(usual_id: int, form: UsualMealInput):
    _, old = find_usual(usual_id)
    meal = keep_amounts(old, checked(form, usual_id))
    return shown(store_usual(form.title, meal, usual_id))


@router.delete("/{usual_id}")
async def delete_usual_meal(usual_id: int):
    find_usual(usual_id)
    with sqlite_conn:
        sqlite_conn.execute("DELETE FROM usual_meals WHERE id = ?", (usual_id,))
    return {"status": "success"}


@router.post("/{usual_id}/eat")
async def eat_usual_meal(usual_id: int, form: EatUsualMealInput):
    """Adds it to a person's diary and remembers this person's amounts."""
    title, meal = find_usual(usual_id)
    find_member(form.member_id)
    recipe = meal["recipe"]
    if len(form.grams) != len(meal["ingredients"]) or (recipe and form.count is None):
        raise HTTPException(status_code=422, detail="The amounts do not fit the meal")
    # Nothing eaten of a food today says nothing about the next time.
    own = {
        "count": form.count if recipe else None,
        "grams": [grams or None for grams in form.grams],
    }
    amounts = {**meal["amounts"], str(form.member_id): own}
    eaten = with_amounts({**meal, "amounts": amounts}, form.member_id)
    rows = [row for row, grams in zip(eaten["ingredients"], form.grams) if grams]
    if recipe:
        try:
            favorite = find_favorite(recipe["recipe_id"])
        except HTTPException:
            raise HTTPException(status_code=409, detail="Its recipe was deleted")
        counted_macros(favorite)
        share = counted_shares(favorite["recipe_data"], [form.count])[0][0]  # type: ignore
        rows = portion_rows(favorite["recipe_data"], share) + rows
    eaten_json = meal_json(title, rows, usual_id=usual_id)
    entry = add_entry(form.member_id, form.day, form.meal, eaten_json)
    store_usual(title, {**meal, "amounts": amounts}, usual_id)
    return entry
