"""Reduces the USDA SR Legacy download to the values the app needs.

Usage: python scripts/build_usda_foods.py FoodData_Central_sr_legacy_food_csv_2018-04.zip
Source: https://fdc.nal.usda.gov/download-datasets (public domain)
"""

import csv
import io
import os
import sys
import zipfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.config import USDA_FOODS_PATH  # noqa: E402

NUTRIENTS = {"1008": "kcal", "1003": "protein_g", "1004": "fat_g", "1005": "carbs_g"}


def read_csv(archive, name):
    path = next(p for p in archive.namelist() if p.endswith(f"/{name}"))
    return csv.DictReader(io.TextIOWrapper(archive.open(path), "utf-8"))


def main(zip_path):
    with zipfile.ZipFile(zip_path) as archive:
        foods = {
            row["fdc_id"]: {"id": row["fdc_id"], "name": row["description"]}
            for row in read_csv(archive, "food.csv")
        }
        for row in read_csv(archive, "food_nutrient.csv"):
            if column := NUTRIENTS.get(row["nutrient_id"]):
                foods[row["fdc_id"]][column] = row["amount"]

    columns = ["id", "name", *NUTRIENTS.values()]
    complete = [food for food in foods.values() if len(food) == len(columns)]
    with open(USDA_FOODS_PATH, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, columns, lineterminator="\n")
        writer.writeheader()
        writer.writerows(sorted(complete, key=lambda food: food["name"]))
    print(f"Saved {len(complete)} of {len(foods)} foods to {USDA_FOODS_PATH}")


if __name__ == "__main__":
    main(sys.argv[1])
