# Architecture (As-Is)

Local, single-user **AI Recipe Assistant**: PDF cookbooks are embedded into ChromaDB; recipe requests go through FastAPI RAG + Gemini structured JSON; the Angular SPA displays, refines, and favorites results.

## Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | Angular 21, TypeScript, RxJS, Vitest |
| Backend | Python, FastAPI, Uvicorn, Pydantic |
| LLM | Google Gemini (`gemini-2.5-flash`) via `google-genai` |
| Embeddings | `gemini-embedding-001` |
| Vector store | ChromaDB (`pp_recipes_knowledge`) |
| Relational DB | SQLite (`data/pp_recipes.db`) |
| PDF | PyPDF |
| Ops | `docker-compose.yml`, `start_all.py`, `launcher.py` |

There is no auth, ORM, or multi-tenant isolation. Behaviour below was last checked by running the app on 2026-12-26 (Python 3.14, Node 24).

## High-level data flow

```mermaid
flowchart LR
  PDF[PDF cookbooks in data/] --> Ingest[scripts/ingest.py]
  Ingest --> Chroma[ChromaDB chunks]
  TOC[scripts/extract_catalog.py] --> CatalogJSON[data/catalog.json]
  UI[Angular SPA] -->|POST /api/recipes/generate| API[recipes router]
  API --> RAG[ai_service]
  Chroma --> RAG
  RAG --> Gemini[Gemini structured JSON]
  Gemini --> UI
  UI -->|save / favorites| SQLite[(saved_recipes)]
  UI -->|GET catalog| CatalogJSON
```

### Runtime request path (generate)

1. User enters a free-text query on the Generator page.
2. Frontend `RecipeService` posts `{ query }` to `/api/recipes/generate`.
3. `generate_recipe_from_ai` embeds the query, retrieves top-2 Chroma chunks, builds a RAG prompt, and calls Gemini with a JSON response schema.
4. Parsed recipe JSON is returned and rendered in `CardComponent`.
5. Optional refine posts the current recipe + modification text; Gemini must recalculate macros.
6. Optional save stores `original_query` + `recipe_json` in SQLite.

## Module map

### Backend (`app/`)

| Path | Responsibility |
|------|----------------|
| [`app/main.py`](../app/main.py) | FastAPI app, CORS `*`, mounts recipes router only |
| [`app/config.py`](../app/config.py) | Paths (`DATA_DIR`, Chroma, SQLite, catalog), model names |
| [`app/database.py`](../app/database.py) | SQLite init + Chroma client/collection |
| [`app/schemas.py`](../app/schemas.py) | Pydantic request/recipe shapes |
| [`app/ai_service.py`](../app/ai_service.py) | RAG generate + refine + Gemini schema/prompts |
| [`app/routers/recipes.py`](../app/routers/recipes.py) | HTTP API for recipes and the catalog |
| [`app/recipe_edits.py`](../app/recipe_edits.py) | What the server sets when a recipe is written or edited by hand |
| [`app/nutrition.py`](../app/nutrition.py) | All calorie and portion arithmetic; pure functions |
| [`app/food_db.py`](../app/food_db.py) | USDA list, search, and the household's food list |
| [`app/food_ai.py`](../app/food_ai.py) | Gemini: amounts to grams, ingredient names to USDA entries |
| [`app/routers/foods.py`](../app/routers/foods.py) | Food search and corrections |
| [`app/routers/household.py`](../app/routers/household.py) | People and their daily targets |

### Frontend (`frontend/src/app/`)

