# Label from a photo: design

Approved by the owner on 2026-12-26 ("Yes, build it").

## Why

Products and snacks have to be typed from the package, which is slow enough to be skipped.

## What it does

- The product and the snack form have "Photograph the label". The photo is read once by Gemini and fills the form. Nothing is stored until Save, and the photo is not kept.
- A second photo can be added, for a name on the front and a table on the back. Both are then read together.
- What cannot be read stays empty. Fields somebody typed are never replaced.
- Words for recipes ("сыр, тёртый сыр") are suggested in the language of the app, only while that field is empty. Words of another product are left out, because saving would take them away from it.
- For a snack, the values are turned into one piece. The weight of a piece comes from the package or is typed in.

## Decisions

- **Approaches:** reading the label (chosen, the package is always right); scanning the barcode with Open Food Facts (faster, but volunteers enter the values and products are missing).
- Checks are made in code: impossible values are dropped, kJ is converted when kcal is missing, and the form warns when the calories do not fit protein, fat, carbs and fibre.
- Values per 100 ml count as per 100 g. The form says so, because it is wrong for oil.
- Label photos are kept larger (2000 px) than meal photos, because the print is small.
- A snack can now store its own protein, fat and carbs. Changing only the number of pieces keeps them.
