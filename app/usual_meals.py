"""Meals the family always eats the same way: portions of a recipe, foods, or both.

`meal_json` has the shape of a diary meal (`ingredients` with grams), plus `recipe`
(`recipe_id`, `title`, `count`) and `amounts`: what each person ate last, by person id,
with `grams` in the order of the ingredients and null where the usual amount holds.
"""

import json

from .database import sqlite_conn
from .nutrition import food_key, recipe_nutrition


def load_usual_meals(foods, member_id: int | None = None) -> list[dict]:
    """The list by name, with one person's own amounts if a person is given."""
    rows = sqlite_conn.execute("SELECT id, title, meal_json FROM usual_meals")
    meals = [
        _to_usual(usual_id, title, with_amounts(json.loads(text), member_id), foods)
        for usual_id, title, text in rows.fetchall()
    ]
    return sorted(meals, key=lambda meal: food_key(meal["title"]))


def find_stored(usual_id: int) -> tuple[str, dict] | None:
    row = sqlite_conn.execute(
        "SELECT title, meal_json FROM usual_meals WHERE id = ?", (usual_id,)
    ).fetchone()
    return row and (row[0], json.loads(row[1]))


def store_usual(title: str, meal: dict, usual_id: int | None = None) -> int:
    values = (food_key(title), title, json.dumps(meal, ensure_ascii=False))
    with sqlite_conn:
        if usual_id is None:
            return sqlite_conn.execute(
                "INSERT INTO usual_meals (title_key, title, meal_json) VALUES (?, ?, ?)",
                values,
            ).lastrowid  # type: ignore
        sqlite_conn.execute(
            "UPDATE usual_meals SET title_key = ?, title = ?, meal_json = ? WHERE id = ?",
            (*values, usual_id),
        )
    return usual_id


def with_amounts(meal: dict, member_id: int | None) -> dict:
    """The meal with the amounts this person ate last."""
    own = meal["amounts"].get(str(member_id))
    if not own:
        return meal
    rows = [
        row if grams is None else {**row, "grams": grams, "grams_source": "own"}
        for row, grams in zip(meal["ingredients"], own["grams"])
    ]
    recipe = meal["recipe"]
    if recipe and own["count"]:
        recipe = {**recipe, "count": own["count"]}
    return {**meal, "ingredients": rows, "recipe": recipe}


def keep_amounts(old: dict, new: dict) -> dict:
    """Carries over what people ate last, where the usual amount did not change."""

    def key(row: dict) -> tuple:
        return food_key(row["name"]), row["grams"]

    same_recipe = old["recipe"] == new["recipe"]
    amounts = {}
    for member_id, own in old["amounts"].items():
        left = [(key(row), own["grams"][n]) for n, row in enumerate(old["ingredients"])]
        kept = []
        for row in new["ingredients"]:
            match = next((item for item in left if item[0] == key(row)), None)
            if match:
                left.remove(match)
            kept.append(match and match[1])
        count = own["count"] if same_recipe else None
        amounts[member_id] = {"count": count, "grams": kept}
    return {**new, "amounts": amounts}


def _to_usual(usual_id: int, title: str, meal: dict, foods) -> dict:
    counted = recipe_nutrition(meal, foods)
    calories = counted["macros"]["calories"] if counted else 0
    recipe = meal["recipe"] and _recipe_part(meal["recipe"], foods)
    if recipe:
        dish, servings = recipe["dish_kcal"], recipe["servings"]
        calories = (
            round(calories + dish * recipe["count"] / servings)
            if dish and servings
            else None
        )
    return {
        "id": usual_id,
        "title": title,
        "recipe": recipe,
        "items": counted["items"] if counted else [],
        "calories": calories,
    }


def _recipe_part(part: dict, foods) -> dict:
    row = sqlite_conn.execute(
        "SELECT recipe_json FROM saved_recipes WHERE id = ?", (part["recipe_id"],)
    ).fetchone()
    recipe = json.loads(row[0]) if row else {}
    counted = recipe_nutrition(recipe, foods) if row else None
    return {
        "recipe_id": part["recipe_id"],
        "title": recipe.get("title", part["title"]),
        "servings": recipe.get("servings"),
        "count": part["count"],
        "dish_kcal": (counted and counted["macros"]["calories"]) or None,
        "missing": row is None,
    }