| Path | Responsibility |
|------|----------------|
| [`routes.ts`](../frontend/src/app/routes.ts) | `/` Generator, `/favorites` My recipes, `/recipes/new`, `/recipes/:id/edit`, `/people`, `/catalog` |
| [`services/language.service.ts`](../frontend/src/app/services/language.service.ts), [`russian.ts`](../frontend/src/app/services/russian.ts) | English/Russian selector. English texts are the keys; `russian.spec.ts` checks every screen for leftover English |
| [`api/api.service.ts`](../frontend/src/app/api/api.service.ts) | HTTP client for recipe API |
| [`api/models/all.i.ts`](../frontend/src/app/api/models/all.i.ts) | `Recipe`, `Macros`, `Ingredient`, `SavedRecipe` |
| [`pages/generator/`](../frontend/src/app/pages/generator/) | Generate / refine / save UX |
| [`pages/favorites/`](../frontend/src/app/pages/favorites/) | "My recipes": list / detail / delete, links to the form |
| [`pages/recipe-form/`](../frontend/src/app/pages/recipe-form/) | Write a recipe, or edit any saved one |
| [`pages/people/`](../frontend/src/app/pages/people/) | Add, edit and remove people |
| [`components/nutrition-details/`](../frontend/src/app/components/nutrition-details/) | Calculate calories, show where they come from, correct them |
| [`components/portions/`](../frontend/src/app/components/portions/) | Share a dish between people, and adapt its amounts to them |
| [`pages/catalog/`](../frontend/src/app/pages/catalog/) | Cookbook TOC groups |
| [`components/card.component/`](../frontend/src/app/components/card.component/) | Recipe display |
| [`components/macros/`](../frontend/src/app/components/macros/) | Protein, fat and carbs with a bar of their share of calories |
| [`components/icon/`](../frontend/src/app/components/icon/) | Inline SVG icons |
| [`styles.css`](../frontend/src/styles.css) | Light and dark colours, buttons, fields. See the [design](superpowers/specs/2026-12-26-soft-design.md) |
| [`components/toast.component/`](../frontend/src/app/components/toast.component/) + [`services/toast.service.ts`](../frontend/src/app/services/toast.service.ts) | Toast messages |

### Scripts

| Path | Responsibility |
|------|----------------|
| [`scripts/ingest.py`](../scripts/ingest.py) | PDF → chunks → embeddings → Chroma (`BOOKS = ["book1.pdf"]`) |
| [`scripts/extract_catalog.py`](../scripts/extract_catalog.py) | TOC pages → Gemini → grouped catalog JSON (`BOOKS_TOC` maps each PDF to 0-based page indexes) |
| [`scripts/inspect_db.py`](../scripts/inspect_db.py) | Debug Chroma dump |
| [`scripts/build_usda_foods.py`](../scripts/build_usda_foods.py) | USDA download → `data/usda_foods.csv`; only needed to renew it |

## API surface (mounted)

Prefix: `/api/recipes`

| Method | Path | Role |
|--------|------|------|
| `POST` | `/generate` | RAG + Gemini recipe |
| `POST` | `/refine` | Modify existing recipe |
| `POST` | `/save` | Persist favorite |
| `POST` | `/own` | Save a hand-written recipe |
| `POST` | `/parse` | Rough notes → form fields via Gemini; saves nothing |
| `GET` | `/favorites` | List all saved recipes |
| `PUT` | `/favorites/{id}` | Edit a saved recipe |
| `POST` | `/favorites/{id}/nutrition` | Work out grams and foods, asking Gemini only about unknown ones |
| `PUT` | `/favorites/{id}/grams` | Correct one ingredient's grams |
| `GET` | `/favorites/{id}/portions` | Share the dish between people for a meal |
| `GET` `POST` | `/favorites/{id}/adapted` | Preview new amounts for people and a meal; save them as a new recipe |
| `DELETE` | `/favorites/{id}` | Delete favorite |
| `GET` | `/catalog` | Cookbook TOC catalog |

Outside that prefix: `GET /api/foods/usda?q=`, `PUT /api/foods`, and `GET POST PUT DELETE /api/household/members`.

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

Ingredients in `recipe_json` gain `grams` and `grams_source` once calculated. Totals are not stored: `recipe_nutrition` works them out on every read, so a corrected food updates every recipe. See the [design](superpowers/specs/2026-12-26-portions-design.md).

The household's `data/pp_recipes.db` also holds two tables that no code uses:

| Table | Rows | Notes |
|-------|------|-------|
| `favorite_recipes` | 3 | Older favorites. Copied into `saved_recipes` on 2026-12-26; the originals were kept |
| `user_settings` | 1 | From a removed single-profile settings feature: `height_cm`, `weight_kg`, `goal` |

Do not drop `user_settings` without migrating its row. A backup from before the copy is in `data/pp_recipes.backup-2026-12-26.db`.

### ChromaDB — `pp_recipes_knowledge`

- Documents: text chunks from PDFs
- Embeddings: Gemini embedding vectors
- Metadata: `{ "source": "<filename.pdf>" }`
- Currently 48 chunks from one 71-page Russian cookbook; 3072-dimension vectors, L2 distance

