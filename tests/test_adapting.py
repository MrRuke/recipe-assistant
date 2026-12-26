import json

import pytest

from app import database
from app.nutrition import adapt_recipe

FOODS = {
    name: {"kcal": kcal, "protein_g": 10, "fat_g": 5, "carbs_g": 1}
    for name, kcal in {"лосось": 200, "чеснок": 100, "salmon": 200}.items()
}


def row(name, amount, grams, source="amount"):
    return {"name": name, "amount": amount, "grams": grams, "grams_source": source}


def scaled(amount, grams, factor, source="ai", name="Чеснок"):
    recipe = {"title": "Суп", "ingredients": [row(name, amount, grams, source)]}
    return adapt_recipe(recipe, factor)["ingredients"][0]


@pytest.mark.parametrize(
    "amount, grams, factor, expected, new_grams",
    [
        ("400 г", 400, 1.3, "520 г", 520),
        ("240г (2 шт по 120г)", 240, 1.3, "312 г", 312),
        ("0.5 кг", 500, 0.5, "250 г", 250),
        ("5 г", 5, 1.3, "6.5 г", 6.5),
        ("1 г", 1, 0.1, "0.5 г", 0.5),
        ("2 зубчика", 10, 1.3, "2.6 зубчика (13 г)", 13),
        ("1/2 ч.л.", 2, 2, "1 ч.л. (4 г)", 4),
        ("30 мл (2 ст.л.)", 27, 2, "54 г", 54),
        ("2-3 веточки", 3, 2, "6 г", 6),
        ("1 шт. (средняя, около 300-350г)", 200, 1.5, "300 г", 300),
        ("щепотка", 1, 2, "2 г", 2),
        ("2.6 зубчика (13 г)", 13, 2, "5.2 зубчика (26 г)", 26),
    ],
)
def test_amounts(amount, grams, factor, expected, new_grams):
    result = scaled(amount, grams, factor)
    assert (result["amount"], result["grams"]) == (expected, new_grams)


def test_amounts_in_grams_are_no_longer_an_estimate():
    assert scaled("щепотка", 1, 2)["grams_source"] == "amount"
    assert scaled("2 зубчика", 10, 2)["grams_source"] == "ai"


def test_a_correction_is_scaled_instead_of_the_written_amount():
    assert scaled("400 г", 300, 2, source="own")["amount"] == "600 г"


def test_to_taste_and_missing_amounts_stay():
    assert scaled("по вкусу", 0, 2)["amount"] == "по вкусу"
    missing = scaled("", None, 2, source="missing")
    assert (missing["amount"], missing["grams"]) == ("", None)


def test_english_recipes_use_english_units():
    recipe = {"title": "Soup", "ingredients": [row("Salmon", "2 fillets", 300, "ai")]}
    amount = adapt_recipe(recipe, 2)["ingredients"][0]["amount"]
    assert amount == "4 fillets (600 g)"


R = "/api/recipes/favorites"


@pytest.fixture
def dinner(api):
    """A calculated 400 kcal dish, and two people who need 350 and 700 kcal."""
    with database.sqlite_conn as conn:
        conn.execute("DELETE FROM household_members")
        conn.execute("DELETE FROM foods")
    food = {"name": "Лосось", "kcal": 200, "protein_g": 20, "fat_g": 10, "carbs_g": 0}
    assert api.put("/api/foods", json=food).status_code == 200
    recipe = {
        "title": "Суп",
        "description": "",
        "macros": {"calories": 1, "protein_g": 1, "fat_g": 1, "carbs_g": 1},
        "prep_time_minutes": 30,
        "ingredients": [row("Лосось", "200 г", 200), row("Соль", "по вкусу", 0, "ai")],
        "steps": ["Варить"],
        "substitutions": [],
    }
    with database.sqlite_conn as conn:
        recipe_id = conn.execute(
            "INSERT INTO saved_recipes (original_query, recipe_json) VALUES ('q', ?)",
            (json.dumps(recipe, ensure_ascii=False),),
        ).lastrowid
    ids = [
        api.post(
            "/api/household/members", json={"name": name, "own_daily_kcal": kcal}
        ).json()["id"]
        for name, kcal in (("Anna", 1000), ("Boris", 2000))
    ]
    return recipe_id, {"member_ids": ids, "meal": "dinner"}


def count(api):
    return len(api.get(R).json()["favorites"])


def test_preview_changes_nothing(api, dinner):
    recipe_id, params = dinner
    before = count(api)
    preview = api.get(f"{R}/{recipe_id}/adapted", params=params).json()
    assert preview == {
        "factor": 2.62,
        "target_kcal": 1050,
        "calories": 1050,
        "ingredients": [
            {"name": "Лосось", "before": "200 г", "after": "525 г"},
            {"name": "Соль", "before": "по вкусу", "after": "по вкусу"},
        ],
    }
    assert count(api) == before


def test_saves_a_new_recipe_and_keeps_the_original(api, dinner):
    recipe_id, params = dinner
    original = next(f for f in api.get(R).json()["favorites"] if f["id"] == recipe_id)
    saved = api.post(f"{R}/{recipe_id}/adapted", params=params).json()

    assert saved["id"] != recipe_id
    recipe = saved["recipe_data"]
    assert (recipe["title"], recipe["adapted"], recipe["servings"]) == (
        "Суп",
        "dinner",
        2,
    )
    assert recipe["macros"] is None
    assert "Anna" not in json.dumps(saved, ensure_ascii=False)
    assert saved["nutrition"]["macros"]["calories"] == 1050
    favorites = api.get(R).json()["favorites"]
    assert next(f for f in favorites if f["id"] == recipe_id) == original


def test_adapted_dish_gives_everyone_their_target(api, dinner):
    recipe_id, params = dinner
    saved = api.post(f"{R}/{recipe_id}/adapted", params=params).json()
    shared = api.get(f"{R}/{saved['id']}/portions", params=params).json()
    assert [p["macros"]["calories"] for p in shared["portions"]] == [350, 700]
    assert shared["leftover"] is None


def test_a_few_kcal_from_rounding_are_not_leftover_food(api, dinner):
    recipe_id, params = dinner
    fix = {"index": 0, "name": "Лосось", "grams": 526}
    api.put(f"{R}/{recipe_id}/grams", json=fix)
    shared = api.get(f"{R}/{recipe_id}/portions", params=params).json()
    assert shared["leftover"] is None


def test_refuses_without_calories_or_with_unknown_people(api, dinner):
    recipe_id, params = dinner
    unknown = {**params, "member_ids": [999999]}
    assert api.post(f"{R}/{recipe_id}/adapted", params=unknown).status_code == 404
    form = {"title": "Новый", "ingredients": [{"name": "Лосось", "amount": "1 г"}]}
    new = api.post("/api/recipes/own", json=form).json()["id"]
    assert api.post(f"{R}/{new}/adapted", params=params).status_code == 409


def test_editing_keeps_the_adapted_mark(api, dinner):
    recipe_id, params = dinner
    saved = api.post(f"{R}/{recipe_id}/adapted", params=params).json()
    form = {
        "title": "Суп 2",
        "ingredients": [
            {"name": i["name"], "amount": i["amount"]}
            for i in saved["recipe_data"]["ingredients"]
        ],
    }
    edited = api.put(f"{R}/{saved['id']}", json=form).json()
    assert edited["recipe_data"]["adapted"] == "dinner"
    assert edited["nutrition"]["macros"]["calories"] == 1050
