"""The household's own products: adding, changing and what that does to the diary."""

import json
import re
import time

from .database import sqlite_conn
from .food_ai import estimate_macros
from .food_db import MACROS, VALUES, find_product, load_foods, load_products
from .food_names import HIGHEST_KCAL, match_key
from .nutrition import food_key, with_kcal


def complete_values(name: str, kcal: float, macros: dict) -> dict:
    """Values per 100 g; missing macros come from a similar food."""
    known = {macro: value for macro, value in macros.items() if value is not None}
    if len(known) == len(MACROS):
        return {"kcal": kcal, **known, "macros_source": "own"}
    estimate = estimate_macros(name, kcal)
    if estimate is None:
        blank = dict.fromkeys(MACROS, 0)
        return {"kcal": kcal, **blank, **known, "macros_source": None}
    capped = {macro: min(value, 100) for macro, value in estimate.items()}
    return {"kcal": kcal, **capped, **known, "macros_source": "ai"}


def store_product(
    name: str, values: dict, words: list[str], product_id: int | None = None
) -> dict:
    """Adds or replaces a product. Its name and words are taken from other products."""
    unique = {match_key(word): word for word in reversed(words)}
    unique.pop(match_key(name), None)
    kept = list(reversed(unique.values()))
    taken = {match_key(name), *unique}
    columns = ("name", *VALUES, "macros_source", "words_json", "saved_at")
    row = (
        name,
        *(values[column] for column in (*VALUES, "macros_source")),
        json.dumps(kept, ensure_ascii=False),
        time.time(),
    )
    before, products = load_foods(), load_products()
    with sqlite_conn:
        for other in products:
            left = [word for word in other["words"] if match_key(word) not in taken]
            if other["id"] != product_id and left != other["words"]:
                sqlite_conn.execute(
                    "UPDATE products SET words_json = ? WHERE id = ?",
                    (json.dumps(left, ensure_ascii=False), other["id"]),
                )
        if product_id is None:
            marks = ", ".join("?" * len(columns))
            product_id = sqlite_conn.execute(
                f"INSERT INTO products ({', '.join(columns)}) VALUES ({marks})", row
            ).lastrowid
        else:
            changes = ", ".join(f"{column} = ?" for column in columns)
            sqlite_conn.execute(
                f"UPDATE products SET {changes} WHERE id = ?", (*row, product_id)
            )
        _keep_meals(before)
    return next(p for p in load_products() if p["id"] == product_id)


def remove_product(product_id: int) -> None:
    before = load_foods()
    with sqlite_conn:
        sqlite_conn.execute("DELETE FROM products WHERE id = ?", (product_id,))
        _keep_meals(before)


def _keep_meals(before) -> None:
    """Meals that counted with a product keep its values when it no longer fits them."""
    after = load_foods()
    for table in ("diary_entries", "usual_meals"):
        for meal_id, text in sqlite_conn.execute(
            f"SELECT id, meal_json FROM {table}"
        ).fetchall():
            eaten, changed = json.loads(text), False
            for row in eaten["ingredients"]:
                key = food_key(row["name"])
                old, new = before.product(key), after.product(key)
                if row.get("values") or not old or (new and new["id"] == old["id"]):
                    continue
                row["values"] = {value: old[value] for value in VALUES}
                changed = True
            if changed:
                sqlite_conn.execute(
                    f"UPDATE {table} SET meal_json = ? WHERE id = ?",
                    (json.dumps(eaten, ensure_ascii=False), meal_id),
                )


def use_written_calories(eaten: dict, text: str) -> None:
    """Calories somebody wrote beat every list: for good when they come from a label
    ("132 kcal per 50 g"), for this meal when they are for all that was eaten."""
    numbers = {
        float(number.replace(",", "."))
        for number in re.findall(r"\d+(?:[.,]\d+)?", text)
    }
    for row in eaten["ingredients"]:
        kcal, per_g = row.pop("written_kcal", None), row.pop("written_per_g", None)
        # Gemini may name calories by itself; only what was written counts.
        if kcal is None or kcal not in numbers:
            continue
        if per_g:
            density = round(kcal / per_g * 100, 1)
            if density > HIGHEST_KCAL or _remember_label(row["name"], density, text):
                continue
            kcal = density * row["grams"] / 100
        if food := load_foods().get(food_key(row["name"])):
            _use_total(row, food, kcal)


def _remember_label(name: str, kcal: float, text: str) -> bool:
    """Keeps the label as a product. False when Gemini took the food for another
    product of ours, which must not change because of it."""
    known = find_product(name)
    if known is None:
        store_product(name, complete_values(name, kcal, dict.fromkeys(MACROS)), [])
        return True
    if known["kcal"] == kcal:
        return True
    if not match_key(known["name"]) <= match_key(text):
        return False
    own = known["macros_source"] == "own"
    macros = {macro: known[macro] if own else None for macro in MACROS}
    values = complete_values(known["name"], kcal, macros)
    store_product(known["name"], values, known["words"], known["id"])
    return True


def _use_total(row: dict, food: dict, kcal: float) -> None:
    if kcal / row["grams"] * 100 > HIGHEST_KCAL:
        if row["grams_source"] != "ai" or not food["kcal"]:
            return
        # The guessed weight cannot hold that many calories.
        row["grams"] = max(1, round(kcal / food["kcal"] * 100))
        if kcal / row["grams"] * 100 > HIGHEST_KCAL:
            return
    density = round(kcal / row["grams"] * 100, 2)
    counted = with_kcal(food, density)
    macros = {macro: min(counted[macro], 100) for macro in MACROS}
    row["values"] = {"kcal": density, **macros}
