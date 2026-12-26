# Own recipes: design

Approved by the owner on 2026-12-26. First half of roadmap phase P3b.

## Why

The household cooks things from memory and forgets them. They want to write recipes down, correct them later, and (in a later step) adapt them to other people or calories.

## Goals

- Write a recipe by hand, or type rough notes and have AI sort them into the form.
- Edit any saved recipe, including AI-generated ones.
- Keep all recipes in one list, with their own marked "Ours".

**Not now:** adapting, photos, recording which person wrote a recipe.

**Would be a failure:** AI inventing amounts or steps that were not in the notes; showing calories that no longer match the ingredients; losing an existing recipe.

## Approaches

| Approach | Trade-off |
|---|---|
| **Form plus quick text (picked)** | Quick to enter and easy to correct; one small paid AI call per use of the text box |
| Form only | Free, but typing every ingredient is a chore |
| Quick text only | Fastest, but fixing one amount means rewriting the text |

## Behaviour

- "My favorites" becomes "My recipes", with a "Write a recipe" button and an Edit button on each recipe.
- Form fields: name, feeds, time, ingredients (name and amount), steps, notes. Only the name and one ingredient are required.
- "Fill the form" sends the notes to Gemini. Missing details stay blank. Nothing is saved until Save is pressed. If the form already has content, ask before replacing it.
- Own recipes show "Calories not calculated yet".
- Changing the ingredients of an AI recipe removes its calories and macros. Other edits keep them.
- Blank ingredient and step rows are dropped on save. An amount without an ingredient name is an error, not dropped.

## Data

No database schema change. `saved_recipes.recipe_json` gains optional fields, absent on existing rows:

| Field | Meaning |
|---|---|
| `source` | `"own"` for hand-written recipes; absent means AI |
| `servings` | How many portions it makes, or null |
| `notes` | Free text |

`macros` and `prep_time_minutes` may now be null. The server sets `source` and decides about `macros`; the browser cannot.

## API

| Method | Path | Role |
|---|---|---|
| `POST` | `/api/recipes/own` | Save a hand-written recipe |
| `PUT` | `/api/recipes/favorites/{id}` | Edit a saved recipe; fields not in the form are kept; 404 if missing |
| `POST` | `/api/recipes/parse` | Rough text to form fields; saves nothing |

## Builder's calls

- The form does not show an AI recipe's description or substitutions; editing keeps them unchanged.
- The page address stays `/favorites`.
- Amounts stay free text ("400 g", "a pinch"). Turning them into grams belongs to the calorie work.
