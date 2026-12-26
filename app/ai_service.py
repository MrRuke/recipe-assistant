import json
import os

from dotenv import load_dotenv
from fastapi import HTTPException
from google.genai import Client, types

from .config import LLM_MODEL

load_dotenv()
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
client = Client(
    api_key=GEMINI_API_KEY,
    # Gemini is briefly overloaded (503) now and then.
    http_options=types.HttpOptions(retry_options=types.HttpRetryOptions(attempts=3)),
)

gemini_recipe_schema = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "description": {"type": "string"},
        "macros": {
            "type": "object",
            "properties": {
                "calories": {"type": "integer"},
                "protein_g": {"type": "integer"},
                "fat_g": {"type": "integer"},
                "carbs_g": {"type": "integer"},
            },
            "required": ["calories", "protein_g", "fat_g", "carbs_g"],
        },
        "prep_time_minutes": {"type": "integer"},
        "ingredients": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "amount": {"type": "string"},
                },
                "required": ["name", "amount"],
            },
        },
        "steps": {"type": "array", "items": {"type": "string"}},
        "substitutions": {"type": "array", "items": {"type": "string"}},
        "cooked_weight_g": {"type": "integer"},
    },
    "required": [
        "title",
        "description",
        "macros",
        "prep_time_minutes",
        "ingredients",
        "steps",
        "substitutions",
        "cooked_weight_g",
    ],
}

generation_config = types.GenerateContentConfig(
    response_mime_type="application/json",
    response_schema=gemini_recipe_schema,
    temperature=0.4,
)


RECIPE_RULES = """
RULES:
1. Write one complete, healthy, practical home meal. If the main dish is light, include a fitting side (grain, bread, potatoes, salad) rather than an unusually large amount of one ingredient.
2. Give the weight of every ingredient in grams, raw or dry, as it goes into the pot. Weigh oil too. Only salt, spices and herbs may be "to taste".
3. Never mention amounts of ingredients in the steps: they may be adjusted later.
4. macros are for the whole dish, all portions together.
5. cooked_weight_g is your estimate of what the whole finished dish weighs when served, all portions and sides together: meat and vegetables lose water, grains and pasta take it up, soup keeps its liquid.
6. Write everything, including the units and "to taste", in the language of the request.
"""


def _size(people: int | None, total_kcal: int | None) -> str:
    """How much to cook. This is all Gemini learns about the household."""
    if people is None:
        return "Cook for 2 people, unless the request says otherwise."
    count = "1 person" if people == 1 else f"{people} people"
    if total_kcal is None:
        return f"Cook for {count}. A calorie number in the request is per person, unless it says otherwise."
    return f"Cook for {count}. The whole dish, all portions together, must have about {total_kcal} kcal."


def _ours(products: list[str] | None) -> str:
    if not products:
        return ""
    return (
        f"PRODUCTS this household buys: {json.dumps(products, ensure_ascii=False)}. "
        "When the dish needs such a food, use the product and write its name exactly as it is here. "
        "Never add a product only because it is on this list.\n"
    )


def _write_recipe(prompt: str) -> dict:
    try:
        response = client.models.generate_content(
            model=LLM_MODEL, contents=prompt, config=generation_config
        )
        return json.loads(response.text)  # type: ignore
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Could not write the recipe: {e}")


def generate_recipe_from_ai(
    query: str,
    people: int | None = None,
    total_kcal: int | None = None,
    products: list[str] | None = None,
) -> dict:
    return _write_recipe(f"""
You are a professional cook. Write a recipe.

REQUEST: {query}

{_size(people, total_kcal)}
{_ours(products)}{RECIPE_RULES}""")


def refine_recipe_with_ai(
    recipe: dict,
    refinement: str,
    people: int | None = None,
    total_kcal: int | None = None,
    products: list[str] | None = None,
) -> dict:
    """Changes an existing recipe. Only the recipe text is sent, not our calculations."""
    text = {
        name: recipe.get(name)
        for name in (
            "title",
            "description",
            "prep_time_minutes",
            "steps",
            "substitutions",
        )
    }
    text["ingredients"] = [
        {"name": row["name"], "amount": row["amount"]} for row in recipe["ingredients"]
    ]
    return _write_recipe(f"""
You are a professional cook. Change this recipe as requested and keep the rest as it is.

RECIPE:
{json.dumps(text, ensure_ascii=False)}

REQUEST: {refinement}

{_size(people, total_kcal)}
{_ours(products)}{RECIPE_RULES}
Keep the language of the recipe, unless the request asks for another one.
""")


parse_config = types.GenerateContentConfig(
    response_mime_type="application/json",
    response_schema={
        "type": "object",
        "properties": {
            "title": {"type": "string"},
            "servings": {"type": "integer", "nullable": True},
            "prep_time_minutes": {"type": "integer", "nullable": True},
            "ingredients": gemini_recipe_schema["properties"]["ingredients"],
            "steps": {"type": "array", "items": {"type": "string"}},
            "notes": {"type": "string"},
        },
        "required": [
            "title",
            "servings",
            "prep_time_minutes",
            "ingredients",
            "steps",
            "notes",
        ],
    },
    temperature=0,
)


def parse_recipe_text(text: str) -> dict:
    """Sorts someone's rough notes into the recipe form. Saves nothing."""
    try:
        prompt = f"""
        Someone wrote rough notes about a dish they cooked. Sort the notes into the fields of a recipe form. They will check the form afterwards.

        RULES:
        1. ONLY SORT WHAT IS WRITTEN. Never add ingredients, amounts, steps, times or advice that the notes do not contain.
        2. LEAVE GAPS. If an ingredient has no amount, use an empty string. If the number of portions (or people it feeds) or the total time is not stated, use null.
        3. Copy amounts as written, including the unit.
        4. title: the name of the dish if given, otherwise a short plain name based on the ingredients.
        5. steps: the cooking actions in order, one per item, lightly cleaned up.
        6. notes: remarks that are not ingredients or steps, such as ideas for next time. Otherwise an empty string.
        7. Write in the language of the notes.

        NOTES:
        {text}
        """
        response = client.models.generate_content(
            model=LLM_MODEL, contents=prompt, config=parse_config
        )
        found = json.loads(response.text)  # type: ignore
        ingredients = [
            {
                "name": item.get("name", "").strip(),
                "amount": item.get("amount", "").strip(),
            }
            for item in found.get("ingredients") or []
        ]
        return {
            "title": (found.get("title") or "").strip(),
            "servings": found.get("servings") or None,
            "prep_time_minutes": found.get("prep_time_minutes") or None,
            "ingredients": [item for item in ingredients if item["name"]],
            "steps": [s.strip() for s in found.get("steps") or [] if s.strip()],
            "notes": (found.get("notes") or "").strip(),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Could not sort the text: {e}")
