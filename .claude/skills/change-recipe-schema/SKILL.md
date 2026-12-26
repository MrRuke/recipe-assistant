---
name: change-recipe-schema
description: Use when adding, renaming or removing a field on a recipe, such as portions, servings, structured grams, source or tags, or when a recipe field is missing or undefined in the UI or in favorites.
---

# Change the recipe shape

The recipe shape is written out separately in several places with nothing checking that they agree. Change them together.

| # | Place | What to change |
|---|---|---|
| 1 | `app/ai_service.py`, `gemini_recipe_schema` | The property **and** the `required` list. Gemini may omit anything not required |
| 2 | `app/ai_service.py`, both prompts | Generate and refine. State what the field means, for example whether macros are per dish or per person |
| 3 | `app/schemas.py`, `RecipeSchema` | Keep in step. No endpoint uses it today, so it validates nothing |
| 4 | `frontend/src/app/api/models/all.i.ts` | `Recipe`. Mark new fields optional (`?`) |
| 5 | `RecipeInput` in `app/schemas.py`, `RecipeForm` in `all.i.ts`, and `pages/recipe-form/` | Only if people can type the field in. `parse_recipe_text` in `app/ai_service.py` fills the same fields |
| 6 | `app/recipe_edits.py` | Its value for a new own recipe, and whether an edit makes it outdated |
| 7 | `card.component.html` | Shown by both the generator and favorites |
| 8 | `favorites.component.html` | The small cards read `recipe_data` fields directly |
| 9 | `docs/ARCHITECTURE.md` | The recipe JSON contract |

## Calories and grams

`grams` and `grams_source` on ingredients are set only by `app/food_ai.py` and the grams endpoint. Totals are never stored in the recipe. Do not add calculated values to `recipe_json`; return them next to it, as `nutrition` is.

## Saved recipes keep their old shape

`saved_recipes.recipe_json` stores whole recipes, so existing rows will never have a new field. Fields can also be null: `macros` and `prep_time_minutes` are for many own recipes. The UI must handle its absence:

```html
@if (current.portions?.length) { ... }
```

For a rename or removal, either read both names or migrate the rows after backing up `data/pp_recipes.db`.

`/refine` sends the whole recipe back to Gemini, which can alter or drop fields. Set anything the model must not change (IDs, source, computed calories) in Python after the response.

## Verify

Using `run-app`: open an **old** favorite, generate one new recipe, refine it, save it, and reopen it from favorites.
