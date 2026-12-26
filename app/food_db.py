"""Values per 100 g: the USDA list (read-only), the household's food list and products."""

import csv
import json
import math
import re
import time
from collections import Counter
from functools import lru_cache

from .config import USDA_FOODS_PATH
from .database import sqlite_conn
from .food_names import match_key, read_label
from .nutrition import food_key, with_kcal

MACROS = ("protein_g", "fat_g", "carbs_g")
VALUES = ("kcal", *MACROS)


@lru_cache
def usda_foods() -> list[dict]:
    with open(USDA_FOODS_PATH, encoding="utf-8", newline="") as f:
        return [
            {
                "id": int(row["id"]),
                "name": row["name"],
                **{value: float(row[value]) for value in VALUES},
            }
            for row in csv.DictReader(f)
        ]


def usda_food(usda_id: int) -> dict | None:
    return next((food for food in usda_foods() if food["id"] == usda_id), None)


def _words(text: str) -> set[str]:
    words = set()
    for word in re.findall(r"[a-z0-9]+", text.lower()):
        if word.endswith("oes"):
            word = word[:-2]
        elif word.endswith("s") and not word.endswith("ss"):
            word = word[:-1]
        words.add(word)
    return words


@lru_cache
def _index() -> tuple[list[set[str]], dict[str, float]]:
    names = [_words(food["name"]) for food in usda_foods()]
    counts = Counter(word for words in names for word in words)
    return names, {word: math.log(len(names) / n) for word, n in counts.items()}


def search_usda(query: str, limit: int = 30) -> list[dict]:
    """Best word matches first: rare words count more, extra words count against."""
    names, weights = _index()
    wanted = _words(query)
    scored = []
    for food, words in zip(usda_foods(), names):
        common = wanted & words
        if common:
            score = sum(weights[w] for w in common) - 0.3 * len(words - wanted)
            scored.append((score, food))
    scored.sort(key=lambda pair: -pair[0])
    return [food for _, food in scored[:limit]]


class FoodList:
    """Finds the values for a name, given as `food_key`. The household's latest word
    wins: a product or a correction. Then a label in the name, then USDA or AI."""

    def __init__(self, listed: dict[str, dict], products: list[dict]):
        self._listed = listed
        self._products = {
            match_key(word): product
            for product in products
            for word in product["words"]
        }
        self._products |= {match_key(p["name"]): p for p in products}

    def product(self, key: str) -> dict | None:
        """The product this name counts as."""
        product = self._products.get(match_key(key)) if self._products else None
        food = self._listed.get(key)
        if product and food and food["source"] == "own":
            if food["corrected_at"] > product["saved_at"]:
                return None
        return product

    def get(self, key: str) -> dict | None:
        if product := self.product(key):
            values = {name: product[name] for name in ("name", *VALUES)}
            return {**values, "source": "product", "usda_name": None}
        food = self._listed.get(key)
        if food is None:
            return None
        food = {name: food[name] for name in food if name != "corrected_at"}
        label = None if food["source"] == "own" else read_label(key)
        if label is not None:
            return {**with_kcal(food, label), "source": "label", "usda_name": None}
        return food

    def __contains__(self, key: str) -> bool:
        return self.get(key) is not None


def load_foods(with_products: bool = True) -> FoodList:
    rows = sqlite_conn.execute(
        "SELECT name_key, name, kcal, protein_g, fat_g, carbs_g, source, usda_name, "
        "corrected_at FROM foods"
    )
    columns = ("name", *VALUES, "source", "usda_name", "corrected_at")
    listed = {row[0]: dict(zip(columns, row[1:])) for row in rows}
    return FoodList(listed, load_products() if with_products else [])


def load_products() -> list[dict]:
    columns = ("id", "name", *VALUES, "macros_source", "words_json", "saved_at")
    rows = sqlite_conn.execute(
        f"SELECT {', '.join(columns)} FROM products ORDER BY name"
    ).fetchall()
    products = [dict(zip(columns, row)) for row in rows]
    return [{**p, "words": json.loads(p.pop("words_json"))} for p in products]


def find_product(name: str) -> dict | None:
    """The product with this name; its words do not count."""
    key = match_key(name)
    return next((p for p in load_products() if match_key(p["name"]) == key), None)


def save_food(
    name: str, values: dict, source: str, usda_name: str | None = None
) -> dict:
    """Stores a food. Only a household correction may replace an existing one."""
    conflict = (
        """DO UPDATE SET kcal = excluded.kcal, protein_g = excluded.protein_g,
           fat_g = excluded.fat_g, carbs_g = excluded.carbs_g,
           source = excluded.source, usda_name = excluded.usda_name,
           corrected_at = excluded.corrected_at"""
        if source == "own"
        else "DO NOTHING"
    )
    with sqlite_conn:
        sqlite_conn.execute(
            f"""INSERT INTO foods
                (name_key, name, kcal, protein_g, fat_g, carbs_g, source, usda_name, corrected_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (name_key) {conflict}""",
            (
                food_key(name),
                name.strip(),
                *(values[value] for value in VALUES),
                source,
                usda_name,
                time.time(),
            ),
        )
    return load_foods().get(food_key(name))  # type: ignore
