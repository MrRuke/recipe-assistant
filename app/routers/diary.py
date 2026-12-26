import json
from datetime import date, timedelta

from fastapi import APIRouter, HTTPException

from ..database import sqlite_conn
from ..eaters import find_eaters
from ..food_ai import find_grams_and_foods
from ..food_db import load_foods, load_products
from ..meal_reader import read_meal
from ..nutrition import (
    MEAL_FRACTIONS,
    NUTRIENTS,
    food_key,
    recipe_nutrition,
    split_dish,
)
from ..products import use_written_calories
from ..schemas import DiaryMealInput, DiaryPortionInput, MealToRead
from ..usual_meals import load_usual_meals
from .household import find_member
from .recipes import (
    counted_macros,
    counted_shares,
    find_favorite,
    store_recipe,
    to_favorite,
)

router = APIRouter(prefix="/api/diary", tags=["Diary"])

MEAL_ORDER = {meal: n for n, meal in enumerate(MEAL_FRACTIONS)}
COLUMNS = "id, day, meal, meal_json"
# How far earlier meals are offered again.
LOOK_BACK = timedelta(days=180)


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
        "recipe_id": eaten.get("recipe_id"),
        "snack_id": eaten.get("snack_id"),
        "usual_id": eaten.get("usual_id"),
        **nutrition,
    }


def find_entry(entry_id: int) -> dict:
    row = sqlite_conn.execute(
        f"SELECT {COLUMNS} FROM diary_entries WHERE id = ?", (entry_id,)
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Meal not found")
    return to_entry(row, load_foods())


def meal_json(title: str, ingredients: list[dict], **source) -> str:
    """The stored form; the same shape as a recipe, so the same code counts it."""
    eaten = {"title": title, "ingredients": ingredients, **source}
    if recipe_nutrition(eaten, load_foods()) is None:
        raise HTTPException(status_code=409, detail="A food has no values yet")
    return json.dumps(eaten, ensure_ascii=False)


def checked_meal(form: DiaryMealInput) -> str:
    rows = [{**item.model_dump(exclude_none=True), "amount": ""} for item in form.items]
    source = {} if form.recipe_id is None else {"recipe_id": form.recipe_id}
    return meal_json(form.title, rows, **source)


def portion_rows(recipe: dict, share: float) -> list[dict]:
    """The weighed ingredients in this share of a dish."""
    return [
        {
            "name": row["name"],
            "amount": "",
            "grams": round(row["grams"] * share, 1),
            "grams_source": row["grams_source"],
        }
        for row in recipe["ingredients"]
        if row.get("grams")
    ]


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
        products = [product["name"] for product in load_products()]
        eaten = read_meal(req.text, req.photo_bytes(), req.language, products)
        if not eaten["ingredients"]:
            return {"title": eaten["title"], "items": []}
        find_grams_and_foods(eaten)
        use_written_calories(eaten, req.text)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Could not read the meal: {e}")
    nutrition = recipe_nutrition(eaten, load_foods())
    return {"title": eaten["title"], "items": nutrition["items"]}  # type: ignore


# Before the route with a day, which would take "choices" for one.
@router.get("/{member_id}/choices")
async def get_choices(member_id: int):
    """What this person can add with a few taps: usual meals, saved recipes
    and earlier meals."""
    find_member(member_id)
    foods = load_foods()
    usual_meals = load_usual_meals(foods, member_id)
    listed = {food_key(meal["title"]) for meal in usual_meals}
    since = date.today() - LOOK_BACK
    rows = sqlite_conn.execute(
        f"SELECT {COLUMNS} FROM diary_entries "
        "WHERE member_id = ? AND day >= ? ORDER BY day, id",
        (member_id, since.isoformat()),
    ).fetchall()
    last_eaten: dict[int, int] = {}
    meals: dict[str, dict] = {}
    for order, row in enumerate(rows):
        eaten = json.loads(row[3])
        if "snack_id" in eaten:
            continue
        if "recipe_id" in eaten:
            last_eaten[eaten["recipe_id"]] = order
            continue
        key = food_key(eaten["title"])
        if key in listed:
            continue
        times = meals[key]["times"] + 1 if key in meals else 1
        meals[key] = {"row": row, "times": times, "order": order}
    usual = sorted(meals.values(), key=lambda m: (m["times"], m["order"]), reverse=True)

    recipes = [
        to_favorite(row, foods)
        for row in sqlite_conn.execute(
            "SELECT id, original_query, recipe_json, created_at FROM saved_recipes"
        ).fetchall()
    ]
    recipes.sort(key=lambda r: (last_eaten.get(r["id"], -1), r["id"]), reverse=True)
    return {
        "usual": usual_meals,
        "recipes": [to_recipe_choice(recipe, member_id) for recipe in recipes],
        "meals": [to_meal_choice(meal["row"], foods) for meal in usual],
    }


def to_recipe_choice(favorite: dict, member_id: int) -> dict:
    recipe, nutrition = favorite["recipe_data"], favorite["nutrition"]
    return {
        "recipe_id": favorite["id"],
        "title": recipe["title"],
        "servings": recipe.get("servings"),
        "count": (recipe.get("eaten_portions") or {}).get(str(member_id)),
        "dish_kcal": (nutrition and nutrition["macros"]["calories"]) or None,
    }


def to_meal_choice(row: tuple, foods: dict) -> dict:
    entry = to_entry(row, foods)
    return {
        "title": entry["title"],
        "meal": entry["meal"],
        "calories": entry["macros"]["calories"],
        "items": [
            {
                key: item[key]
                for key in ("name", "grams", "grams_source", "values")
                if key in item
            }
            for item in entry["items"]
        ],
    }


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
    rows = portion_rows(recipe, share)
    eaten = meal_json(recipe["title"], rows, recipe_id=form.recipe_id)
    entry = add_entry(member_id, day, form.meal, eaten)
    if form.count is not None:
        counts = {**(recipe.get("eaten_portions") or {}), str(member_id): form.count}
        store_recipe(form.recipe_id, {**recipe, "eaten_portions": counts})
    return entry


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
    entry = find_entry(entry_id)
    with sqlite_conn:
        sqlite_conn.execute("DELETE FROM diary_entries WHERE id = ?", (entry_id,))
        # A snack that was not eaten after all goes back to the fridge.
        sqlite_conn.execute(
            "UPDATE snacks SET count = count + 1 WHERE id = ?", (entry["snack_id"],)
        )
    return {"status": "success"}
