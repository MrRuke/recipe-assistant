# Count portions: design

Approved by the owner on 2026-12-26.

## Why

A dish cooked for 10 portions was divided by the calorie targets of the two people eating. The number of portions was shown and never used, so the app gave them far too much, or the whole dish. In real life one person eats 2 portions and the other 1, and the rest is for later.

## What it does

- A saved recipe that says how many portions it makes can be shared in two ways: **count portions** or **fit to our calories** (as before).
- When counting, each person's number is set with − and + in steps of a half. Calories are `dish x number / portions made`. The calorie target is shown as a guide and changes nothing.
- "I ate this" adds exactly those portions to the diary.
- The numbers are stored with the recipe (`eaten_portions`: person id to number) as soon as they are changed, and filled in next time. Everyone starts at 1.
- Together people cannot eat more than the dish makes.
- Counting is the default when numbers were stored before, or when the dish makes more portions than there are people in the household. Otherwise fitting stays the default, which keeps dinners written for the household as they were.
- The recipe form asks "Makes (portions)" instead of "Feeds (people)". The field is still `servings`.
- Adapting is offered only when fitting. An adapted recipe starts without stored numbers.

## Approaches considered

| Approach | Why not |
|---|---|
| **People set the number (chosen)** | |
| Start from the number that fits the calories | Has to be corrected at almost every meal |
| Only show calories per portion | "I ate this" would still add the wrong amount |

## Left out

How many portions are still in the fridge.
