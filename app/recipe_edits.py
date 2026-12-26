"""Rules for recipes the household writes or edits itself."""

from .nutrition import without_cooked_weight
from .schemas import RecipeInput


def new_own_recipe(form: RecipeInput) -> dict:
    return {
        **form.model_dump(),
        "source": "own",
        "description": "",
        "macros": None,
        "substitutions": [],
    }


def apply_edit(stored: dict, form: RecipeInput) -> dict:
    """Returns the stored recipe with the form's changes; other fields are kept."""
    edited = {**stored, **form.model_dump()}
    # Rows that did not change keep their worked-out grams.
    known = {(row["name"], row["amount"]): row for row in stored["ingredients"]}
    edited["ingredients"] = [
        {**known.get((row["name"], row["amount"]), {}), **row}
        for row in edited["ingredients"]
    ]
    if _amounts(edited) != _amounts(stored):
        # The old calories and weight described the old ingredients.
        edited = {**without_cooked_weight(edited), "macros": None}
    return edited


def _amounts(recipe: dict) -> list[tuple[str, str]]:
    return [
        (item["name"].strip(), item["amount"].strip()) for item in recipe["ingredients"]
    ]
