# AI Recipe Assistant

App for a two-person household (the owner and their wife). It should:

1. Write a healthy recipe on request, sized for the people eating. (Cookbooks were removed on 2026-12-26; the owner is looking for better ones.)
2. Say how much of a shared dish **each person** eats, and the calories in that portion.
3. Keep their recipes in one place, including ones they write themselves.
4. Adapt a recipe they already have to different people or calorie targets.
5. Keep a food diary: read a meal from words or a photo, and add up each person's day.
6. Log weight and suggest small changes to the daily calories. Safety limits are in `app/weight.py`; do not loosen them without asking.
7. Keep one shared shopping list, filled from recipes or by hand.
8. Use the label values of products they often buy, typed or read from a photo of the package, and keep a list of snacks at home.
9. Keep usual meals (a recipe with its sides, coffee with milk) to pick from in the diary.

All nine work today. Adapting scales the whole dish; it does not change its balance.

## Where to look

| Need | File |
|---|---|
| How the code works now, known defects | `docs/ARCHITECTURE.md` |
| What the product should become | `docs/PRODUCT_VISION.md` |
| What to build next, open decisions | `docs/ROADMAP.md` |
| How it runs on the owner's server | `docs/HOSTING.md` |
| Agreed designs, with the reasons | `docs/superpowers/specs/` |

Project skills: `run-app`, `change-recipe-schema`.

## Commands

From the repo root, in Git Bash:

```bash
.venv/Scripts/python start_all.py                    # backend :8020 + frontend :4200, uses real data
.venv/Scripts/python -m pytest -q                    # backend tests, about 45 s; needs requirements-dev.txt
.venv/Scripts/ruff check app scripts tests           # backend lint
(cd frontend && npx ng build)
(cd frontend && npx ng test --watch=false)
(cd frontend && npx ng lint)
```

Backend tests use temporary databases and never call Gemini. `tests/conftest.py` must redirect the path in `app.config` before anything imports `app.database`.

## Rules

- **`data/` holds the only copy of the household's saved recipes, and git ignores it.** Test against a copy (`run-app` does this). Back up `data/pp_recipes.db` before changing its schema.
- **Importing `app.database` opens the real database**, so any import of `app.main` or `app.ai_service` does too.
- **Compute calories and portions in code, not in the prompt.** Gemini's macros are guesses and can contradict its own ingredient list.
- **Corrections by the household always win.** AI may add foods and grams that are unknown, never replace existing ones.
- **Never send people's names or body data to Gemini.** It may know the number of people and one calorie total for the meal, gets the words or photo of a meal for the diary, without saying whose it is, photos of food packages, and the names of the household's products and snacks.
- **Every `/api` route needs a login, except logging in.** `app/main.py` adds this to each router. One installation is one family: every login sees everything.
- **The GitHub repo is public.** Never commit `.env`, databases, body measurements or cookbook PDFs.
- `/generate`, `/refine`, `/parse`, `/favorites/{id}/nutrition`, `/favorites/{id}/cooked-weight` (POST), `/api/diary/read` and `/api/products/read-label` call the paid Gemini API, and so do saving a product without macros and saving a snack with a new name. It allows only about 15 requests a minute, shared with the live app. Use them sparingly in testing.
- Recipes answer in the language of the query. UI text is written in English as `t('...')`, with its Russian in `frontend/src/app/services/russian.ts`; a missing translation does not compile.

## Conventions

- Backend: FastAPI routers in `app/routers/`, plain `sqlite3` without an ORM, paths and model names in `app/config.py`.
- Frontend: Angular 21 standalone components, signals, `inject()`, `@if`/`@for`, 4-space indent. User-facing results and errors go through `ToastService`. Colours, buttons and fields come from `frontend/src/styles.css`; icons from `app-icon`.
- When a change makes a statement in `docs/` untrue, update that doc in the same change.
