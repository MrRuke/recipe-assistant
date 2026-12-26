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
LOWEST_KCAL = 1200
MEAL_FRACTIONS = {"breakfast": 0.25, "lunch": 0.30, "dinner": 0.35, "snack": 0.10}
MAIN_MEALS = ["breakfast", "lunch", "dinner"]

_GRAMS = re.compile(
    r"^\s*(\d+(?:[.,]\d+)?)\s*(кг|kg|грамм(?:а|ов)?|гр|г|grams?|g)(?![^\W\d_])",
    re.IGNORECASE,
)
# "2 cloves", "1/2 tsp", and what adapting writes: "2.6 cloves (13 g)".
_COUNTED = re.compile(
    r"^\s*(\d+/[1-9]\d*|\d+(?:[.,]\d+)?)\s*([^\d\s(][^\d(]*?)\s*(?:\([\d.]+ [гg]\))?\s*$"
)
_CYRILLIC = re.compile(r"[а-яё]", re.IGNORECASE)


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


def with_kcal(food: dict, kcal: float) -> dict:
    """The food with these calories; protein, fat and carbs keep their proportions."""
    factor = kcal / food["kcal"] if food["kcal"] else 1
    macros = ("protein_g", "fat_g", "carbs_g")
    scaled = {macro: round(food[macro] * factor, 1) for macro in macros}
    return {**food, "kcal": kcal, **scaled}


def recipe_nutrition(recipe: dict, foods) -> dict | None:
    """Totals for the whole dish, or None while an ingredient is unresolved."""
    items = []
    totals = dict.fromkeys(NUTRIENTS, 0.0)
    for row in recipe.get("ingredients", []):
        source, grams = row.get("grams_source"), row.get("grams")
        # A diary row may carry its own values, such as those of a snack.
        food = (
            {"name": row["name"], **row["values"], "source": "own", "usda_name": None}
            if row.get("values")
            else foods.get(food_key(row["name"]))
        )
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
                **({"values": row["values"]} if row.get("values") else {}),
            }
        )
    if all(item["grams"] is None for item in items):
        return None
    return {"macros": scale_macros(totals, 1), "items": items}


def scale_macros(macros: dict, share: float) -> dict:
    return {name: round(value * share) for name, value in macros.items()}


def formula_kcal(person: dict) -> float:
    """Mifflin-St Jeor adjusted for activity and goal."""
    bmr = (
        10 * person["weight_kg"]
        + 6.25 * person["height_cm"]
        - 5 * person["age"]
        + (5 if person["sex"] == "male" else -161)
    )
    return bmr * ACTIVITY_FACTORS[person["activity"]] + GOAL_OFFSETS[person["goal"]]


def daily_kcal(person: dict) -> int:
    """The person's own number, or the formula corrected by what the scales showed."""
    if person["own_daily_kcal"]:
        return person["own_daily_kcal"]
    adjustment = person.get("adjustment_kcal", 0)
    kcal = round(formula_kcal(person)) + adjustment
    if person["goal"] == "lose" or adjustment < 0:
        kcal = max(kcal, LOWEST_KCAL)
    return kcal


def meal_target(daily: int, meal: str) -> int:
    return round(daily * MEAL_FRACTIONS[meal])


def fitted_target(daily: int, meal: str, eaten: int | None) -> int:
    """The meal's part of what is left of the day; the usual one if nothing was logged."""
    usual = meal_target(daily, meal)
    if eaten is None:
        return usual
    left = daily - eaten
    if meal == "snack":
        wanted = min(usual, left)
    else:
        coming = MAIN_MEALS[MAIN_MEALS.index(meal) :]
        wanted = (
            left * MEAL_FRACTIONS[meal] / sum(MEAL_FRACTIONS[later] for later in coming)
        )
    # A forgotten entry must not double a meal, and nobody should skip one.
    return round(min(max(wanted, usual * 0.5), usual * 1.5))


def split_dish(dish_kcal: float, targets: list[int]) -> tuple[list[float], float]:
    """Each person's share of the dish (0 to 1), and the share left over."""
    # When the dish is smaller than the targets, the targets only set the proportions.
    whole = max(dish_kcal, sum(targets))
    return [target / whole for target in targets], (whole - sum(targets)) / whole


def count_shares(counts: list[float], servings: int) -> tuple[list[float], float]:
    """Like split_dish, for people who say how many portions they eat."""
    return [count / servings for count in counts], (servings - sum(counts)) / servings


def raw_weight(recipe: dict) -> float:
    return sum(row.get("grams") or 0 for row in recipe["ingredients"])


def with_estimated_weight(recipe: dict, grams: object) -> dict:
    """Adds AI's guess of the cooked weight, unless it cannot be right."""
    raw = raw_weight(recipe)
    # Meat loses water; soup and grains take up water that is often not listed.
    likely = isinstance(grams, (int, float)) and raw * 0.4 <= grams <= raw * 4
    if not likely or not grams:
        return without_cooked_weight(recipe)
    return {**recipe, "cooked_weight_g": round(grams), "cooked_weight_source": "ai"}


def without_cooked_weight(recipe: dict) -> dict:
    return {
        name: value
        for name, value in recipe.items()
        if name not in ("cooked_weight_g", "cooked_weight_source")
    }


def scale_cooked_weight(recipe: dict, factor: float) -> dict:
    """The weight of another amount of the same dish; no longer a weighed one."""
    grams = round(recipe.get("cooked_weight_g", 0) * factor)
    if not grams:
        return without_cooked_weight(recipe)
    return {**recipe, "cooked_weight_g": grams, "cooked_weight_source": "ai"}


def adapt_recipe(recipe: dict, factor: float) -> dict:
    """The recipe with every calculated ingredient multiplied by the factor."""
    unit = "г" if _CYRILLIC.search(recipe["title"]) else "g"
    rows = [_adapt_row(row, factor, unit) for row in recipe["ingredients"]]
    # The recipe's own macros were an estimate for the old amounts.
    return {
        **scale_cooked_weight(recipe, factor),
        "ingredients": rows,
        "macros": None,
    }


def _adapt_row(row: dict, factor: float, unit: str) -> dict:
    if not row.get("grams"):
        return row  # to taste, or no amount given
    grams = _round_grams(row["grams"] * factor)
    weight = f"{grams:g} {unit}"
    counted = None if parse_grams(row["amount"]) else _COUNTED.match(row["amount"])
    if counted:
        top, _, bottom = counted[1].replace(",", ".").partition("/")
        number = round(float(top) / float(bottom or 1) * factor, 1)
        if number:
            return {
                **row,
                "amount": f"{number:g} {counted[2]} ({weight})",
                "grams": grams,
            }
    return {**row, "amount": weight, "grams": grams, "grams_source": "amount"}


def _round_grams(grams: float) -> float:
    return float(round(grams)) if grams >= 10 else max(round(grams * 2) / 2, 0.5)
