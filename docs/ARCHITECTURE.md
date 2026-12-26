# Architecture (As-Is)

Local, single-user **AI Recipe Assistant**: Gemini writes a recipe for the people eating, the FastAPI backend counts its calories, scales it to their targets and shares it, and the Angular SPA shows, changes and saves it. There is no cookbook at the moment; it was removed on 2026-12-26 until better books are found.

## Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | Angular 21, TypeScript, RxJS, Vitest |
| Backend | Python, FastAPI, Uvicorn, Pydantic |
| LLM | Google Gemini (`gemini-2.5-flash`) via `google-genai` |
| Relational DB | SQLite (`data/pp_recipes.db`) |
| Ops | `docker-compose.yml`, `docker-compose.https.yml`, `start_all.py`, `launcher.py`; see [HOSTING.md](HOSTING.md) |

There is no auth, ORM, or multi-tenant isolation. Behaviour below was last checked by running the app on 2026-12-26 (Python 3.14, Node 24).

## High-level data flow

```mermaid
flowchart LR
  UI[Angular SPA] -->|request, people, meal| API[recipes router]
  API -->|request, number of people, one calorie total| Gemini
  Gemini -->|recipe| Count[food_ai + nutrition: count, scale, share]
  USDA[(usda_foods.csv)] --> Count
  Count -->|recipe, calories, portions| UI
  UI -->|save| SQLite[(saved_recipes)]
```

### Runtime request path (generate)

1. The person types a request and chooses who eats and the meal.
2. `recipe_total` adds up the targets. It gives no total when the request names its own calories or nobody is chosen.
3. `generate_recipe_from_ai` asks Gemini for a whole meal of about that total.
4. `portion_recipe` counts the calories (`food_ai`, `nutrition`), scales the amounts to the total and shares the dish. If counting fails, the recipe is returned without calories or portions.
5. A change goes through `/refine` and the same steps. Nothing is stored until Save, except new foods in the food list.

See the [design](superpowers/specs/2026-12-26-ask-and-portion-design.md).

## Module map

### Backend (`app/`)

| Path | Responsibility |
|------|----------------|
| [`app/main.py`](../app/main.py) | FastAPI app, CORS `*`, mounts the routers |
| [`app/config.py`](../app/config.py) | Paths and the model name |
| [`app/database.py`](../app/database.py) | SQLite connection and tables |
| [`app/schemas.py`](../app/schemas.py) | Pydantic request/recipe shapes |
| [`app/ai_service.py`](../app/ai_service.py) | Gemini prompts and schema: write, change, sort rough notes |
| [`app/routers/recipes.py`](../app/routers/recipes.py) | HTTP API for recipes, including the ask, count, scale and share flow |
| [`app/recipe_edits.py`](../app/recipe_edits.py) | What the server sets when a recipe is written or edited by hand |
| [`app/nutrition.py`](../app/nutrition.py) | All calorie and portion arithmetic; pure functions |
| [`app/food_db.py`](../app/food_db.py) | USDA list, search, and the household's food list |
| [`app/food_names.py`](../app/food_names.py) | Which names mean the same food; labels written into a name |
| [`app/products.py`](../app/products.py), [`app/routers/products.py`](../app/routers/products.py) | The household's own products, and calories written in the diary ([design](superpowers/specs/2026-12-26-products-and-snacks-design.md)) |
| [`app/usual_meals.py`](../app/usual_meals.py), [`app/routers/usual_meals.py`](../app/routers/usual_meals.py) | Meals prepared in advance: a recipe with its sides, or foods ([design](superpowers/specs/2026-12-26-usual-meals-design.md)) |
| [`app/routers/snacks.py`](../app/routers/snacks.py) | The snack fridge; eating a snack moves it to the diary |
| [`app/food_ai.py`](../app/food_ai.py) | Gemini: amounts to grams, ingredient names to USDA entries |
| [`app/routers/foods.py`](../app/routers/foods.py) | Food search and corrections |
| [`app/accounts.py`](../app/accounts.py), [`app/routers/auth.py`](../app/routers/auth.py) | Logins and sessions; `main.py` puts `current_user` in front of every other router |
| [`app/eaters.py`](../app/eaters.py) | Each person's calories for a meal, fitted to what the diary leaves of the day ([design](superpowers/specs/2026-12-26-fit-to-day-design.md)) |
| [`app/weight.py`](../app/weight.py), [`app/routers/weight.py`](../app/routers/weight.py) | Weight log, smoothed trend, suggested change to the daily calories ([design](superpowers/specs/2026-12-26-weight-design.md)) |
| [`app/shopping.py`](../app/shopping.py), [`app/routers/shopping.py`](../app/routers/shopping.py) | The family's shopping list; adds up amounts when that is certain ([design](superpowers/specs/2026-12-26-shopping-list-design.md)) |
| [`app/label_reader.py`](../app/label_reader.py) | Gemini: photos of a package to label values, checked in code ([design](superpowers/specs/2026-12-26-label-photo-design.md)) |
| [`app/meal_reader.py`](../app/meal_reader.py) | Gemini: a described or photographed meal to foods and grams |
| [`app/routers/diary.py`](../app/routers/diary.py) | What each person ate, per day |
| [`app/routers/household.py`](../app/routers/household.py) | People and their daily targets |

