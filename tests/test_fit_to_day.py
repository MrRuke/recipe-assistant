"""Meals sized to what each person has left today."""

import json
from types import SimpleNamespace

import pytest

from app import database
from app.nutrition import fitted_target

DAY = "2026-12-26"
FOOD = {"name": "Рис", "kcal": 100, "protein_g": 2, "fat_g": 1, "carbs_g": 20}


@pytest.mark.parametrize(
    ("meal", "eaten", "expected"),
    [
        ("dinner", None, 700),  # nothing written down: the usual 35 %
        ("dinner", 1200, 800),  # all that is left
        ("dinner", 1520, 480),
        ("dinner", 410, 1050),  # a forgotten lunch: at most one and a half
        ("dinner", 1900, 350),  # hardly anything left: at least half
        ("dinner", 2500, 350),
        ("lunch", 700, 600),  # 1300 left, of which dinner keeps 700
        ("lunch", 1100, 415),
        ("snack", 1000, 200),
        ("snack", 1850, 150),
        ("snack", 2100, 100),
    ],
)
def test_targets(meal, eaten, expected):
    assert fitted_target(2000, meal, eaten) == expected


@pytest.fixture
def dish(api):
    """1500 kcal of rice, and two people of 2000 kcal a day."""
    with database.sqlite_conn as conn:
        for table in ("foods", "household_members", "diary_entries"):
            conn.execute(f"DELETE FROM {table}")
        recipe = {
            "title": "Рис",
            "ingredients": [
                {
                    "name": "Рис",
                    "amount": "1500 г",
                    "grams": 1500,
                    "grams_source": "amount",
                }
            ],
            "steps": [],
        }
        recipe_id = conn.execute(
            "INSERT INTO saved_recipes (original_query, recipe_json) VALUES ('', ?)",
            (json.dumps(recipe),),
        ).lastrowid
    api.put("/api/foods", json=FOOD)
    people = [
        api.post(
            "/api/household/members", json={"name": name, "own_daily_kcal": 2000}
        ).json()["id"]
        for name in ("Anna", "Boris")
    ]
    return SimpleNamespace(
        url=f"/api/recipes/favorites/{recipe_id}", id=recipe_id, people=people
    )


def eat(api, member, grams, meal="lunch", day=DAY):
    item = {"name": "Рис", "grams": grams, "grams_source": "amount"}
    body = {"meal": meal, "title": "Рис", "items": [item]}
    assert api.post(f"/api/diary/{member}/{day}", json=body).status_code == 200


def portions(api, dish, day=DAY, meal="dinner"):
    params = {"member_ids": dish.people, "meal": meal, **({"day": day} if day else {})}
    return api.get(f"{dish.url}/portions", params=params).json()["portions"]


def test_portions_follow_each_diary(api, dish):
    anna, _ = dish.people
    eat(api, anna, 1520)
    first, second = portions(api, dish)
    assert (first["target_kcal"], second["target_kcal"]) == (480, 700)
    assert first["today"] == {"eaten_kcal": 1520, "left_kcal": 480, "usual_kcal": 700}
    assert second["today"] == {
        "eaten_kcal": None,
        "left_kcal": 2000,
        "usual_kcal": 700,
    }


def test_without_a_day_the_diary_is_not_used(api, dish):
    eat(api, dish.people[0], 1520)
    first, _ = portions(api, dish, day=None)
    assert (first["target_kcal"], first["today"]) == (700, None)


def test_other_days_do_not_count(api, dish):
    eat(api, dish.people[0], 1520, day="2026-12-25")
    assert portions(api, dish)[0]["target_kcal"] == 700


def test_i_ate_this_logs_the_fitted_portion_and_moves_nobody(api, dish):
    anna, boris = dish.people
    eat(api, anna, 1520)
    eat(api, boris, 1200)
    before = portions(api, dish)
    for member, portion in zip(dish.people, before):
        body = {
            "recipe_id": dish.id,
            "member_ids": dish.people,
            "meal": "dinner",
            "fit": True,
        }
        url = f"/api/diary/{member}/{DAY}/portion"
        entry = api.post(url, json=body).json()
        assert entry["macros"]["calories"] == portion["macros"]["calories"]
        assert portions(api, dish) == before


def test_adapting_fits_too(api, dish):
    eat(api, dish.people[0], 1520)
    params = {"member_ids": dish.people, "meal": "dinner", "day": DAY}
    assert api.get(f"{dish.url}/adapted", params=params).json()["target_kcal"] == 1180
    saved = api.post(f"{dish.url}/adapted", params=params).json()
    assert saved["nutrition"]["macros"]["calories"] == 1180


def test_a_new_recipe_is_written_for_what_is_left(api, dish, monkeypatch):
    eat(api, dish.people[0], 1520)
    asked = []

    def write(*arguments):
        asked.append(arguments)
        rice = [{"name": "Рис", "amount": "1000 г"}]
        return {"title": "Рис", "ingredients": rice, "steps": []}

    monkeypatch.setattr("app.routers.recipes.generate_recipe_from_ai", write)
    monkeypatch.setattr("app.routers.recipes.refine_recipe_with_ai", write)
    choice = {
        "query": "рис",
        "member_ids": dish.people,
        "meal": "dinner",
        "day": DAY,
    }
    new = api.post("/api/recipes/generate", json=choice).json()
    assert new["nutrition"]["macros"]["calories"] == 1180
    assert [p["target_kcal"] for p in new["portions"]["portions"]] == [480, 700]
    # AI gets the number of people and one total, nothing from the diary.
    assert asked == [("рис", 2, 1180, [])]

    change = {**choice, "current_recipe": {}, "refinement": "без соли"}
    api.post("/api/recipes/refine", json=change)
    assert asked[1] == ({}, "без соли", 2, 1180, [])
