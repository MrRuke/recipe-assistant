# Adapting a recipe: design

Approved by the owner on 2026-12-26. Completes roadmap P3b.

## Why

A saved recipe makes a fixed amount of food. Portions show how to share it, but it can be too small or too large for the people eating. Adapting changes the amounts so that the dish matches their targets.

## Approaches

| Approach | Trade-off |
|---|---|
| **Scale every ingredient equally, in code (picked)** | Same taste, free, calories stay consistent; does not make a dish lighter |
| Let AI rewrite the recipe | Could change the balance; paid, and amounts and calories may contradict each other |

## Rules

- Factor = sum of the chosen people's meal targets / calories of the whole dish. The recipe must be calculated first.
- Grams are multiplied, then rounded: whole grams from 10 g, half grams below. Calories are counted from the rounded grams.
- Amounts in grams are rewritten ("240г (2 шт по 120г)" becomes "312 г"). A counted amount keeps its unit and gains grams ("2 зубчика" becomes "2.6 зубчика (13 г)"). Ranges and other wordings become grams only.
- "To taste" (0 g) and blank amounts stay as they are.
- The result is saved as a new recipe with `adapted` set to the meal and `servings` to the number of people. The original is never changed. Names are not stored in the recipe.
- Steps are not rewritten. When they mention amounts, the card says to use the ingredient list.
- Below half or above double, the preview warns that cooking time and pan size may change.

**Not now:** changing the balance of a dish (less oil, more protein).

## API

`GET` and `POST /api/recipes/favorites/{id}/adapted?member_ids=&meal=`: preview, and save as a new recipe. Both calculate the same way.

## Review focus

1. Corrected grams that differ from the written amount: the correction is scaled.
2. A recipe adapted twice: amounts such as "2.6 зубчика (13 г)" must not grow extra brackets.
3. Rounding leaves a few kcal over: do not show it as leftover food.
4. A dish without countable calories, or an unknown person.