### Frontend (`frontend/src/app/`)

| Path | Responsibility |
|------|----------------|
| [`routes.ts`](../frontend/src/app/routes.ts) | `/` Generator, `/favorites` My recipes, `/recipes/new`, `/recipes/:id/edit`, `/diary`, `/people` |
| [`services/language.service.ts`](../frontend/src/app/services/language.service.ts), [`russian.ts`](../frontend/src/app/services/russian.ts) | English/Russian selector. English texts are the keys; `russian.spec.ts` checks every screen for leftover English |
| [`api/api.service.ts`](../frontend/src/app/api/api.service.ts) | HTTP client for recipe API |
| [`api/models/all.i.ts`](../frontend/src/app/api/models/all.i.ts) | `Recipe`, `Macros`, `Ingredient`, `SavedRecipe` |
| [`pages/generator/`](../frontend/src/app/pages/generator/) | Ask, change and save a recipe, with portions |
| [`pages/favorites/`](../frontend/src/app/pages/favorites/) | "My recipes": list / detail / delete, links to the form |
| [`pages/recipe-form/`](../frontend/src/app/pages/recipe-form/) | Write a recipe, or edit any saved one |
| [`services/session.service.ts`](../frontend/src/app/services/session.service.ts), [`components/login/`](../frontend/src/app/components/login/), [`components/account/`](../frontend/src/app/components/account/) | Logging in and out. A request refused with 401 waits for the login and is then sent again |
| [`components/weight/`](../frontend/src/app/components/weight/) | Weight chart and suggestion, on the Diary page |
| [`components/to-shopping/`](../frontend/src/app/components/to-shopping/), [`pages/shopping/`](../frontend/src/app/pages/shopping/) | Puts a recipe's ingredients on the shopping list; the list itself. `ShoppingService` keeps ticks made without a signal until they are sent |
| [`pages/diary/`](../frontend/src/app/pages/diary/), [`components/meal-entry/`](../frontend/src/app/components/meal-entry/) | A person's day and week; read a meal from words or a photo and check it |
| [`components/food-picker/`](../frontend/src/app/components/food-picker/) | Replace a food's values, from USDA or the package |
| [`services/photo.service.ts`](../frontend/src/app/services/photo.service.ts) | Shrinks a photo and drops its location before it is sent |
| [`pages/people/`](../frontend/src/app/pages/people/) | Add, edit and remove people |
| [`pages/products/`](../frontend/src/app/pages/products/) | "Our products": label values and the words they stand for |
| [`pages/usual-meals/`](../frontend/src/app/pages/usual-meals/) | Prepare usual meals; uses the meal entry of the diary for the foods |
| [`components/recipe-setup/`](../frontend/src/app/components/recipe-setup/) | Asks for the calories or number of portions a recipe still lacks |
| [`components/label-photo/`](../frontend/src/app/components/label-photo/) | Reads a package from one or two photos for the product and the snack form |
| [`components/snacks/`](../frontend/src/app/components/snacks/) | The snack fridge, on the Diary page |
| [`components/nutrition-details/`](../frontend/src/app/components/nutrition-details/) | Calculate calories, show where they come from, correct them |
| [`components/eaters/`](../frontend/src/app/components/eaters/), [`components/plates/`](../frontend/src/app/components/plates/) | Choose people and meal; show each portion |
| [`components/portions/`](../frontend/src/app/components/portions/) | Share a saved dish between people, and adapt its amounts to them |
| [`components/dish-picker/`](../frontend/src/app/components/dish-picker/) | Choose a usual meal, a saved recipe or an earlier meal for the diary |
| [`frontend/public/`](../frontend/public/) | Icons and `manifest.json`, so that a phone can put the app on its home screen. There is no service worker: the app needs a connection |
| [`components/card.component/`](../frontend/src/app/components/card.component/) | Recipe display |
| [`components/macros/`](../frontend/src/app/components/macros/) | Protein, fat and carbs with a bar of their share of calories |
| [`components/icon/`](../frontend/src/app/components/icon/) | Inline SVG icons |
| [`styles.css`](../frontend/src/styles.css) | Light and dark colours, buttons, fields. See the [design](superpowers/specs/2026-12-26-soft-design.md) |
| [`components/toast.component/`](../frontend/src/app/components/toast.component/) + [`services/toast.service.ts`](../frontend/src/app/services/toast.service.ts) | Toast messages |

