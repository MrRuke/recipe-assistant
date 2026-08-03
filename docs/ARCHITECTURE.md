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

There is no auth, ORM, or multi-tenant isolation.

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
| [`app/routers/recipes.py`](../app/routers/recipes.py) | HTTP API for generate/refine/save/favorites/catalog |
| [`app/routers/settings.py`](../app/routers/settings.py) | **Orphan WIP** — single-user settings router (not mounted) |

### Frontend (`frontend/src/app/`)

| Path | Responsibility |
|------|----------------|
| [`routes.ts`](../frontend/src/app/routes.ts) | `/` Generator, `/favorites`, `/catalog` |
| [`api/api.service.ts`](../frontend/src/app/api/api.service.ts) | HTTP client for recipe API |
| [`api/models/all.i.ts`](../frontend/src/app/api/models/all.i.ts) | `Recipe`, `Macros`, `Ingredient`, `SavedRecipe` |
| [`pages/generator/`](../frontend/src/app/pages/generator/) | Generate / refine / save UX |
| [`pages/favorites/`](../frontend/src/app/pages/favorites/) | List / detail / delete favorites |
| [`pages/catalog/`](../frontend/src/app/pages/catalog/) | Cookbook TOC groups |
| [`pages/settings/`](../frontend/src/app/pages/settings/) | **Orphan WIP** — single-profile UI (not routed/nav-linked) |
| [`components/card.component/`](../frontend/src/app/components/card.component/) | Recipe display |
| [`services/language.service.ts`](../frontend/src/app/services/language.service.ts) | EN/RU copy (partially used) |

### Scripts

| Path | Responsibility |
|------|----------------|
| [`scripts/ingest.py`](../scripts/ingest.py) | PDF → ~800-char chunks → embeddings → Chroma (`BOOKS = ["book1.pdf"]`) |
| [`scripts/extract_catalog.py`](../scripts/extract_catalog.py) | TOC pages → Gemini → grouped catalog JSON |
| [`scripts/inspect_db.py`](../scripts/inspect_db.py) | Debug Chroma dump |

## API surface (mounted)

Prefix: `/api/recipes`

| Method | Path | Role |
|--------|------|------|
| `POST` | `/generate` | RAG + Gemini recipe |
| `POST` | `/refine` | Modify existing recipe |
| `POST` | `/save` | Persist favorite |
| `GET` | `/favorites` | List favorites |
| `DELETE` | `/favorites/{id}` | Delete favorite |
| `GET` | `/catalog` | Cookbook TOC catalog |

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

No household members, servings, or nutrition targets are persisted in the runnable schema.

### ChromaDB — `pp_recipes_knowledge`

- Documents: text chunks from PDFs
- Embeddings: Gemini embedding vectors
- Optional metadata: `{ "source": "<filename.pdf>" }`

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

- Macros are **whole-recipe AI estimates**, not per person.
- Ingredient `amount` is free-text (e.g. `"200g"`), not structured grams.
- No `servings`, `portions`, or member IDs.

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

## Settings WIP (not integrated)

A partial single-user profile feature exists on disk but is **not part of the runnable app**:

| Piece | Status |
|-------|--------|
| [`app/routers/settings.py`](../app/routers/settings.py) | Present; expects `user_settings` + `UserSettingsSchema` |
| [`app/schemas.py`](../app/schemas.py) | **Missing** `UserSettingsSchema` |
| [`app/database.py`](../app/database.py) | **Missing** `user_settings` table |
| [`app/main.py`](../app/main.py) | Settings router **not mounted** |
| Settings Angular page | Present under `pages/settings/` |
| Routes / nav | Settings **not linked** |
| `RecipeService` settings methods | **Missing** (component calls them anyway) |
| AI generate/refine | **Does not** read profile data |

This WIP models a **single** user (`height_cm`, `weight_kg`, `goal`) with a UI note that AI personalization is “soon.” It is a starting sketch for personalization, not household multi-person support.

## Known rough edges

1. **Catalog → generate not wired** — catalog tags display but do not navigate/fill the generator query.
2. **Catalog write path inconsistency** — `extract_catalog.py` computes `data/catalog.json` but currently writes root `catalog.json`; the API reads `data/catalog.json` via `CATALOG_PATH`.
3. **Favorites toasts** — hard-coded `'Test'` messages in favorites load/delete error/success paths.
4. **Nav typo** — “My favories” in [`app.html`](../frontend/src/app/app.html).
5. **README drift** — claims Angular 17+ and `text-embedding-004`; code uses Angular 21 and `gemini-embedding-001`.
6. **Mixed RU/EN** — API messages and some UI copy mix languages; `LanguageService` exists but is not fully applied.
7. **Catalog TypeScript type** — `Test` interface uses `values: string` while API returns `string[]`.
8. **Ingest book list** — hardcoded `BOOKS = ["book1.pdf"]`.
9. **Settings orphan** — incomplete backend/frontend wiring (see above).

## Related docs

- [Product vision](PRODUCT_VISION.md)
- [Roadmap](ROADMAP.md)
- [Personalization spec](PERSONALIZATION_SPEC.md)
