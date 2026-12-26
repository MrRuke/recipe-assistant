"""Weight trend and what it says about the daily calories. No AI, no database."""

from datetime import date, timedelta

from .nutrition import GOAL_OFFSETS, LOWEST_KCAL

KCAL_PER_KG = 7700
PERIOD_DAYS = 28
NEEDED_DAYS = 21
NEEDED_WEIGH_INS = 6
LATEST_WITHIN_DAYS = 7
ON_TRACK_KCAL = 100
LARGEST_STEP = 150
LOW_BMI = 18.5
LOGGED_ENOUGH = 0.7


def smooth(weights: dict[date, float]) -> dict[date, float]:
    """Follows the weigh-ins with the inertia of about a week."""
    line: dict[date, float] = {}
    previous = None
    for day in sorted(weights):
        if previous is None:
            line[day] = weights[day]
        else:
            passed = (day - previous).days
            pull = 1 - (1 - 1 / 7) ** passed
            line[day] = line[previous] + pull * (weights[day] - line[previous])
        previous = day
    return line


def _rate_per_week(weights: dict[date, float]) -> float:
    """Slope of the straight line that fits the weigh-ins best."""
    start = min(weights)
    points = [((day - start).days, kg) for day, kg in weights.items()]
    mean_day = sum(x for x, _ in points) / len(points)
    mean_kg = sum(y for _, y in points) / len(points)
    spread = sum((x - mean_day) ** 2 for x, _ in points)
    return 7 * sum((x - mean_day) * (y - mean_kg) for x, y in points) / spread


def advise(
    member: dict, weights: dict[date, float], diary: dict[date, int], today: date
) -> dict:
    """Compares the trend with the goal. `diary` holds the calories of logged days."""
    has_goal = member["own_daily_kcal"] is None
    first = today - timedelta(days=PERIOD_DAYS - 1)
    if member["kcal_since"]:
        first = max(first, date.fromisoformat(member["kcal_since"]))
    recent = {day: kg for day, kg in weights.items() if first <= day <= today}

    goal_rate = GOAL_OFFSETS[member["goal"]] * 7 / KCAL_PER_KG if has_goal else None
    advice = {
        "status": "collecting",
        "daily_kcal": member["daily_kcal"],
        "suggested_kcal": None,
        "rate_kg_week": None,
        "goal_kg_week": goal_rate,
        "weigh_ins_left": max(0, NEEDED_WEIGH_INS - len(recent)),
        "days_left": 0,
        "diary_days": 0,
        "period_days": 0,
        "too_fast": False,
        "see_doctor": False,
    }

    covered = (max(recent) - min(recent)).days + 1 if recent else 0
    advice["days_left"] = max(0, NEEDED_DAYS - covered)
    if recent and (today - max(recent)).days >= LATEST_WITHIN_DAYS:
        advice["weigh_ins_left"] = max(1, advice["weigh_ins_left"])
    if advice["weigh_ins_left"] or advice["days_left"]:
        return advice

    rate = _rate_per_week(recent)
    kg = smooth(weights)[max(recent)]
    advice["rate_kg_week"] = round(rate, 2)
    advice["too_fast"] = rate < -0.01 * kg
    advice["see_doctor"] = has_goal and member["goal"] != "lose" and rate < -0.005 * kg
    if not has_goal:
        return {**advice, "status": "no_goal"}

    # Today is not over yet, so it says nothing about following the target.
    start = min(recent)
    logged = [kcal for day, kcal in diary.items() if start <= day < today]
    advice["diary_days"] = len(logged)
    advice["period_days"] = (today - start).days

    status, kcal = _choose(member, rate, goal_rate, kg, logged, advice)
    return {**advice, "status": status, "suggested_kcal": kcal}


def _choose(
    member: dict,
    rate: float,
    goal_rate: float,
    kg: float,
    logged: list[int],
    advice: dict,
) -> tuple[str, int | None]:
    daily = member["daily_kcal"]
    needed = (goal_rate - rate) * KCAL_PER_KG / 7
    step = round(max(-LARGEST_STEP, min(LARGEST_STEP, needed)) / 50) * 50
    reliable = len(logged) >= LOGGED_ENOUGH * advice["period_days"]

    if advice["too_fast"]:
        return "suggestion", daily + max(step, ON_TRACK_KCAL)
    low = kg / (member["height_cm"] / 100) ** 2 < LOW_BMI
    if low and (needed <= -ON_TRACK_KCAL or member["goal"] == "lose"):
        return "low_weight", None
    if abs(needed) < ON_TRACK_KCAL:
        return "on_track", None
    if needed > 0:
        below = sum(kcal < daily * 0.95 for kcal in logged)
        if reliable and below > len(logged) / 2:
            return "below_target", None
        return "suggestion", daily + step
    above = sum(kcal > daily * 1.05 for kcal in logged)
    if reliable and above > len(logged) / 2:
        return "above_target", None
    lower = max(daily + step, LOWEST_KCAL)
    return ("suggestion", lower) if lower < daily else ("at_minimum", None)
