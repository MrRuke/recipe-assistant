# Own Recipes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the household write, tidy and edit its own recipes.

**Architecture:** New optional fields live inside `recipe_json`, so the database schema is unchanged. The server decides `source` and `macros`; the browser sends only form fields. One form page serves both writing and editing.

**Tech Stack:** FastAPI, sqlite3, google-genai, Angular 21 reactive forms.

**Spec:** `docs/superpowers/specs/2026-12-26-own-recipes-design.md`

## Global Constraints

- No database schema change. Tests never touch the real `data/` or call Gemini.
- Only the name and one ingredient are required.
- AI never fills in what the notes do not say.
- UI text is English; messages go through `ToastService`.
- Commit only when the owner asks.

## Review Focus

1. Save pressed twice: only one recipe is created (Task 2).
2. The recipe was deleted elsewhere while being edited: the form keeps its content and says so (Tasks 1, 2).
3. AI fails: the rough notes stay in the box (Task 2).
4. An amount typed without an ingredient name: reported, not silently lost (Task 2).
5. Older recipes without the new fields: display and edit normally (Tasks 1, 3).

### Task 1: Backend

**Files:** create `app/recipe_edits.py`, `tests/test_own_recipes.py`; modify `app/schemas.py`, `app/ai_service.py`, `app/routers/recipes.py`

**Produces:**
- `RecipeInput`: `title: str`, `servings: int | None`, `prep_time_minutes: int | None`, `ingredients: list[IngredientInput]` (`name`, `amount`), `steps: list[str]`, `notes: str`
- `new_own_recipe(form: RecipeInput) -> dict`, `apply_edit(stored: dict, form: RecipeInput) -> dict`
- `parse_recipe_text(text: str) -> dict`, with `RecipeInput` fields that may be blank
- `POST /own` and `PUT /favorites/{id}` return the saved favorite; `POST /parse` takes `{text}`

- [ ] Tests in `tests/test_own_recipes.py`, watch them fail, implement, watch them pass

### Task 2: Recipe form

**Files:** create `frontend/src/app/pages/recipe-form/` (component, template, styles, spec); modify `routes.ts`, `api.service.ts`, `all.i.ts`

**Produces:** routes `recipes/new` and `recipes/:id/edit`; `RecipeService.parseRecipe(text)`, `createRecipe(form)`, `updateRecipe(id, form)`; types `RecipeForm`, and optional `source`, `servings`, `notes` on `Recipe`

- [ ] Tests in `recipe-form.component.spec.ts`, watch them fail, implement, watch them pass

### Task 3: My recipes page and card

**Files:** modify the favorites and card components, `app.html`, and their specs

- [ ] Tests: "Ours" label, "Calories not calculated yet", notes, servings, edit links, older recipes unchanged

### Task 4: Check and document

- [ ] Run everything, try it in the browser on a scratch copy, make one live `/parse` call
- [ ] Update `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `CLAUDE.md` and the `change-recipe-schema` skill
