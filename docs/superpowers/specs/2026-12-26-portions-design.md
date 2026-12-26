# Calories and portions: design

Approved by the owner on 2026-12-26. Covers roadmap P1, P2 and the portion half of P3. Replaces the AI-made portions in `docs/PERSONALIZATION_SPEC.md`.

## Why

Two people cook one dish and cannot tell who should eat how much. Saved AI calories cannot be used for this: across 8 recipes some described the whole dish and some one serving, up to a factor of three apart.

## Goals

- Calories of the whole dish, calculated in code from ingredient grams and values per 100 g.
- Every number can be traced and corrected; a correction is remembered and always wins.
- Each person's share of the dish for a meal, from their own target.

**Not now:** changing the recipe's amounts to fit the targets (adapting), portions for recipes that are not saved yet.

**Would be a failure:** a number shown as certain when it is a guess; body data leaving the computer; a correction overwritten by AI.

## Approaches for nutrition values

| Approach | Trade-off |
|---|---|
| **USDA values, AI finds the match (picked)** | Traceable and stable, works with Russian names; most to build |
| AI values kept in our own list | Simpler, but values cannot be traced and varied between runs |
| Database only | No AI, but every food must be searched by hand in English |

## Rules

**Values per 100 g**, kept once per ingredient name in our food list. Priority: typed in or picked by the household (`own`), then a USDA entry matched by AI (`usda`), then an AI estimate, marked as one (`ai`). AI is asked only about names not yet in the list.

**Grams.** Amounts that start with grams or kilograms are read by code. Others ("2 cloves", "30 ml") are estimated by AI and marked. "To taste" is 0. A blank amount is never guessed: it is flagged and left out of the total. Any of them can be corrected on the recipe.

**Daily target.** Mifflin-St Jeor, activity factor, then goal: lose -400 (never below 1200), maintain 0, gain +300. Or the person's own number. Adults only. "Lose" is refused when BMI is already under 18.5.

**Meal target.** Breakfast 25%, lunch 30%, dinner 35%, snack 10%.

**Sharing.** If the dish covers all targets, each person gets their target and the rest is leftover. Otherwise it is shared in proportion to the targets. Grams on the plate need the weight of the cooked dish, because cooking changes weight; since the [cooked weight design](2026-12-26-cooked-weight-design.md) it is estimated until somebody weighs it.

**Privacy.** People are stored in SQLite and never sent to Gemini.

## Data

- `data/usda_foods.csv`: USDA SR Legacy (April 2018, public domain), reduced by `scripts/build_usda_foods.py`.
- New tables `foods` and `household_members`. Existing tables are unchanged.
- Ingredients in `recipe_json` gain `grams` and `grams_source` (`amount`, `ai`, `own`, `missing`). Editing an ingredient drops them for that row only.
- Totals are never stored; they are calculated on reading, so a corrected food updates every recipe.

## API

| Method | Path | Role |
|---|---|---|
| `POST` | `/api/recipes/favorites/{id}/nutrition` | Find missing grams and foods, using AI if needed |
| `PUT` | `/api/recipes/favorites/{id}/grams` | Correct one ingredient's grams |
| `GET` | `/api/recipes/favorites/{id}/portions` | `member_ids`, `meal` |
| `PUT` | `/api/foods` | Correct a food, by values or by `usda_id` |
| `GET` | `/api/foods/usda?q=` | Search the USDA list |
| `GET POST PUT DELETE` | `/api/household/members` | People |

Saved recipes are returned with `nutrition` (null until calculated).

## Review focus

1. The recipe is edited while AI is working: the edit survives.
2. AI picks an entry that was not offered: fall back to its estimate, marked.
3. Two people with a dish far too small, or far larger than both targets.
4. A food corrected on one recipe changes the others.
5. AI fails: nothing is half-saved.
