# Roadmap

Phased plan from the current RAG recipe app to a household-aware, per-person portion assistant. See [PRODUCT_VISION.md](PRODUCT_VISION.md) for the north star and [PERSONALIZATION_SPEC.md](PERSONALIZATION_SPEC.md) for P1–P3 technical detail.

## Phase overview

| Phase | Focus | Outcome |
|-------|--------|---------|
| **P0** | Polish existing app | Reliable catalog, UX copy, fewer broken edges |
| **P1** | Household members CRUD | Persist and manage people at the table |
| **P2** | Nutrition engine | Deterministic daily + meal kcal budgets |
| **P3** | Personalized generate/refine | AI returns per-person grams/kcal |
| **P3b** | Own recipes | Write a recipe by hand; adapt any saved recipe to people and calories |
| **P4** | Later enhancements | Meal plans, shopping list, stronger RAG, optional auth |

```mermaid
flowchart LR
  P0[P0 Polish] --> P1[P1 Household]
  P1 --> P2[P2 Nutrition]
  P2 --> P3[P3 AI Portions]
  P3 --> P3b[P3b Own recipes]
  P3b --> P4[P4 Later]
```

## Open decisions

The owner needs to settle these. Ask before building the phase that depends on them.

| # | Question | Needed for | Suggestion |
|---|----------|-----------|------------|
| 1 | Should `data/book1.pdf` stay in the public GitHub repo? | Any time | Remove it unless its license allows redistribution; it also stays in git history until that is rewritten |

---

## P0 — Polish existing app (done 2026-12-26)

Tests, lint, catalog, favorites, error messages and scripts repaired; hidden recipes recovered. What remains is listed under [known defects](ARCHITECTURE.md#known-defects).

---

## P1–P3 — People, calories and portions (done 2026-12-26)

Built as described in the [portions design](superpowers/specs/2026-12-26-portions-design.md): people with daily targets, calories calculated from ingredients, and each person's share of a saved recipe.

---

## P3b — Own recipes

**Writing and editing: done 2026-12-26** ([design](superpowers/specs/2026-12-26-own-recipes-design.md)).

**Still to do: adapting.** The parts it needs (targets, calories) are built. Write a short spec first.

- "Adapt" action on any saved recipe: pick members and meal type, get new amounts, keep the original

**Done when**

- A hand-written recipe can be adapted for two people without changing the original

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

## Related docs

- [Architecture](ARCHITECTURE.md)
- [Product vision](PRODUCT_VISION.md)
- [Personalization spec](PERSONALIZATION_SPEC.md)
