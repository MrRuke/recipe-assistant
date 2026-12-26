# Ask for a recipe, get it portioned: design

Approved by the owner on 2026-12-26. Removes the cookbook and joins asking, calculating, adapting and portions into one step.

## Why

Getting a portioned recipe took five steps: ask, save, open, calculate, adapt. The only cookbook was not the right one, and light dishes adapted afterwards needed absurd amounts (775 g of chicken for two).

## Approaches

| Approach | Trade-off |
|---|---|
| **AI writes a meal near the target, code counts and corrects it (picked)** | Normal amounts, exact calories; the recipe is written, not found in a source |
| AI searches the web | Real sources, but slower, with vague amounts |
| Keep the cookbook | Wrong book; it can return when the owner finds suitable ones |

A test of four meals written this way landed 6-23% from the target before correction.

## Rules

- The person chooses who eats and the meal, then asks. Gemini gets the request, the number of people and **one calorie total**. Never names, body data or separate targets.
- The app counts the calories from the ingredients, scales the amounts to the total, and shows each person's portion.
- When the request itself names calories ("under 400 kcal"), that wins: no total is sent and nothing is scaled.
- When counting fails, the recipe is still shown, with its calories marked as an AI estimate and without portions.
- Without people, a recipe is written and counted, but not scaled or shared.
- A change ("no onion") goes through the same steps. The recipe is not stored until Save. New foods do join the food list, as with any calculation.

## API

`POST /api/recipes/generate` `{query, member_ids, meal}` and `POST /api/recipes/refine` `{current_recipe, refinement, query, member_ids, meal}` return `{recipe_data, nutrition, portions}`. `POST /api/recipes/save` returns the saved recipe.

## Removed

`data/book1.pdf`, its text, index and catalog, the Catalog page, the loading scripts, Chroma and pypdf. The PDF is still in the git history.
