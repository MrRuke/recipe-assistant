# Weight tracking: design

Approved by the owner on 2026-12-26. Checks the formula behind the daily calories against what the scales say.

## Approaches

| Approach | Trade-off |
|---|---|
| **Compare the weight trend with the goal, small steps (picked)** | Robust; needs three weeks of data |
| Only a log and a trend | Quicker, but people decide about calories alone |
| Estimate real expenditure from diary and weight | More exact on paper; a few forgotten meals make it wrong |

## Rules

- One weight per person and day. The line on the chart is smoothed over about a week. Saving a weight writes the smoothed value to the person, so the formula follows it.
- The rate is a straight line through the weigh-ins of the last 28 days, but not from before the last change of target, goal or activity. It needs six weigh-ins over 21 days, the last one within a week.
- Expected rate: the goal's calorie offset at 7700 kcal per kg. Within 100 kcal a day of it is on track.
- A step is at most 150 kcal, in steps of 50, and only applied when the person accepts it.
- No lower target when most logged days were above the current one, and no higher target when most were below: following the target comes first. Only used when at least 70 % of the days are logged; otherwise the screen says how many are.
- Never below 1200 kcal. Never lower when the BMI is under 18.5.
- Losing more than 1 % of the weight a week suggests eating more, whatever the diary says. Losing more than 0.5 % a week without wanting to adds the advice to see a doctor.
- People who typed their own daily number have no goal, so they get the log and trend only.
- The accepted step is stored as `adjustment_kcal` and can be undone on the People page.
- Nothing of this goes to Gemini.

## API

| Call | What |
|---|---|
| `GET /api/weight/{member}?day=` | Weigh-ins of the last 90 days with the smoothed line, and the advice for that day |
| `PUT`, `DELETE /api/weight/{member}/{day}` | Save or remove a weight |
| `POST /api/weight/{member}/target` | Accept `{kcal, day}`; 409 when the advice has changed |
| `DELETE /api/weight/{member}/target?day=` | Back to the formula |