The chunker splits on blank lines, but PyPDF output has them only between some pages. Chunks therefore follow page boundaries, not recipes: the median is about 1,200 characters, the largest 16,102 (front matter), and 13 chunks contain more than one recipe title.

46 chunks contain an ingredient table with weights in grams (`Норма вложения (г)`), but only 2 mention calories. The book supplies ingredient amounts; it does not supply nutrition values.

### Catalog — `data/catalog.json`

Array of `{ groupName, values: string[] }` extracted from cookbook tables of contents.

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

- Macros are **AI estimates** and nothing says whether they cover the whole dish or one serving. They can contradict the ingredients: a live test returned 360 g of chicken breast labelled 400 kcal and 45 g protein, although that much raw chicken alone has roughly 80 g protein.
- Ingredient `amount` is free-text (e.g. `"200g"`), not structured grams.
- No `portions` or member IDs.
- Saved recipes may also have `source` (`"own"` when hand-written, absent for AI), `servings` and `notes`. Older rows lack them.
- `macros` is null for hand-written recipes and for AI recipes whose ingredients were edited, because the old numbers no longer apply. `prep_time_minutes` can be null too.
- `macros` stays an AI estimate and the UI labels it so. Calculated values are returned next to the recipe as `nutrition`, for saved recipes only.
- `adapted` (`breakfast`, `lunch`, `dinner` or `snack`) marks a recipe whose amounts were scaled to people's targets. See the [design](superpowers/specs/2026-12-26-adapting-design.md).
- Asking in plain text for one 400 kcal and one 600 kcal portion returned a single 400 kcal recipe with no split.

## AI / RAG behavior

**Generate**

1. Embed user query.
2. Query Chroma with `n_results=2`.
3. Prompt rules: prefer knowledge base; fallback to model knowledge; fill missing macros/details; respond in the query language.
4. Temperature `0.4`, JSON mime type + response schema.

**Refine**

1. Pass current recipe JSON + user modification.
2. Require macro recalculation when ingredients change.
3. Same JSON schema.

## What works

| Check | Result |
|-------|--------|
| Backend starts; `/`, `/favorites`, `/catalog` | OK |
| `/generate` and `/refine` with live Gemini | OK, about 5 s for a generate |
| `/save`, `DELETE /favorites/{id}` | OK |
| Catalog extraction with live Gemini | OK, 60 recipes in 8 groups |
| Calorie calculation with live Gemini, all 8 saved recipes | OK, about 2-10 s each; 36 of 39 foods matched to USDA |
| `pytest` | 108 pass, 20-45 s |
| `ruff check` | Clean |
| `ng build` | OK |
| `ng test` | 81 pass |
| `ng lint` | Clean |
| Ingest | Tested with a fake Gemini client; not re-run against the real book |
| `start_all.py` | OK; the backend listens on this computer only. `launcher.py` reads `APP_HOST`, which the Dockerfile sets to `0.0.0.0` |
| Docker | Not checked (the daemon was not running). It publishes ports 80 and 8000 to the network, and the app has no login |

## Known defects

**Incomplete or misleading**

1. Refine is limited to 2 edits and is hidden after saving. Saved recipes can be edited by hand but not refined by AI.
2. Editing does not show an AI recipe's description or substitutions, so they can become outdated.
3. Older API messages are in Russian, although the UI is English.
4. Portions and adapting work only for saved recipes. Adapting scales all ingredients equally and does not rewrite the steps; the card warns when they mention amounts.
5. AI can match a food to a similar one, for example processed cheese to cream cheese. The match is shown and can be corrected.

**Fragile**

6. `/generate` and `/refine` are `async` but make blocking Gemini calls, so one generation blocks every other request.
7. Retrieval always takes 2 chunks with no relevance cutoff, and the response does not say whether the recipe came from the book.
8. Chunks follow PDF pages, not recipes.
9. Book lists are hardcoded in `ingest.py` and `extract_catalog.py`.
10. One SQLite connection is shared globally and opened at import time. `tests/conftest.py` works around this by redirecting the paths first.

## Related docs

- [Product vision](PRODUCT_VISION.md)
- [Roadmap](ROADMAP.md)
- [Personalization spec](PERSONALIZATION_SPEC.md)
