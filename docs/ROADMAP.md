# Roadmap

Phased plan from the current RAG recipe app to a household-aware, per-person portion assistant. See [PRODUCT_VISION.md](PRODUCT_VISION.md) for the north star and [PERSONALIZATION_SPEC.md](PERSONALIZATION_SPEC.md) for P1–P3 technical detail.

## Phase overview

| Phase | Focus | Outcome |
|-------|--------|---------|
| **P0** | Polish existing app | Reliable catalog, UX copy, fewer broken edges |
| **P1** | Household members CRUD | Persist and manage people at the table |
| **P2** | Nutrition engine | Deterministic daily + meal kcal budgets |
| **P3** | Personalized generate/refine | AI returns per-person grams/kcal |
| **P4** | Later enhancements | Meal plans, shopping list, stronger RAG, optional auth |

```mermaid
flowchart LR
  P0[P0 Polish] --> P1[P1 Household]
  P1 --> P2[P2 Nutrition]
  P2 --> P3[P3 AI Portions]
  P3 --> P4[P4 Later]
```

---

## P0 — Polish existing app

Stabilize what already ships before adding personalization.

**Work**

- Wire catalog tags → generator (prefill query / navigate with title)
- Fix catalog write path: always save to `data/catalog.json` (API `CATALOG_PATH`); remove or sync root `catalog.json` confusion
- Replace favorites `'Test'` toasts with real success/error copy
- Fix nav typo (“My favories” → “My favorites”)
- Align README with Angular 21 and `gemini-embedding-001`
- Fix catalog TS type (`values: string[]`)
- Decide fate of orphan settings WIP: leave unused until P1, or remove/stub cleanly to avoid broken imports

**Done when**

- Catalog click produces a generation path
- Catalog file the API reads is the one the extract script writes
- Obvious UX bugs above are gone

---

## P1 — Household members CRUD

Replace the single-user settings sketch with multi-person household storage.

**Work**

- SQLite table `household_members` (see spec)
- FastAPI router `/api/household/members` (list/create/update/delete)
- Angular Household page (create/edit/delete members)
- Nav + route entry
- Retire or migrate orphan `settings` UI/router toward household members

**Done when**

- User can save multiple people with height, weight, age, sex, activity, goal
- Data survives restart (SQLite)

---

## P2 — Nutrition engine

Compute calorie budgets in code; do not ask the LLM for BMR/TDEE.

**Work**

- Module e.g. `app/nutrition.py`: Mifflin–St Jeor → activity multiplier → goal offset → `daily_kcal`
- Meal budget helper from `meal_type` (breakfast / lunch / dinner / snack percentages)
- API or service helpers that return budgets for selected `member_ids`
- Optional: show daily/meal kcal on the Household page for transparency

**Done when**

- Given member profiles + meal type, backend returns stable numeric meal budgets per person
- Values are unit-tested for a few known profile fixtures

---

## P3 — Personalized generate / refine

Connect household + nutrition into RAG generation and the recipe card.

**Work**

- Extend `GenerateRequest` / refine flow with optional `member_ids[]` + `meal_type`
- Extend Gemini JSON schema with `servings_total` + `portions[]`
- Inject per-person meal budgets into generate/refine prompts
- Prompt rules: portions must align with budgets; sum of portion macros ≈ total macros
- Frontend: member multi-select + meal type on Generator
- Frontend: card section listing each person’s grams + kcal (and macros)
- Favorites store the personalized JSON as returned

**Done when**

- “Dinner with chicken” for two selected members returns distinct portion amounts and kcal (e.g. 300g/400kcal vs 500g/600kcal style output)
- Refine keeps or recalculates portions when the dish changes

---

## P4 — Later

After the core personalization loop works:

| Idea | Notes |
|------|--------|
| Multi-day meal plans | Use daily budgets across breakfast/lunch/dinner |
| Shopping list | Aggregate ingredients from one or more recipes |
| Stronger RAG | Higher `n_results`, multi-PDF ingest UX, better chunking |
| Optional auth | Only if multi-device / multi-household hosting is needed |
| Macro targets beyond kcal | Protein-focused goals, simple macro splits |
| Validate AI macros | Cross-check with a local nutrition table for staple foods |

---

## Suggested implementation order (files)

When coding starts (separate from this docs phase):

1. `app/database.py` — `household_members`
2. `app/schemas.py` + `app/routers/household.py` + mount in `main.py`
3. Angular household page + API service methods
4. `app/nutrition.py` + tests
5. `app/ai_service.py` schema/prompt + `recipes` router request fields
6. Generator UI + `CardComponent` portions display

## Related docs

- [Architecture](ARCHITECTURE.md)
- [Product vision](PRODUCT_VISION.md)
- [Personalization spec](PERSONALIZATION_SPEC.md)
