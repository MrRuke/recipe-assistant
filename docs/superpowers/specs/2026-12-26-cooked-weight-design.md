# Grams on the plate: design

Approved by the owner on 2026-12-26 ("Estimate, then weigh").

## Why

Recipes showed calories and a percentage per person, but not how much to put on the plate. Grams appeared only after typing the weight of the cooked dish into a field at the bottom, and were forgotten when the page was left.

## What it does

- Every counted recipe has a cooked weight, so each person's grams show right away: "about 340 g".
- AI estimates it. A new recipe brings it along with the recipe, without another request. A saved recipe gets it when its calories are calculated (one more small request), or through "Estimate the grams".
- "I weighed it" replaces the estimate. The weight is remembered for the recipe and shown without "about".

## Rules

- Estimated grams are rounded to 10 g and always marked "about"; weighed ones are exact.
- An estimate below 0.4 or above 4 times the raw weight is thrown away: no grams are better than absurd ones.
- A weighed dish is never replaced by AI.
- Changing an ingredient or amount in the form drops the weight, because it described another dish. Correcting the grams of an ingredient scales an estimate and leaves a weighed dish alone.
- Adapting scales the weight and marks it as an estimate again.
- A failed estimate does not stop the calories from being saved.
- Gemini gets the title, ingredients with grams, and steps. No notes and nothing about people.

## Data and API

`recipe_json` gains `cooked_weight_g` and `cooked_weight_source` (`ai`, `own`); both are absent when unknown.

| Method | Path | Role |
|---|---|---|
| `POST` | `/api/recipes/favorites/{id}/cooked-weight` | Ask AI for an estimate |
| `PUT` | `/api/recipes/favorites/{id}/cooked-weight` | Save the weighed dish, `{grams}` |

`/portions` returns `cooked: {grams, estimated}` or null, and no longer takes `cooked_weight_g`.

## Considered and not chosen

- Only after weighing: exact, but shows nothing until somebody weighs.
- Each person's share of every ingredient in raw weight: does not help with a stew.
