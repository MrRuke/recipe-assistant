# Our products and the snack fridge: design

Approved by the owner on 2026-12-26.

## Why

The household buys the same packaged foods again and again and knows their calories from the label. The app ignored a label written into a name, such as "cheese (132 kcal / 50 g)", and used a similar USDA food, 7-16% too high. And when a few calories are left in the evening, they want to pick a snack they have at home.

## Our products

- A product has a name, calories for any weight (stored per 100 g), optional protein, fat and carbs, and **words**.
- An ingredient or a diary food counts as the product when it has the product's name or one of its words, and nothing more: "grated cheese" is "cheese", but "parmesan cheese" and "cheese 50%" are other foods. Case, ё, word order, simple endings, text in brackets and words for cutting do not matter.
- A word belongs to one product. Giving it to another takes it from the first.
- Order of values: the latest of the household's own corrections and products; then a label in the name; then USDA or AI. Correcting a food that is a product changes the product.
- Missing protein, fat and carbs come from the matching USDA or AI food, scaled to the product's calories, and are marked as estimates.
- Gemini gets the product names, and nothing else about them, when it writes a recipe or reads a meal, so that it can use them.
- When a product goes away, diary meals that counted with it keep its values.

## Calories written in the diary

- "132 kcal per 50 g": the food is remembered as a product with these calories.
- "a pizza, 800 kcal": the calories hold for this meal only.
- A number is believed only when it really stands in the text.

## Snack fridge

- One fridge for the family, on the diary page. A snack has a name, calories per piece and a number of pieces.
- Eat: adds one piece to the diary of the person and day shown, as a snack, and takes it from the fridge. Removing that meal puts it back.
- Snacks that fit into what is left of the day come first; the others are marked but can be eaten.
- At zero a snack leaves the list, but can be added again with one tap.

## How a meal keeps its own calories

A diary row may carry `values` per 100 g; they win over every list. A snack is stored as one piece counted as 100 g, so its `values` are those of the piece. Such a meal has `snack_id` and cannot be edited or repeated, only removed.

## Options not chosen

- Suggesting a product and waiting for a tap: safer with several cheeses, but more taps every time.
- Counting only exact names: recipes seldom use them.
