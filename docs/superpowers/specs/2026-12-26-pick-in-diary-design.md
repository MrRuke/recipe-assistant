# Pick a dish in the diary: design

Approved by the owner on 2026-12-26 ("Add usual meals too").

## Why

To log a saved recipe, one had to find it in My recipes and scroll to "I ate this". Repeating a usual breakfast meant finding the day it was eaten. Both should take a few taps in the diary.

## What it does

- "Choose a dish" in the diary opens one list with a search field: saved recipes, and below them meals this person had before.
- Recipes this person ate last come first, then the newest. A recipe is added by number of portions, starting from the number remembered for this person, or 1. The number is remembered again when it is added.
- A recipe without calories offers to calculate them first (a paid Gemini call, only on request). A recipe without a number of portions asks for it once and keeps it.
- Earlier meals are grouped by name, most often eaten first, then most recent. The latest version is added as it was, and can be edited afterwards. Portions of recipes are not repeated in this list. It looks back half a year.
- Everything is added to the person and day shown. No AI is used for adding.

## Decisions

- Diary entries made from a recipe store its `recipe_id`, to know what was eaten last. It is a hint: the recipe can be deleted later, and editing the entry drops it. "Eat again" keeps it.
- One portion is an equal part of the dish. A dinner written for two people with different targets is therefore split in halves here, and by targets on the recipe page.
- A remembered number no longer makes counting the default on the page of an adapted recipe.

## Left out

Counting what is left in the fridge.
