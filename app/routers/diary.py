import json
from datetime import date, timedelta

from fastapi import APIRouter, HTTPException

from ..database import sqlite_conn
from ..eaters import find_eaters
from ..food_ai import find_grams_and_foods
from ..food_db import load_foods
from ..meal_reader import read_meal
from ..nutrition import (
    MEAL_FRACTIONS,
    NUTRIENTS,
    recipe_nutrition,
    split_dish,
)
from ..schemas import DiaryMealInput, DiaryPortionInput, MealToRead
from .household import find_member
from .recipes import counted_macros, counted_shares, find_favorite

router = APIRouter(prefix="/api/diary", tags=["Diary"])

MEAL_ORDER = {meal: n for n, meal in enumerate(MEAL_FRACTIONS)}
COLUMNS = "id, day, meal, meal_json"


def to_entry(row: tuple, foods: dict) -> dict:
    eaten = json.loads(row[3])
    nutrition = recipe_nutrition(eaten, foods) or {
        "macros": dict.fromkeys(NUTRIENTS, 0),
        "items": [],
    }
    return {
        "id": row[0],
        "day": row[1],
        "meal": row[2],
        "title": eaten["title"],
        **nutrition,
    }


def find_entry(entry_id: int) -> dict:
    row = sqlite_conn.execute(
        f"SELECT {COLUMNS} FROM diary_entries WHERE id = ?", (entry_id,)
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Meal not found")
    return to_entry(row, load_foods())


def meal_json(title: str, ingredients: list[dict]) -> str:
    """The stored form; the same shape as a recipe, so the same code counts it."""
    eaten = {"title": title, "ingredients": ingredients}
    if recipe_nutrition(eaten, load_foods()) is None:
        raise HTTPException(status_code=409, detail="A food has no values yet")
    return json.dumps(eaten, ensure_ascii=False)


def checked_meal(form: DiaryMealInput) -> str:
    rows = [{**item.model_dump(), "amount": ""} for item in form.items]
    return meal_json(form.title, rows)


def add_entry(member_id: int, day: date, meal: str, eaten: str) -> dict:
    with sqlite_conn:
        cursor = sqlite_conn.execute(
            "INSERT INTO diary_entries (member_id, day, meal, meal_json) VALUES (?, ?, ?, ?)",
            (member_id, day.isoformat(), meal, eaten),
        )
    return find_entry(cursor.lastrowid)  # type: ignore


# A plain function, so FastAPI runs the slow Gemini calls off the event loop.
@router.post("/read")
def read_eaten_meal(req: MealToRead):
    """Turns text or a photo into foods to check. Adds nothing to the diary."""
    try:
        eaten = read_meal(req.text, req.photo_bytes(), req.language)
        if not eaten["ingredients"]:
            return {"title": eaten["title"], "items": []}
        find_grams_and_foods(eaten)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Could not read the meal: {e}")
    nutrition = recipe_nutrition(eaten, load_foods())
    return {"title": eaten["title"], "items": nutrition["items"]}  # type: ignore


@router.get("/{member_id}/{day}")
async def get_day(member_id: int, day: date):
    member = find_member(member_id)
    foods = load_foods()
    start = day - timedelta(days=6)
    rows = sqlite_conn.execute(
        f"SELECT {COLUMNS} FROM diary_entries "
        "WHERE member_id = ? AND day BETWEEN ? AND ? ORDER BY id",
        (member_id, start.isoformat(), day.isoformat()),
    ).fetchall()
    week = {(start + timedelta(days=n)).isoformat(): [] for n in range(7)}
    for row in rows:
        week[row[1]].append(to_entry(row, foods))
    entries = sorted(week[day.isoformat()], key=lambda e: MEAL_ORDER[e["meal"]])
    return {
        "day": day.isoformat(),
        "target_kcal": member["daily_kcal"],
        "macros": {
            name: sum(entry["macros"][name] for entry in entries) for name in NUTRIENTS
        },
        "entries": entries,
        "week": [
            {
                "day": name,
                "calories": sum(e["macros"]["calories"] for e in eaten)
                if eaten
                else None,
            }
            for name, eaten in week.items()
        ],
    }


@router.post("/{member_id}/{day}")
async def add_meal(member_id: int, day: date, form: DiaryMealInput):
    find_member(member_id)
    return add_entry(member_id, day, form.meal, checked_meal(form))


@router.post("/{member_id}/{day}/portion")
async def add_portion(member_id: int, day: date, form: DiaryPortionInput):
    """Adds this person's share of a saved recipe, as the portions screen shows it."""
    if member_id not in form.member_ids:
        raise HTTPException(status_code=422, detail="This person is not eating")
    favorite = find_favorite(form.recipe_id)
    members = find_eaters(form.member_ids, form.meal, day if form.fit else None)
    recipe, calories = favorite["recipe_data"], counted_macros(favorite)["calories"]
    if form.count is not None:
        share = counted_shares(recipe, [form.count])[0][0]
    else:
        targets = [member["target_kcal"] for member in members]
        shares, _ = split_dish(calories, targets)
        share = next(s for m, s in zip(members, shares) if m["id"] == member_id)
    rows = [
        {
            "name": row["name"],
            "amount": "",
            "grams": round(row["grams"] * share, 1),
            "grams_source": row["grams_source"],
        }
        for row in recipe["ingredients"]
        if row.get("grams")
    ]
    return add_entry(member_id, day, form.meal, meal_json(recipe["title"], rows))


@router.put("/entries/{entry_id}")
async def change_meal(entry_id: int, form: DiaryMealInput):
    find_entry(entry_id)
    with sqlite_conn:
        sqlite_conn.execute(
            "UPDATE diary_entries SET meal = ?, meal_json = ? WHERE id = ?",
            (form.meal, checked_meal(form), entry_id),
        )
    return find_entry(entry_id)


@router.delete("/entries/{entry_id}")
async def remove_meal(entry_id: int):
    find_entry(entry_id)
    with sqlite_conn:
        sqlite_conn.execute("DELETE FROM diary_entries WHERE id = ?", (entry_id,))
    return {"status": "success"}
