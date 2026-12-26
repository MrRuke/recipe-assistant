import json

from fastapi import APIRouter

from ..database import sqlite_conn
from ..nutrition import food_key
from ..schemas import ShoppingInput, TickInput
from ..shopping import add_up

router = APIRouter(prefix="/api/shopping", tags=["Shopping"])


@router.get("")
async def get_list():
    rows = sqlite_conn.execute(
        "SELECT id, name, amounts_json, ticked FROM shopping_items ORDER BY ticked, id"
    ).fetchall()
    return {
        "items": [
            {
                "id": row[0],
                "name": row[1],
                "amount": add_up(json.loads(row[2])),
                "ticked": bool(row[3]),
            }
            for row in rows
        ]
    }


@router.post("/items")
async def add_items(form: ShoppingInput):
    with sqlite_conn:
        for item in form.items:
            _add(item.name, item.amount)
    return await get_list()


def _add(name: str, amount: str) -> None:
    # A ticked item is already bought, so it takes no more.
    row = sqlite_conn.execute(
        "SELECT id, amounts_json FROM shopping_items WHERE name_key = ? AND ticked = 0",
        (food_key(name),),
    ).fetchone()
    if row:
        amounts = json.dumps([*json.loads(row[1]), amount], ensure_ascii=False)
        sqlite_conn.execute(
            "UPDATE shopping_items SET amounts_json = ? WHERE id = ?",
            (amounts, row[0]),
        )
    else:
        sqlite_conn.execute(
            "INSERT INTO shopping_items (name_key, name, amounts_json) VALUES (?, ?, ?)",
            (food_key(name), name, json.dumps([amount], ensure_ascii=False)),
        )


# The other person may have removed the item meanwhile; the answer shows that.
@router.put("/items/{item_id}")
async def tick_item(item_id: int, form: TickInput):
    with sqlite_conn:
        sqlite_conn.execute(
            "UPDATE shopping_items SET ticked = ? WHERE id = ?", (form.ticked, item_id)
        )
    return await get_list()


@router.delete("/items/{item_id}")
async def remove_item(item_id: int):
    with sqlite_conn:
        sqlite_conn.execute("DELETE FROM shopping_items WHERE id = ?", (item_id,))
    return await get_list()


@router.delete("/ticked")
async def remove_ticked():
    with sqlite_conn:
        sqlite_conn.execute("DELETE FROM shopping_items WHERE ticked = 1")
    return await get_list()
