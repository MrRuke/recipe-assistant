from fastapi import APIRouter, HTTPException

from ..database import sqlite_conn
from ..nutrition import daily_kcal
from ..schemas import MemberInput

router = APIRouter(prefix="/api/household", tags=["Household"])

COLUMNS = tuple(MemberInput.model_fields)


def load_members() -> list[dict]:
    rows = sqlite_conn.execute(
        f"SELECT id, {', '.join(COLUMNS)} FROM household_members ORDER BY id"
    )
    members = [dict(zip(("id", *COLUMNS), row)) for row in rows]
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
    find_member(member_id)
    with sqlite_conn:
        sqlite_conn.execute(
            f"UPDATE household_members SET {', '.join(f'{c} = ?' for c in COLUMNS)} WHERE id = ?",
            (*member.model_dump().values(), member_id),
        )
    return find_member(member_id)


@router.delete("/members/{member_id}")
async def delete_member(member_id: int):
    with sqlite_conn:
        sqlite_conn.execute("DELETE FROM household_members WHERE id = ?", (member_id,))
        sqlite_conn.execute(
            "DELETE FROM diary_entries WHERE member_id = ?", (member_id,)
        )
    return {"status": "success"}
