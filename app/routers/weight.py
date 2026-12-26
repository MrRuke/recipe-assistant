from datetime import date, timedelta

from fastapi import APIRouter, HTTPException

from ..database import sqlite_conn
from ..eaters import eaten_by_day
from ..nutrition import formula_kcal
from ..schemas import TargetInput, WeightInput
from ..weight import PERIOD_DAYS, advise, smooth
from .household import find_member

router = APIRouter(prefix="/api/weight", tags=["Weight"])

SHOWN_DAYS = 90


def load_weights(member_id: int) -> dict[date, float]:
    rows = sqlite_conn.execute(
        "SELECT day, weight_kg FROM weights WHERE member_id = ? ORDER BY day",
        (member_id,),
    ).fetchall()
    return {date.fromisoformat(day): kg for day, kg in rows}


def follow_trend(member_id: int) -> None:
    """The daily calories are calculated with the smoothed weight."""
    line = smooth(load_weights(member_id))
    if line:
        with sqlite_conn:
            sqlite_conn.execute(
                "UPDATE household_members SET weight_kg = ? "
                "WHERE id = ? AND own_daily_kcal IS NULL",
                (round(line[max(line)], 1), member_id),
            )


def find_advice(member_id: int, day: date) -> dict:
    diary = eaten_by_day(member_id, day - timedelta(days=PERIOD_DAYS), day)
    return advise(find_member(member_id), load_weights(member_id), diary, day)


def set_adjustment(member_id: int, kcal: int, day: date) -> dict:
    with sqlite_conn:
        sqlite_conn.execute(
            "UPDATE household_members SET adjustment_kcal = ?, kcal_since = ? WHERE id = ?",
            (kcal, day.isoformat(), member_id),
        )
    return find_member(member_id)


@router.get("/{member_id}")
async def get_weights(member_id: int, day: date):
    advice = find_advice(member_id, day)
    weights = load_weights(member_id)
    line = smooth(weights)
    first = day - timedelta(days=SHOWN_DAYS - 1)
    return {
        "weights": [
            {"day": d.isoformat(), "weight_kg": kg, "trend_kg": round(line[d], 1)}
            for d, kg in weights.items()
            if first <= d <= day
        ],
        "advice": advice,
    }


@router.put("/{member_id}/{day}")
async def save_weight(member_id: int, day: date, form: WeightInput):
    find_member(member_id)
    with sqlite_conn:
        sqlite_conn.execute(
            "INSERT OR REPLACE INTO weights (member_id, day, weight_kg) VALUES (?, ?, ?)",
            (member_id, day.isoformat(), form.weight_kg),
        )
    follow_trend(member_id)
    return {"status": "success"}


@router.delete("/{member_id}/target")
async def undo_target(member_id: int, day: date):
    find_member(member_id)
    return set_adjustment(member_id, 0, day)


@router.delete("/{member_id}/{day}")
async def remove_weight(member_id: int, day: date):
    with sqlite_conn:
        sqlite_conn.execute(
            "DELETE FROM weights WHERE member_id = ? AND day = ?",
            (member_id, day.isoformat()),
        )
    follow_trend(member_id)
    return {"status": "success"}


@router.post("/{member_id}/target")
async def accept_target(member_id: int, form: TargetInput):
    """Uses the suggested number, if it is still the one being suggested."""
    if find_advice(member_id, form.day)["suggested_kcal"] != form.kcal:
        raise HTTPException(status_code=409, detail="The suggestion has changed")
    formula = formula_kcal(find_member(member_id))
    return set_adjustment(member_id, form.kcal - round(formula), form.day)
