"""Uses Gemini to turn ingredient names and amounts into grams and foods."""

import json
import logging

from google.genai import types

from . import ai_service
from .config import LLM_MODEL
from .food_db import MACROS, VALUES, load_foods, save_food, search_usda, usda_food
from .nutrition import food_key, parse_grams, with_kcal

logger = logging.getLogger(__name__)

_NUMBER = {"type": "number"}
_describe_config = types.GenerateContentConfig(
    response_mime_type="application/json",
    response_schema={
        "type": "array",
        "items": {
            "type": "object",
            "properties": {
                "n": {"type": "integer"},
                "grams": _NUMBER,
                "search": {"type": "string"},
                **{value: _NUMBER for value in VALUES},
            },
            "required": ["n", "grams", "search", *VALUES],
        },
    },
    temperature=0,
)
_match_config = types.GenerateContentConfig(
    response_mime_type="application/json",
    response_schema={
        "type": "array",
        "items": {
            "type": "object",
            "properties": {
                "n": {"type": "integer"},
                "id": {"type": "integer", "nullable": True},
            },
            "required": ["n", "id"],
        },
    },
    temperature=0,
)
_weigh_config = types.GenerateContentConfig(
    response_mime_type="application/json",
    response_schema={
        "type": "object",
        "properties": {"cooked_weight_g": {"type": "integer"}},
        "required": ["cooked_weight_g"],
    },
    temperature=0,
)

DESCRIBE = """
For each cooking ingredient below give:
- grams: the amount converted to grams of the part that is eaten. Use 0 for "to taste", pinches and garnish.
- search: the plain English name of the food in the style of the USDA database, main word first, ending with its state. Examples: "chicken breast meat only raw", "oil olive", "cream sour cultured", "buckwheat groats dry".
- kcal, protein_g, fat_g, carbs_g: typical values per 100 g.
Assume the ingredient is weighed as it goes into the pot: raw or dry, unless its name says cooked or canned.

"""
MATCH = """
For each ingredient below pick the option that is the same food in the same state, and return its id.
Assume raw or dry unless the name says otherwise. Prefer plain, unbranded, unsalted entries of ordinary fat content.
If an ingredient names a fat percentage, the option must be close to it.
When the options are varieties of the same food, such as wild and farmed fish, pick the one most often sold in shops.
Return null when no option is really the same food. A similar food is not good enough, and neither is the same plant in another form: sprouts are not dry seeds.

"""
WEIGH = """
Estimate how many grams this whole dish weighs when it is ready to be served, all portions together, without the pot.
Go through the ingredients: meat, fish and vegetables lose water when fried or baked; grains, pasta and legumes take water up; a soup or stew keeps its liquid, including water that only the steps mention. Leave out liquid that is poured away.

"""


def _ask(prompt: str, rows: list[dict], config) -> dict[int, dict]:
    response = ai_service.client.models.generate_content(
        model=LLM_MODEL,
        contents=prompt + json.dumps(rows, ensure_ascii=False),
        config=config,
    )
    answers = {row["n"]: row for row in json.loads(response.text)}  # type: ignore
    if missing := [row["name"] for row in rows if row["n"] not in answers]:
        raise ValueError(f"No answer for {', '.join(missing)}")
    return answers


def estimate_macros(name: str, kcal: float) -> dict | None:
    """Protein, fat and carbs in this many calories of a food; None when AI fails."""
    try:
        rows = [{"name": name, "amount": "100 g"}]
        find_grams_and_foods({"ingredients": rows}, with_products=False)
    except Exception:
        # Calories matter most, and they are known.
        logger.exception("Could not estimate the macros of a food")
        return None
    food = load_foods(with_products=False).get(food_key(name))
    if food is None:
        return None
    counted = with_kcal(food, kcal)
    return {macro: counted[macro] for macro in MACROS}


def find_grams_and_foods(
    recipe: dict, with_products: bool = True
) -> dict[tuple[str, str], float]:
    """Adds unknown foods to the food list and returns AI's grams per (name, amount)."""
    foods = load_foods(with_products)

    def is_open(row: dict) -> bool:
        if not row["amount"].strip() and not row.get("grams_source"):
            return False
        grams = row["grams"] if row.get("grams_source") else parse_grams(row["amount"])
        if grams is None:
            return not row.get("grams_source")
        return grams > 0 and food_key(row["name"]) not in foods

    rows = [
        {"n": n, "name": row["name"], "amount": row["amount"]}
        for n, row in enumerate(recipe["ingredients"])
        if is_open(row)
    ]
    if not rows:
        return {}
    described = _ask(DESCRIBE, rows, _describe_config)

    new_foods = {}
    for row in rows:
        used = recipe["ingredients"][row["n"]].get("grams")
        if used is None:
            used = parse_grams(row["amount"])
        if used is None:
            used = described[row["n"]]["grams"]
        if used and food_key(row["name"]) not in foods:
            new_foods.setdefault(food_key(row["name"]), row)

    found = {}
    if new_foods:
        questions = [
            {
                "n": row["n"],
                "name": row["name"],
                "english": described[row["n"]]["search"],
                "options": [
                    {"id": food["id"], "name": food["name"]}
                    for food in search_usda(described[row["n"]]["search"])
                ],
            }
            for row in new_foods.values()
        ]
        matches = _ask(MATCH, questions, _match_config)
        for question in questions:
            offered = {option["id"] for option in question["options"]}
            chosen = matches[question["n"]]["id"]
            found[question["n"]] = chosen if chosen in offered else None

    # Everything was answered; only now store anything.
    for row in new_foods.values():
        save_match(row["name"], found[row["n"]], described[row["n"]])
    return {(row["name"], row["amount"]): described[row["n"]]["grams"] for row in rows}


def estimate_cooked_weight(recipe: dict) -> object:
    """AI's guess for the whole cooked dish; the caller checks whether it is likely."""
    dish = {
        "title": recipe["title"],
        "ingredients": [
            {"name": row["name"], "amount": row["amount"], "grams": row.get("grams")}
            for row in recipe["ingredients"]
        ],
        "steps": recipe.get("steps", []),
    }
    response = ai_service.client.models.generate_content(
        model=LLM_MODEL,
        contents=WEIGH + json.dumps(dish, ensure_ascii=False),
        config=_weigh_config,
    )
    return json.loads(response.text)["cooked_weight_g"]  # type: ignore


def save_match(name: str, usda_id: int | None, estimate: dict) -> None:
    if usda_id is not None and (food := usda_food(usda_id)):
        save_food(name, food, "usda", food["name"])
    else:
        save_food(name, estimate, "ai")


def fill_grams(recipe: dict, estimates: dict[tuple[str, str], float]) -> dict:
    """Returns the recipe with grams on every row that can have them."""
    rows = []
    for row in recipe["ingredients"]:
        if not row.get("grams_source"):
            known = parse_grams(row["amount"])
            estimate = estimates.get((row["name"], row["amount"]))
            if not row["amount"].strip():
                row = {**row, "grams": None, "grams_source": "missing"}
            elif known is not None:
                row = {**row, "grams": known, "grams_source": "amount"}
            elif estimate is not None:
                row = {**row, "grams": estimate, "grams_source": "ai"}
        rows.append(row)
    return {**recipe, "ingredients": rows}
