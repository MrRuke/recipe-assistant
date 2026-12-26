# Product Vision

## North star

A **household-aware AI recipe assistant** that turns PDF cookbooks and natural-language requests into practical recipes — then **adapts portions and calories for each person** at the table based on their body metrics and goals.

Today the product answers: “What should I cook?”  
The destination answers: “What should **each of us** eat from this dish, and how much?”

## Who it is for

Local, personal use first: one household cooking together (couple, family, roommates) who want recipes grounded in their own cookbooks and portions that match different calorie needs.

## Primary user story

> As a cook planning dinner for my household,  
> I want to ask for a chicken dinner and see **how much each person should put on their plate and how many kcal that is**,  
> so everyone can stay aligned with lose-weight or maintain-weight goals without cooking separate meals.

### Example

**Input**

- Query: “Dinner with chicken”
- Members selected:
  - Person 1 — smaller daily budget / weight-loss goal
  - Person 2 — larger budget / maintain goal

**Output (illustrative)**

- Shared recipe: ingredients + steps for the whole dish
- Portions:
  - Person 1 → **300 g**, **~400 kcal**
  - Person 2 → **500 g**, **~600 kcal**

The kitchen still cooks one dish; the app tells each person their share.

## Second user story: our own recipes

> As someone who cooks from memory,  
> I want to write down a recipe I made and later ask for it **adapted to different people or calories**,  
> so we do not forget our recipes and can reuse them for any meal.

A recipe the household wrote is as important as one from a book. Adapting keeps the original and shows the new amounts for this meal.

## Product principles

1. **Cookbooks first** — Prefer RAG retrieval from the user’s PDFs; fall back to model knowledge only when the knowledge base is weak.
2. **Math owns budgets; AI owns the dish** — Daily/meal calorie targets come from deterministic formulas (height, weight, age, sex, activity, goal). Gemini scales the recipe and portions to those targets.
3. **One dish, many plates** — Personalization means per-person portions of a shared recipe, not separate unrelated menus (v1).
4. **Local and simple** — Single-user local app; no auth required for v1.
5. **Language follows the user** — Recipe text stays in the query language.

## Success metrics (v1 personalization)

| Signal | Good enough |
|--------|-------------|
| Usable portions | Each selected member gets grams (or clear plate amount) they can follow |
| Plausible kcal | Per-person kcal near the meal budget (± reasonable cooking variance) |
| Consistency | Sum of portion macros ≈ total recipe macros |
| Language | Title/steps match the query language |
| Latency | Generate remains usable on a home machine/API key setup |

## Feature scope

### In scope for the personalization destination (P1–P3b)

- Save multiple household members (name, height, weight, age, sex, activity, goal)
- Compute daily kcal and meal budgets
- Write, edit and keep the household's own recipes
- Adapt any saved recipe to selected members and a meal
- Generate/refine recipes with `portions[]` per selected member
- UI to manage members, select who is eating, and display per-person grams/kcal

### Out of scope for v1

| Item | Why later |
|------|-----------|
| Auth / multi-tenant cloud accounts | Local single household is enough |
| Barcode / branded food databases | Complexity; AI estimates + cookbook context first |
| Full multi-day meal planner | Needs personalization foundation first |
| Grocery delivery integrations | Not core |
| Medical nutrition therapy | App is a cooking helper, not clinical advice |

## Relationship to current product

| Exists today | Vision adds |
|--------------|-------------|
| Free-text recipe generate/refine | Member selection + meal type |
| Whole-recipe macros | Per-person portions + macros |
| Favorites of full recipes | Favorites that can include portion snapshots |
| Catalog of cookbook titles | Still useful as query shortcuts |
| Hand-written recipes, and editing any saved one | Adapting any saved recipe |

## Related docs

- [Architecture (as-is)](ARCHITECTURE.md)
- [Roadmap](ROADMAP.md)
- [Personalization spec](PERSONALIZATION_SPEC.md)
