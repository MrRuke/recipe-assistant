"""The snack fridge: what is at home, and eating a piece of it."""

import json

from fastapi import APIRouter, HTTPException

from ..database import sqlite_conn
from ..food_ai import estimate_macros
from ..food_db import MACROS
from ..nutrition import food_key
from ..schemas import EatSnackInput, SnackInput
from .diary import add_entry
from .household import find_member

router = APIRouter(prefix="/api/snacks", tags=["Snacks"])

COLUMNS = ("id", "name", "kcal", *MACROS, "count")


def load_snacks() -> list[dict]:
    rows = sqlite_conn.execute(
        f"SELECT {', '.join(COLUMNS)} FROM snacks ORDER BY name_key"
    ).fetchall()
    return [dict(zip(COLUMNS, row)) for row in rows]


def find_snack(snack_id: int) -> dict:
    snack = next((s for s in load_snacks() if s["id"] == snack_id), None)
    if snack is None:
        raise HTTPException(status_code=404, detail="Snack not found")
    return snack


def complete_macros(form: SnackInput, snack: dict | None) -> dict:
    """The macros of the form. Missing ones stay as they were while the calories
    are the same, and are estimated otherwise."""
    macros = {name: getattr(form, name) for name in MACROS}
    if None not in macros.values():
        return macros
    if snack and snack["kcal"] == form.kcal and snack["protein_g"] is not None:
        known = {name: snack[name] for name in MACROS}
    else:
        known = estimate_macros(form.name, form.kcal) or dict.fromkeys(MACROS)
    return {n: known[n] if value is None else value for n, value in macros.items()}


def store(form: SnackInput, snack: dict | None) -> dict:
    macros = complete_macros(form, snack)
    values = (food_key(form.name), form.name, form.kcal, *macros.values(), form.count)
    with sqlite_conn:
        if snack is None:
            snack_id = sqlite_conn.execute(
                "INSERT INTO snacks (name_key, name, kcal, protein_g, fat_g, carbs_g, count)"
                " VALUES (?, ?, ?, ?, ?, ?, ?)",
                values,
            ).lastrowid
        else:
            snack_id = snack["id"]
            sqlite_conn.execute(
                "UPDATE snacks SET name_key = ?, name = ?, kcal = ?, protein_g = ?, "
                "fat_g = ?, carbs_g = ?, count = ? WHERE id = ?",
                (*values, snack_id),
            )
    return find_snack(snack_id)  # type: ignore


def with_name(name: str) -> dict | None:
    key = food_key(name)
    return next((s for s in load_snacks() if food_key(s["name"]) == key), None)


@router.get("")
async def get_snacks():
    """Every snack ever added; those at zero can be bought again."""
    return {"snacks": load_snacks()}


# Plain functions: a new name may need Gemini to estimate protein, fat and carbs.
@router.post("")
def add_snack(form: SnackInput):
    known = with_name(form.name)
    if known:
        form = form.model_copy(update={"count": known["count"] + form.count})
    return store(form, known)


@router.put("/{snack_id}")
def change_snack(snack_id: int, form: SnackInput):
    snack = find_snack(snack_id)
    same = with_name(form.name)
    if same and same["id"] != snack_id:
        raise HTTPException(status_code=409, detail="This snack is already there")
    return store(form, snack)


@router.delete("/{snack_id}")
async def delete_snack(snack_id: int):
    find_snack(snack_id)
    with sqlite_conn:
        sqlite_conn.execute("DELETE FROM snacks WHERE id = ?", (snack_id,))
    return {"status": "success"}


@router.post("/{snack_id}/eat")
async def eat_snack(snack_id: int, form: EatSnackInput):
    """Moves one piece from the fridge to a person's diary."""
    snack = find_snack(snack_id)
    find_member(form.member_id)
    # One piece is counted as 100 g, so the values per piece can be used as they are.
    values = {name: snack[name] or 0 for name in ("kcal", *MACROS)}
    piece = {
        "name": snack["name"],
        "amount": "",
        "grams": 100,
        "grams_source": "own",
        "values": values,
    }
    eaten = {"title": snack["name"], "ingredients": [piece], "snack_id": snack_id}
    with sqlite_conn:
        taken = sqlite_conn.execute(
            "UPDATE snacks SET count = count - 1 WHERE id = ? AND count > 0",
            (snack_id,),
        )
        if not taken.rowcount:
            raise HTTPException(status_code=409, detail="This snack is gone")
        return add_entry(
            form.member_id, form.day, "snack", json.dumps(eaten, ensure_ascii=False)
        )
