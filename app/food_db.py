"""Values per 100 g: the USDA list (read-only) and the household's own food list."""

import csv
import math
import re
from collections import Counter
from functools import lru_cache

from .config import USDA_FOODS_PATH
from .database import sqlite_conn
from .nutrition import food_key

VALUES = ("kcal", "protein_g", "fat_g", "carbs_g")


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


def load_foods() -> dict[str, dict]:
    rows = sqlite_conn.execute(
        "SELECT name_key, name, kcal, protein_g, fat_g, carbs_g, source, usda_name FROM foods"
    )
    columns = ("name", *VALUES, "source", "usda_name")
    return {row[0]: dict(zip(columns, row[1:])) for row in rows}


def save_food(
    name: str, values: dict, source: str, usda_name: str | None = None
) -> dict:
    """Stores a food. Only a household correction may replace an existing one."""
    conflict = (
        """DO UPDATE SET kcal = excluded.kcal, protein_g = excluded.protein_g,
           fat_g = excluded.fat_g, carbs_g = excluded.carbs_g,
           source = excluded.source, usda_name = excluded.usda_name"""
        if source == "own"
        else "DO NOTHING"
    )
    with sqlite_conn:
        sqlite_conn.execute(
            f"""INSERT INTO foods
                (name_key, name, kcal, protein_g, fat_g, carbs_g, source, usda_name)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (name_key) {conflict}""",
            (
                food_key(name),
                name.strip(),
                *(values[value] for value in VALUES),
                source,
                usda_name,
            ),
        )
    return load_foods()[food_key(name)]
