# Shopping list: design

Approved by the owner on 2026-12-26.

## Why

The app knows the ingredients of the recipes and is on both phones, so the list for the shop can come from it.

## What it does

- A saved recipe has "Add to the shopping list". It shows the ingredients; what is at home can be unticked. "To taste" and water start unticked.
- The Shopping page shows one list for the family. Ticked items are crossed out and move to the bottom. Items can be added by hand, removed one by one, or all ticked ones at once.
- While the page is open it asks for changes every five seconds.

## Rules

- Items with the same name become one line, ignoring capitals and spaces only. "Chicken fillet" and "chicken breast" stay apart: a guess could be wrong.
- Amounts are kept as they were written and added up when shown: grams with kilograms, millilitres with litres, and equal units such as "tbsp". Anything else is shown side by side, "2 cloves + 10 g". Russian words such as "зубчика" are not added up, because the word would have to change its form.
- A ticked item is already bought. Adding the same ingredient again starts a new line.
- The list is a copy: later changes to a recipe do not touch it. Amounts are for the whole recipe; adapt it first to cook less or more.
- No AI is used.

## Weak signal

A tick shows at once and is sent until it arrives, while the app stays open. Adding and removing need a connection and say so when it fails. There is no offline mode.

Changing an item that the other person has just removed is not an error: every change answers with the current list.

## Data and API

`shopping_items (id, name_key, name, amounts_json, ticked, created_at)`

| Method | Path | Role |
|---|---|---|
| `GET` | `/api/shopping` | The list, open items first |
| `POST` | `/api/shopping/items` | Add `{items: [{name, amount}]}` |
| `PUT` `DELETE` | `/api/shopping/items/{id}` | Tick (`{ticked}`) or remove one |
| `DELETE` | `/api/shopping/ticked` | Remove everything that is ticked |

## Left out

Prices, shop departments, and remembering what is at home.
