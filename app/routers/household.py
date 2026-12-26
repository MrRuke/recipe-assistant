from datetime import date

from fastapi import APIRouter, HTTPException

from ..database import sqlite_conn
from ..nutrition import daily_kcal
from ..schemas import MemberInput

router = APIRouter(prefix="/api/household", tags=["Household"])

COLUMNS = tuple(MemberInput.model_fields)
# Set by the weight tracking, not by the form.
TRACKED = ("adjustment_kcal", "kcal_since")
# Changing one of these changes what the weight trend should be.
TREND_FIELDS = ("goal", "activity", "own_daily_kcal")


def load_members() -> list[dict]:
    fields = ("id", *COLUMNS, *TRACKED)
    rows = sqlite_conn.execute(
        f"SELECT {', '.join(fields)} FROM household_members ORDER BY id"
    )
    members = [dict(zip(fields, row)) for row in rows]
    return [{**member, "daily_kcal": daily_kcal(member)} for member in members]


def find_member(member_id: int) -> dict:
    for member in load_members():
        if member["id"] == member_id:
            return member
    raise HTTPException(status_code=404, detail="Person not found")


@router.get("/members")
async def get_members():
    return {"members": load_members()}


@router.post("/members")
async def add_member(member: MemberInput):
    with sqlite_conn:
        cursor = sqlite_conn.execute(
            f"INSERT INTO household_members ({', '.join(COLUMNS)}) "
            f"VALUES ({', '.join('?' * len(COLUMNS))})",
            tuple(member.model_dump().values()),
        )
    return find_member(cursor.lastrowid)  # type: ignore


@router.put("/members/{member_id}")
async def update_member(member_id: int, member: MemberInput):
    old, new = find_member(member_id), member.model_dump()
    since = old["kcal_since"]
    if any(old[field] != new[field] for field in TREND_FIELDS):
        since = date.today().isoformat()
    with sqlite_conn:
        sqlite_conn.execute(
            f"UPDATE household_members SET {', '.join(f'{c} = ?' for c in COLUMNS)}, "
            "kcal_since = ? WHERE id = ?",
            (*new.values(), since, member_id),
        )
    return find_member(member_id)


@router.delete("/members/{member_id}")
async def delete_member(member_id: int):
    with sqlite_conn:
        sqlite_conn.execute("DELETE FROM household_members WHERE id = ?", (member_id,))
        sqlite_conn.execute(
            "DELETE FROM diary_entries WHERE member_id = ?", (member_id,)
        )
        sqlite_conn.execute("DELETE FROM weights WHERE member_id = ?", (member_id,))
    return {"status": "success"}
