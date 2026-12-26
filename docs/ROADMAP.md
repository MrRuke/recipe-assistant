# Roadmap

Phased plan to a household-aware, per-person portion assistant. See [PRODUCT_VISION.md](PRODUCT_VISION.md) for the north star and [PERSONALIZATION_SPEC.md](PERSONALIZATION_SPEC.md) for P1–P3 technical detail.

## Phase overview

| Phase | Focus | Outcome |
|-------|--------|---------|
| **P0** | Polish existing app | Reliable catalog, UX copy, fewer broken edges |
| **P1** | Household members CRUD | Persist and manage people at the table |
| **P2** | Nutrition engine | Deterministic daily + meal kcal budgets |
| **P3** | Personalized generate/refine | AI returns per-person grams/kcal |
| **P3b** | Own recipes | Write a recipe by hand; adapt any saved recipe to people and calories |
| **P3c** | One flow | Ask, count, scale and share in one step; cookbook removed |
| **P3d** | Food diary | Read a meal from words or a photo; daily total and history per person |
| **P3e** | Family login and hosting | One login per person, everything shared; Docker setup with HTTPS and backups |
| **P3f** | Fit a meal to the day | Portions follow what each person has left today |
| **P3g** | Weight tracking | Weight trend checks the formula and suggests small changes |
| **P3h** | Pick a dish in the diary | Saved recipes and earlier meals added without AI |
| **P3i** | Shopping list | One shared list from recipes and by hand, ticked off in the shop |
| **P3j** | Products and snacks | Label values for foods the household buys; a snack fridge in the diary |
| **P3k** | Usual meals | Meals prepared in advance and picked in the diary |
| **P3l** | Label photo | Product and snack forms filled from a photo of the package |
| **P4** | Later enhancements | Better cookbooks, meal plans |

```mermaid
flowchart LR
  P0[P0 Polish] --> P1[P1 Household]
  P1 --> P2[P2 Nutrition]
  P2 --> P3[P3 AI Portions]
  P3 --> P3b[P3b Own recipes]
  P3b --> P3c[P3c One flow]
  P3c --> P3d[P3d Diary]
  P3d --> P3e[P3e Login]
  P3e --> P3f[P3f Fit to day]
  P3f --> P3g[P3g Weight]
  P3g --> P3h[P3h Pick a dish]
  P3h --> P3i[P3i Shopping]
  P3i --> P3j[P3j Products]
  P3j --> P3k[P3k Usual meals]
  P3k --> P3l[P3l Label photo]
  P3l --> P4[P4 Later]
```

## Open decisions

The owner needs to settle these. Ask before building the phase that depends on them.

| # | Question | Needed for | Suggestion |
|---|----------|-----------|------------|
| 1 | Should `data/book1.pdf` be erased from the public git history? The file was deleted on 2026-12-26, but old commits still contain it | Any time | Yes, unless its license allows redistribution. It means rewriting history and a force push |
| 2 | Which cookbooks should replace it? | Bringing books back | The owner is looking for them |

---

## P0 — Polish existing app (done 2026-12-26)

Tests, lint, favorites, error messages and scripts repaired; hidden recipes recovered. What remains is listed under [known defects](ARCHITECTURE.md#known-defects).

---

## P1–P3 — People, calories and portions (done 2026-12-26)

Built as described in the [portions design](superpowers/specs/2026-12-26-portions-design.md): people with daily targets, calories calculated from ingredients, and each person's share of a saved recipe. A dish cooked for several meals is shared by [counted portions](superpowers/specs/2026-12-26-count-portions-design.md). Grams on the plate come from the [cooked weight](superpowers/specs/2026-12-26-cooked-weight-design.md), estimated or weighed.

---

## P3b — Own recipes (done 2026-12-26)

Writing and editing ([design](superpowers/specs/2026-12-26-own-recipes-design.md)), and adapting a saved recipe to people and a meal ([design](superpowers/specs/2026-12-26-adapting-design.md)).

---

## P3c — One flow, without a cookbook (done 2026-12-26)

A new recipe is written for the people eating, counted, scaled and shared at once ([design](superpowers/specs/2026-12-26-ask-and-portion-design.md)).

---

## P3d — Food diary (done 2026-12-26)

What each person eats in a day, from words, a photo or a saved recipe ([design](superpowers/specs/2026-12-26-food-diary-design.md)).

---

## P3e — Family login and hosting (built 2026-12-26, not yet on the server)

One family per installation, one login per person ([design](superpowers/specs/2026-12-26-family-login-design.md), [steps](HOSTING.md)).

---

## P3f — Fit a meal to the day (done 2026-12-26)

Portions, new recipes and adapting use what each person's diary leaves of the day, within limits ([design](superpowers/specs/2026-12-26-fit-to-day-design.md)).

---

## P3g — Weight tracking (done 2026-12-26)

A weight log with a smoothed trend, and careful suggestions for the daily calories ([design](superpowers/specs/2026-12-26-weight-design.md)).

---

## P3h — Pick a dish in the diary (done 2026-12-26)

One list of saved recipes and earlier meals, added by portions without AI ([design](superpowers/specs/2026-12-26-pick-in-diary-design.md)).

---

## P3i — Shopping list (done 2026-12-26)

One list for the family, filled from recipes or by hand ([design](superpowers/specs/2026-12-26-shopping-list-design.md)). Sorting by shop department would be the most useful addition.

---

## P3j — Our products and the snack fridge (done 2026-12-26)

Label values win over the USDA database in recipes and the diary, and snacks at home can be picked for what is left of the day ([design](superpowers/specs/2026-12-26-products-and-snacks-design.md)).

---

## P3k — Usual meals (done 2026-12-26)

A recipe with its sides, or something small like coffee with milk, is prepared once and then picked in the diary with each person's own amounts ([design](superpowers/specs/2026-12-26-usual-meals-design.md)).

---

## P3l — Label from a photo (done 2026-12-26)

A photo of a package fills the product or snack form, which is then checked and saved by hand ([design](superpowers/specs/2026-12-26-label-photo-design.md)).

---

## P4 — Later

After the core personalization loop works:

| Idea | Notes |
|------|--------|
| Lighter versions | Change a dish's balance (less oil, more protein) instead of only its size |
| Multi-day meal plans | Use daily budgets across breakfast/lunch/dinner |
| Better cookbooks | Load new books and ground recipes in them. The old loader split by PDF page, not by recipe; do that better. It is in git history before this change |
| Macro targets beyond kcal | Protein-focused goals, simple macro splits |

---

## Related docs

- [Architecture](ARCHITECTURE.md)
- [Product vision](PRODUCT_VISION.md)
- [Personalization spec](PERSONALIZATION_SPEC.md)