### Scripts

| Path | Responsibility |
|------|----------------|
| [`scripts/manage_users.py`](../scripts/manage_users.py) | Create logins, reset passwords |
| [`scripts/backup.py`](../scripts/backup.py) | Copy the database to `data/backups/`, keep 14 |
| [`scripts/build_usda_foods.py`](../scripts/build_usda_foods.py) | USDA download → `data/usda_foods.csv`; only needed to renew it |

## API surface (mounted)

Prefix: `/api/recipes`

| Method | Path | Role |
|--------|------|------|
| `POST` | `/generate` | Write a recipe for people and a meal: `{recipe_data, nutrition, portions}`; saves nothing |
| `POST` | `/refine` | Change that recipe; same answer |
| `POST` | `/save` | Save it and return the saved recipe |
| `POST` | `/own` | Save a hand-written recipe |
| `POST` | `/parse` | Rough notes → form fields via Gemini; saves nothing |
| `GET` | `/favorites` | List all saved recipes |
| `PUT` | `/favorites/{id}` | Edit a saved recipe |
| `POST` | `/favorites/{id}/nutrition` | Work out grams and foods, asking Gemini only about unknown ones |
| `PUT` | `/favorites/{id}/grams` | Correct one ingredient's grams |
| `GET` | `/favorites/{id}/portions` | Share the dish between people for a meal, by their targets or by `counts` of portions |
| `PUT` | `/favorites/{id}/servings` | Set how many portions the dish makes |
| `PUT` | `/favorites/{id}/eaten-portions` | Remember how many portions each person eats |
| `POST` `PUT` | `/favorites/{id}/cooked-weight` | Ask Gemini what the cooked dish weighs, or save the weighed one |
| `GET` `POST` | `/favorites/{id}/adapted` | Preview new amounts for people and a meal; save them as a new recipe |
| `DELETE` | `/favorites/{id}` | Delete favorite |

Outside that prefix: `GET POST PUT DELETE /api/products` (with `POST /api/products/read-label`, which saves nothing) and `/api/snacks` (with `POST /api/snacks/{id}/eat`), the same for `/api/usual-meals` (with `POST /{id}/eat`), `GET /api/foods/usda?q=`, `PUT /api/foods`, `GET POST PUT DELETE /api/household/members`, and the diary under `/api/diary` (see its [design](superpowers/specs/2026-12-26-food-diary-design.md), and [picking a dish](superpowers/specs/2026-12-26-pick-in-diary-design.md) for `/{member_id}/choices`).

Health: `GET /` → `{"message": "API works"}`.

## Data stores

### SQLite — `saved_recipes`

```sql
saved_recipes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  original_query TEXT,
  recipe_json TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
)
```

### SQLite: calories and people

- `foods`: values per 100 g, one row per ingredient name (lower-cased). `source` is `usda` (matched by AI), `ai` (AI estimate, no match found) or `own` (corrected by the household). Only a correction may replace an existing row.
- `household_members`: people, with either body data or `own_daily_kcal`. Never sent to Gemini.

- `users`, `sessions`: logins of the one family. Only hashes of passwords and session tokens. Every login sees and changes everything ([design](superpowers/specs/2026-12-26-family-login-design.md)).
- `weights`: one per person and day. Saving one writes the smoothed weight to `household_members.weight_kg`. An accepted suggestion is stored there as `adjustment_kcal`; `kcal_since` marks when the target, goal or activity last changed.
- `shopping_items`: one list for the family. `amounts_json` holds the amounts as written; they are added up on reading
- `products`: the household's own foods, per 100 g, with the words that mean them in `words_json`. `saved_at` against `foods.corrected_at` decides which choice came later. Always look values up through `load_foods()`, which knows this order
- `usual_meals`: `meal_json` has the shape of a diary meal, plus the `recipe` it starts from and the `amounts` each person ate last
- `snacks`: values per piece and how many are at home; at zero a row stays, to be bought again
- `diary_entries`: one row per meal, with `member_id`, `day` (local date), `meal` and `meal_json`. The JSON has the same shape as a recipe (`title`, `ingredients` with grams), so `recipe_nutrition` counts it on every read. Deleted together with the person.

Ingredients in `recipe_json` gain `grams` and `grams_source` once calculated. Totals are not stored: `recipe_nutrition` works them out on every read, so a corrected food updates every recipe. See the [design](superpowers/specs/2026-12-26-portions-design.md).

