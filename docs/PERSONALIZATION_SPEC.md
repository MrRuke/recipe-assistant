# Personalization Spec (P1–P3)

Technical design for household members, deterministic nutrition budgets, and AI-scaled per-person portions. Implements the vision in [PRODUCT_VISION.md](PRODUCT_VISION.md) and phases in [ROADMAP.md](ROADMAP.md).

## Design choice (locked)

1. **Compute** each member’s `daily_kcal` with Mifflin–St Jeor + activity + goal offset (deterministic Python).
2. **Derive** a `meal_budget_kcal` from `meal_type`.
3. **Pass** those budgets into Gemini so it scales one shared recipe and returns `portions[]` (grams + macros per person).

AI invents the dish/steps from RAG; math owns calorie budgets.

## End-to-end flow

```mermaid
sequenceDiagram
  participant User
  participant UI as Angular
  participant API as FastAPI
  participant Nutri as NutritionEngine
  participant AI as GeminiRAG

  User->>UI: Save members height weight goal
  UI->>API: CRUD household_members
  User->>UI: Ask dinner chicken for selected members
  UI->>API: generate query plus member_ids meal_type
  API->>Nutri: daily_kcal and meal_budget per member
  API->>AI: RAG prompt plus per-person budgets
  AI-->>API: recipe plus portions array
  API-->>UI: Adapted recipe
  UI-->>User: Person1 300g 400kcal Person2 500g 600kcal
```

---

## 1. Household member model

### Fields

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `id` | int | yes (DB) | Primary key |
| `name` | string | yes | Display name on portions |
| `height_cm` | int | yes | e.g. 175 |
| `weight_kg` | float | yes | e.g. 70 |
| `age` | int | yes | Needed for BMR |
| `sex` | enum | yes | `male` \| `female` |
| `activity` | enum | yes | See below |
| `goal` | enum | yes | `lose` \| `maintain` \| `gain` |
| `created_at` | datetime | yes | Default now |

### Activity levels

| Value | Multiplier (TDEE) |
|-------|-------------------|
| `sedentary` | 1.2 |
| `light` | 1.375 |
| `moderate` | 1.55 |
| `active` | 1.725 |
| `very_active` | 1.9 |

### Computed (not required in DB)

| Field | Source |
|-------|--------|
| `bmr` | Mifflin–St Jeor |
| `tdee` | `bmr * activity_multiplier` |
| `daily_kcal` | goal-adjusted `tdee` |
| `meal_budget_kcal` | `daily_kcal * meal_fraction` |

### SQLite

```sql
CREATE TABLE IF NOT EXISTS household_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  height_cm INTEGER NOT NULL,
  weight_kg REAL NOT NULL,
  age INTEGER NOT NULL,
  sex TEXT NOT NULL CHECK (sex IN ('male', 'female')),
  activity TEXT NOT NULL CHECK (
    activity IN ('sedentary', 'light', 'moderate', 'active', 'very_active')
  ),
  goal TEXT NOT NULL CHECK (goal IN ('lose', 'maintain', 'gain')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### Migration from settings WIP

Orphan single-row `user_settings` / Settings UI (if completed later) should be **replaced** by `household_members`. If any local settings data exists at implementation time, offer a one-time import into a member named “Me”; otherwise delete unused settings routes/components during P1.

---

## 2. Nutrition engine

Suggested module: `app/nutrition.py`.

### Mifflin–St Jeor (BMR)

- Male: `10 * weight_kg + 6.25 * height_cm - 5 * age + 5`
- Female: `10 * weight_kg + 6.25 * height_cm - 5 * age - 161`

### Goal offset (from TDEE)

| Goal | Adjustment |
|------|------------|
| `lose` | `tdee - 400` (floor at 1200 kcal unless product decides otherwise) |
| `maintain` | `tdee` |
| `gain` | `tdee + 300` |

Round `daily_kcal` to nearest integer.

### Meal fractions

| `meal_type` | Fraction of `daily_kcal` |
|-------------|--------------------------|
| `breakfast` | 0.25 |
| `lunch` | 0.30 |
| `dinner` | 0.35 |
| `snack` | 0.10 |
| `unspecified` | 0.30 (default when omitted) |

`meal_budget_kcal = round(daily_kcal * fraction)`.

### Example

Person A: lose → `daily_kcal` ≈ 1800 → dinner budget ≈ **630**  
Person B: maintain → `daily_kcal` ≈ 2400 → dinner budget ≈ **840**

Gemini is instructed to land each portion near that budget (exact grams depend on the dish energy density).

---

## 3. API

### Household CRUD (new)

Prefix: `/api/household`

| Method | Path | Body / params | Response |
|--------|------|---------------|----------|
| `GET` | `/members` | — | `{ "members": HouseholdMember[] }` |
| `POST` | `/members` | member fields (no id) | created member |
| `PUT` | `/members/{id}` | member fields | updated member |
| `DELETE` | `/members/{id}` | — | `{ "status": "success" }` |

Pydantic sketches:

```python
class HouseholdMemberCreate(BaseModel):
    name: str
    height_cm: int
    weight_kg: float
    age: int
    sex: Literal["male", "female"]
    activity: Literal["sedentary", "light", "moderate", "active", "very_active"]
    goal: Literal["lose", "maintain", "gain"]

