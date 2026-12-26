# Usual meals: design

Approved by the owner on 2026-12-26 ("Yes, build it").

## Why

Some food is always the same: meatballs with rice and cucumber, coffee with milk. A recipe has no sides, and an earlier meal is offered only after it was logged once, and only to the person who ate it. The owner wants to prepare a list in advance and then only pick from it.

## What it does

- The page "Usual meals", opened from My recipes, lists and edits them. A usual meal is portions of one saved recipe, foods with grams, or both. Foods are written in words, read by Gemini and checked, as in the diary.
- "Choose a dish" in the diary shows usual meals first. The amounts can be changed before adding. Adding uses no AI.
- "Save as usual" on a diary entry keeps that meal. Portions of recipes and snacks do not have it: they can be picked already.
- The list is shared by the family. The amounts each person ate last are remembered for that person.

## Decisions

- **Approaches:** a page for preparing plus the diary for picking (chosen); only inside the diary (the owner did not see that meals could be prepared there); sides stored on the recipe (does not help with coffee, and allows one set of sides).
- The recipe is stored by id and counted on every read, so a corrected recipe changes the usual meal. The diary gets a copy of the grams, so past days stay.
- A recipe needs calories and a number of portions first; the form offers both.
- When its recipe is deleted, the usual meal stays, says so, and cannot be added until it is changed.
- Changing an amount on the page forgets what people remembered for that food; the other amounts stay.
- A food set to 0 g is left out for this time and not remembered.
- Names are unique. An earlier meal with the name of a usual one is not listed again under "Eaten before".

## Left out

Several recipes in one usual meal, and a fixed meal of the day: the diary proposes one by the clock.