`cooked_weight_g` and `cooked_weight_source` (`ai` or `own`) say what the whole cooked dish weighs; both are absent when unknown. They turn shares into grams on the plate ([design](superpowers/specs/2026-12-26-cooked-weight-design.md)).

The household's `data/pp_recipes.db` also holds two tables that no code uses:

| Table | Rows | Notes |
|-------|------|-------|
| `favorite_recipes` | 3 | Older favorites. Copied into `saved_recipes` on 2026-12-26; the originals were kept |
| `user_settings` | 1 | From a removed single-profile settings feature: `height_cm`, `weight_kg`, `goal` |

Do not drop `user_settings` without migrating its row. A backup from before the copy is in `data/pp_recipes.backup-2026-12-26.db`.

## Current recipe JSON contract

Produced by Gemini structured output in [`app/ai_service.py`](../app/ai_service.py); mirrored in TypeScript [`Recipe`](../frontend/src/app/api/models/all.i.ts):

```json
{
  "title": "string",
  "description": "string",
  "macros": {
    "calories": 0,
    "protein_g": 0,
    "fat_g": 0,
    "carbs_g": 0
  },
  "prep_time_minutes": 0,
  "ingredients": [{ "name": "string", "amount": "string" }],
  "steps": ["string"],
  "substitutions": ["string"]
}
```

Notes:

- `macros` from Gemini are **AI estimates** for the whole dish (older recipes: unknown). They can contradict the ingredients: a live test returned 360 g of chicken breast labelled 400 kcal and 45 g protein, although that much raw chicken alone has roughly 80 g protein.
- Ingredient `amount` is free text; new recipes are asked for grams.
- Saved recipes may also have `source` (`"own"` when hand-written, absent for AI), `servings` (how many portions it makes), `eaten_portions` (person id to portions eaten last time) and `notes`. Older rows lack them. See the [count portions design](superpowers/specs/2026-12-26-count-portions-design.md).
- `macros` is null for hand-written recipes and for AI recipes whose ingredients were edited, because the old numbers no longer apply. `prep_time_minutes` can be null too.
- `macros` stays an AI estimate and the UI labels it so. Calculated values are returned next to the recipe as `nutrition`.
- `adapted` (`breakfast`, `lunch`, `dinner` or `snack`) marks a recipe whose amounts were scaled to people's targets. See the [design](superpowers/specs/2026-12-26-adapting-design.md).

## What works

| Check | Result |
|-------|--------|
| Backend starts; `/`, `/favorites` | OK |
| `/generate` and `/refine` with live Gemini | OK, about 5-15 s including the calories; within 2 kcal of the target |
| `/save`, `DELETE /favorites/{id}` | OK |
| Calorie calculation with live Gemini, all 8 saved recipes | OK, about 2-10 s each; 36 of 39 foods matched to USDA |
| `/api/products/read-label` with live Gemini | OK, about 4 s, on drawn labels only; no real package was tried |
| `/api/diary/read` with live Gemini | OK, 3-7 s for typed meals. For photos only a drawn picture was tried, no real food photo |
| `pytest` | 213 pass, about 20 s |
| `ruff check` | Clean |
| `ng build` | OK |
| `ng test` | 143 pass |
| `ng lint` | Clean |
| `start_all.py` | OK; the backend listens on this computer only |
| Docker | Built and run on Docker Desktop on 2026-12-26: logins, HTTPS with a local certificate, backup and restore work. Not run on a real server |

## Known defects

**Incomplete or misleading**

1. Refine is limited to 2 edits and is hidden after saving. Saved recipes can be edited by hand but not refined by AI.
2. Editing does not show an AI recipe's description or substitutions, so they can become outdated.
3. Older API messages are in Russian, although the UI is English.
4. Adapting scales all ingredients equally and does not rewrite the steps; the card warns when they mention amounts.
5. AI can match a food to a similar one, for example processed cheese to cream cheese. The match is shown and can be corrected.

6. When a request names its own calories, the app does not check that the recipe keeps to them. The dish is still shared in proportion to the people's targets, so one portion can be above the number asked for.
7. Weights read from a photo are guesses, and hidden fat or sugar cannot be seen. The screen marks guessed weights.

**Fragile**

8. Five wrong passwords block that name for a minute, also for its owner. Someone who knows the name can keep it blocked; devices that are already logged in are not affected.
9. One SQLite connection is shared by all threads and opened at import time. It has no statement cache, because threads sharing a cached query mixed up each other's rows. `tests/conftest.py` redirects the path first.

## Related docs

- [Product vision](PRODUCT_VISION.md)
- [Roadmap](ROADMAP.md)
- [Personalization spec](PERSONALIZATION_SPEC.md)
