# Food diary: design

Approved by the owner on 2026-12-26, for photo and text together. The owner will add login and host the app on a server later, so phone access is not part of this.

## Why

The app knows how much of a cooked dish each person should eat, but not what they really ate. The diary adds everything up for the day.

## Approaches

| Approach | Trade-off |
|---|---|
| **AI lists foods and grams, the person checks them, code counts from the food list (picked)** | One extra look before adding; same foods, same calories, and corrections are remembered |
| AI returns the calories directly | Quicker, but different every time and impossible to correct |
| Choose every food from a database | Most exact, and too much work to do daily |

## Rules

- A meal is read from text, a photo, or both. Words win over the photo. Reading again adds to the same draft, for example "and 10 g of butter".
- Nothing enters the diary until the person confirms the list. Grams can be changed, foods replaced or removed.
- AI names foods as they are on the plate ("boiled buckwheat"), because the food list keeps one value per name and recipes use raw weights.
- An entry stores names and grams, not calories. Correcting a food therefore also corrects past days, as it does for recipes.
- "I ate this" on a saved recipe adds that person's share without AI. It is a copy: later changes to the recipe do not touch it.
- Each entry belongs to one person and one local calendar day. The target is the person's current daily number.
- Removing a person deletes their diary; the question says so.

## Privacy

Gemini gets the text or the photo and the interface language, never the person, their target or their diary. The browser shrinks the photo to 1280 px and redraws it, which drops location data. The server does not store it.

## Before hosting

There is no login: anyone who can open the app can read and change every diary. Add login first, and HTTPS.

## Data and API

`diary_entries (id, member_id, day, meal, meal_json, created_at)`

| Method | Path | Role |
|---|---|---|
| `POST` | `/api/diary/read` | `{text, photo, language}` to `{title, items}`; saves nothing |
| `GET` | `/api/diary/{member_id}/{day}` | Entries, totals, target, and the seven days up to that day |
| `POST` | `/api/diary/{member_id}/{day}` | Add a checked meal |
| `POST` | `/api/diary/{member_id}/{day}/portion` | Add a share of a saved recipe |
| `PUT` `DELETE` | `/api/diary/entries/{id}` | Change or remove a meal |