class HouseholdMember(HouseholdMemberCreate):
    id: int
    created_at: str | None = None
```

Optional convenience: include computed `daily_kcal` on GET responses for UI transparency.

### Recipe generate / refine (extend)

```python
class GenerateRequest(BaseModel):
    query: str
    member_ids: list[int] = []
    meal_type: Literal["breakfast", "lunch", "dinner", "snack", "unspecified"] = "unspecified"

class RefineRequest(BaseModel):
    current_recipe: dict
    refinement: str
    member_ids: list[int] = []
    meal_type: Literal["breakfast", "lunch", "dinner", "snack", "unspecified"] = "unspecified"
```

Behavior:

- `member_ids` empty → current behavior (whole-recipe macros only; `portions` may be `[]` or omitted for backward compatibility).
- `member_ids` non-empty → load members, compute budgets, inject into prompt, require `portions` in the response.

Mount household router in [`app/main.py`](../app/main.py) alongside recipes.

---

## 4. Recipe JSON extension

Keep existing fields; add:

```json
{
  "title": "Chicken dinner",
  "description": "...",
  "servings_total": 2,
  "macros": {
    "calories": 1000,
    "protein_g": 115,
    "fat_g": 30,
    "carbs_g": 50
  },
  "prep_time_minutes": 40,
  "ingredients": [
    { "name": "chicken", "amount": "800g" }
  ],
  "steps": ["..."],
  "substitutions": ["..."],
  "portions": [
    {
      "member_id": 1,
      "member_name": "Alex",
      "amount_g": 300,
      "macros": {
        "calories": 400,
        "protein_g": 45,
        "fat_g": 12,
        "carbs_g": 20
      }
    },
    {
      "member_id": 2,
      "member_name": "Sam",
      "amount_g": 500,
      "macros": {
        "calories": 600,
        "protein_g": 70,
        "fat_g": 18,
        "carbs_g": 30
      }
    }
  ]
}
```

### Gemini schema additions

- `servings_total`: integer
- `portions`: array of objects with `member_id`, `member_name`, `amount_g`, `macros` (same shape as top-level macros)
- When members were requested, `portions` is required and must include one entry per member

### TypeScript (`all.i.ts`)

```ts
export interface Portion {
  member_id: number;
  member_name: string;
  amount_g: number;
  macros: Macros;
}

export interface Recipe {
  title: string;
  description: string;
  macros: Macros;
  prep_time_minutes: number;
  ingredients: Ingredient[];
  steps: string[];
  substitutions: string[];
  servings_total?: number;
  portions?: Portion[];
}
```

---

## 5. Prompt contract

When `member_ids` is non-empty, append a block such as:

```text
HOUSEHOLD MEAL TARGETS:
- meal_type: dinner
- Alex (id=1): target ~400 kcal for this meal (goal=lose, daily=1800)
- Sam (id=2): target ~600 kcal for this meal (goal=maintain, daily=2400)

PORTION RULES:
1. Return one shared recipe (ingredients + steps) sized for all selected members combined.
2. Fill `portions` with one entry per member: plate amount in grams (`amount_g`) and macros for that plate.
3. Each portion's calories MUST be close to that member's meal target.
4. Sum of portion calories/protein/fat/carbs should approximately equal top-level `macros`.
5. Keep ABSOLUTE RULES for knowledge base priority, fallback, and response language.
```

Refine prompts must:

- Honor the same targets when `member_ids` provided
- Recalculate both total macros and `portions` when ingredients change

Optional post-check (P3+): if sum of portion calories drifts >15% from total, log a warning or lightly renormalize display — do not silently invent medical precision.

---

## 6. UI

### Household page (new route e.g. `/household`)

- List members with key stats + computed daily kcal
- Form: name, height, weight, age, sex, activity, goal
- Edit / delete
- Nav link next to Catalog / Favorites

### Generator

- Multi-select of household members (chips or checklist)
- Meal type selector (default dinner or unspecified)
- Pass `member_ids` + `meal_type` on generate and refine
- If no members selected, keep today’s behavior

### Recipe card

- Existing ingredients / steps / total macros
- New **Portions** section when `portions?.length`:
  - Row per person: name · `amount_g` g · calories · protein/fat/carbs
- Empty portions → hide section

### Favorites

- Persist full recipe JSON including `portions`
- Detail view reuses the same card

### Settings WIP

- Do not finish single-user settings as a parallel product surface
- Remove or redirect Settings → Household during P1

---

## 7. Acceptance examples

### A. Two members, dinner chicken

- Request: query `"Dinner with chicken"`, `meal_type: "dinner"`, two member ids
- Expect: shared chicken recipe + two `portions` with different `amount_g` and `macros.calories` near each meal budget

### B. No members

- Request: query only
- Expect: current schema; no requirement for `portions`

### C. Refine after personalization

- Request: refine `"make it less oily"` with same `member_ids`
- Expect: updated ingredients/steps; recalculated totals and portions still aligned to budgets

---

## 8. Non-goals (this spec)

- Clinical dietitian accuracy or medical claims
- Per-ingredient barcode nutrition
- Auth / multi-household sync
- Automatically planning a full day of meals (P4)

## Related docs

- [Architecture](ARCHITECTURE.md)
- [Product vision](PRODUCT_VISION.md)
- [Roadmap](ROADMAP.md)
