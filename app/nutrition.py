"""Calorie and portion arithmetic. No AI, no database, no network."""

import re

NUTRIENTS = {
    "calories": "kcal",
    "protein_g": "protein_g",
    "fat_g": "fat_g",
    "carbs_g": "carbs_g",
}
ACTIVITY_FACTORS = {
    "sedentary": 1.2,
    "light": 1.375,
    "moderate": 1.55,
    "active": 1.725,
    "very_active": 1.9,
}
GOAL_OFFSETS = {"lose": -400, "maintain": 0, "gain": 300}
LOWEST_WEIGHT_LOSS_KCAL = 1200
MEAL_FRACTIONS = {"breakfast": 0.25, "lunch": 0.30, "dinner": 0.35, "snack": 0.10}

_GRAMS = re.compile(
    r"^\s*(\d+(?:[.,]\d+)?)\s*(кг|kg|гр|г|g)(?![^\W\d_])", re.IGNORECASE
)


def parse_grams(amount: str) -> float | None:
    """Reads amounts such as "300 г"; None for anything that needs a judgement."""
    match = _GRAMS.match(amount)
    if not match:
        return None
    number = float(match[1].replace(",", "."))
    return number * 1000 if match[2].lower() in ("кг", "kg") else number


def food_key(name: str) -> str:
    """Spelling differences that do not make a different food."""
    return " ".join(name.casefold().split())


def recipe_nutrition(recipe: dict, foods: dict[str, dict]) -> dict | None:
    """Totals for the whole dish, or None while an ingredient is unresolved."""
    items = []
    totals = dict.fromkeys(NUTRIENTS, 0.0)
    for row in recipe.get("ingredients", []):
        source, grams = row.get("grams_source"), row.get("grams")
        food = foods.get(food_key(row["name"]))
        if source is None or (grams and food is None):
            return None
        kcal = None
        if grams is not None:
            parts = {
                total: grams * food[column] / 100 if food and grams else 0
                for total, column in NUTRIENTS.items()
            }
            for total, value in parts.items():
                totals[total] += value
            kcal = round(parts["calories"])
        items.append(
            {
                "name": row["name"],
                "amount": row["amount"],
                "grams": grams,
                "grams_source": source,
                "kcal": kcal,
                "food": food,
            }
        )
    if all(item["grams"] is None for item in items):
        return None
    return {"macros": scale_macros(totals, 1), "items": items}


def scale_macros(macros: dict, share: float) -> dict:
    return {name: round(value * share) for name, value in macros.items()}


def daily_kcal(person: dict) -> int:
    """The person's own number, or Mifflin-St Jeor adjusted for activity and goal."""
    if person["own_daily_kcal"]:
        return person["own_daily_kcal"]
    bmr = (
        10 * person["weight_kg"]
        + 6.25 * person["height_cm"]
        - 5 * person["age"]
        + (5 if person["sex"] == "male" else -161)
    )
    kcal = bmr * ACTIVITY_FACTORS[person["activity"]] + GOAL_OFFSETS[person["goal"]]
    if person["goal"] == "lose":
        kcal = max(kcal, LOWEST_WEIGHT_LOSS_KCAL)
    return round(kcal)


def meal_target(daily: int, meal: str) -> int:
    return round(daily * MEAL_FRACTIONS[meal])


def split_dish(dish_kcal: float, targets: list[int]) -> tuple[list[float], float]:
    """Each person's share of the dish (0 to 1), and the share left over."""
    # When the dish is smaller than the targets, the targets only set the proportions.
    whole = max(dish_kcal, sum(targets))
    return [target / whole for target in targets], (whole - sum(targets)) / whole
