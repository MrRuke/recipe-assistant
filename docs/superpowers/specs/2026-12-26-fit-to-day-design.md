# Fit a meal to the day: design

The owner chose the feature and left the rules to us ("up to you") on 2026-12-26.

## Approaches

| Approach | Trade-off |
|---|---|
| **Fit to what is left, within limits (picked)** | Follows the diary, and one forgotten meal cannot double a dinner |
| Exactly what is left | Simple, but a forgotten lunch gives a huge dinner |
| Show what is left, let people choose | No surprises, but they do the maths every evening |

## Rules

- `left` = daily calories minus the day's other meals. Entries of the same meal do not count, so logging one person's dinner leaves everyone's portion as it was.
- Dinner gets all that is left. Breakfast and lunch get their usual part of what is left for the main meals still to come. A snack gets its usual 10 %, or what is left if that is less.
- A target stays between half and one and a half of the usual one.
- No other meal in the diary: the usual target. Decided per person.
- A checkbox turns it off, for example when cooking for tomorrow. It is on by default.
- Gemini still gets one total for the meal and nothing from the diary.

## API

The browser sends its local date as `day`; without it, targets are the usual ones. It is accepted by `/generate`, `/refine`, `/portions` and `/adapted`. `/api/diary/{member}/{day}/portion` takes `fit`. Each portion then has `today: {eaten_kcal, left_kcal, usual_kcal}`; `eaten_kcal` is null when nothing else was written down.
