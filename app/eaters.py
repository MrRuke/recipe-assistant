"""The people eating a meal, and how many calories it should give each of them."""

import json
from datetime import date

from .database import sqlite_conn
from .food_db import load_foods
from .nutrition import fitted_target, meal_target, recipe_nutrition
from .routers.household import find_member


def find_eaters(member_ids: list[int], meal: str, day: date | None) -> list[dict]:
    """With a day, targets follow what each person's diary leaves for the meal."""
    return [
        _with_target(find_member(member_id), meal, day)
        for member_id in dict.fromkeys(member_ids)
    ]


def _with_target(member: dict, meal: str, day: date | None) -> dict:
    daily = member["daily_kcal"]
    usual = meal_target(daily, meal)
    if day is None:
        return {**member, "target_kcal": usual, "today": None}
    eaten = _eaten_at_other_meals(member["id"], meal, day)
    return {
        **member,
        "target_kcal": fitted_target(daily, meal, eaten),
        "today": {
            "eaten_kcal": eaten,
            "left_kcal": daily - (eaten or 0),
            "usual_kcal": usual,
        },
    }


def _eaten_at_other_meals(member_id: int, meal: str, day: date) -> int | None:
    """None when nothing was written down. The meal itself is left out, so that
    logging a portion does not change the portions of that meal."""
    rows = sqlite_conn.execute(
        "SELECT meal_json FROM diary_entries "
        "WHERE member_id = ? AND day = ? AND meal != ?",
        (member_id, day.isoformat(), meal),
    ).fetchall()
    if not rows:
        return None
    foods = load_foods()
    counted = [recipe_nutrition(json.loads(row[0]), foods) for row in rows]
    return sum(eaten["macros"]["calories"] for eaten in counted if eaten)


def eaten_by_day(member_id: int, first: date, last: date) -> dict[date, int]:
    """Calories of each day with something in the diary."""
    foods = load_foods()
    days: dict[date, int] = {}
    for day, eaten in sqlite_conn.execute(
        "SELECT day, meal_json FROM diary_entries "
        "WHERE member_id = ? AND day BETWEEN ? AND ?",
        (member_id, first.isoformat(), last.isoformat()),
    ).fetchall():
        counted = recipe_nutrition(json.loads(eaten), foods)
        kcal = counted["macros"]["calories"] if counted else 0
        days[date.fromisoformat(day)] = days.get(date.fromisoformat(day), 0) + kcal
    return days
