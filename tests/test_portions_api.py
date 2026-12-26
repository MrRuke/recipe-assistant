"""Calories, foods, people and portions through the API. Gemini is faked."""

import json
from types import SimpleNamespace

import pytest

from app import database
from app.food_db import search_usda, usda_foods

R = "/api/recipes/favorites"


@pytest.fixture(autouse=True)
def empty_tables():
    with database.sqlite_conn as conn:
        conn.execute("DELETE FROM foods")
        conn.execute("DELETE FROM household_members")


class FakeGemini:
    """Answers the two questions food_ai asks, from the ingredient names."""

    def __init__(self, usda=None, grams=None, on_ask=None):
        self.models = self
        self.usda = usda or {}
        self.grams = grams or {}
        self.on_ask = on_ask
        self.prompts = []

    def generate_content(self, model, contents, config):
        if config.response_schema["type"] == "object":
            raise RuntimeError("The cooked weight has its own tests")
        self.prompts.append(contents)
        asked = json.loads(contents[contents.index("[") :])
        if self.on_ask:
            self.on_ask()
        if "options" in asked[0]:
            answer = [{"n": a["n"], "id": self.usda.get(a["name"])} for a in asked]
        else:
            answer = [
                {
                    "n": a["n"],
                    "grams": self.grams.get(a["name"], 0),
                    "search": "salmon atlantic wild raw",
                    "kcal": 100,
                    "protein_g": 10,
                    "fat_g": 5,
                    "carbs_g": 1,
                }
                for a in asked
            ]
        return SimpleNamespace(text=json.dumps(answer))


@pytest.fixture
def gemini(monkeypatch):
    def use(**kwargs):
        fake = FakeGemini(**kwargs)
        monkeypatch.setattr("app.ai_service.client", fake)
        return fake

    return use


def salmon_id():
    return next(
        f["id"]
        for f in usda_foods()
        if f["name"] == "Fish, salmon, Atlantic, wild, raw"
    )


def save(api, *ingredients, title="Суп"):
    body = {
        "title": title,
        "ingredients": [{"name": name, "amount": a} for name, a in ingredients],
    }
    return api.post("/api/recipes/own", json=body).json()["id"]


def favorite(api, recipe_id):
    listed = api.get(R).json()["favorites"]
    return next(f for f in listed if f["id"] == recipe_id)


def test_search_finds_the_plain_food_first():
    assert search_usda("salmon atlantic wild raw")[0]["name"] == (
        "Fish, salmon, Atlantic, wild, raw"
    )
    assert search_usda("potatoes raw")
    assert search_usda("zzzz") == []


def test_calories_come_from_usda_when_matched(api, gemini):
    gemini(usda={"Лосось": salmon_id()}, grams={"Чеснок": 10})
    recipe_id = save(
        api, ("Лосось", "400 г"), ("Чеснок", "2 зубчика"), ("Соль", "по вкусу")
    )
    assert favorite(api, recipe_id)["nutrition"] is None

    response = api.post(f"{R}/{recipe_id}/nutrition")

    assert response.status_code == 200
    assert response.json() == favorite(api, recipe_id)
    nutrition = response.json()["nutrition"]
    salmon, garlic, salt = nutrition["items"]
    assert salmon["food"]["source"] == "usda"
    assert salmon["food"]["usda_name"] == "Fish, salmon, Atlantic, wild, raw"
    assert (salmon["kcal"], salmon["grams_source"]) == (568, "amount")
    assert garlic["food"]["source"] == "ai"
    assert (garlic["kcal"], garlic["grams_source"]) == (10, "ai")
    assert salt["kcal"] == 0
    assert nutrition["macros"]["calories"] == 578


def test_missing_amount_is_flagged_and_never_guessed(api, gemini):
    fake = gemini()
    recipe_id = save(api, ("Лосось", "100 г"), ("Говядина", ""))
    nutrition = api.post(f"{R}/{recipe_id}/nutrition").json()["nutrition"]
    assert nutrition["items"][1]["grams_source"] == "missing"
    assert nutrition["macros"]["calories"] == 100
    assert "Говядина" not in "".join(fake.prompts)


def test_known_foods_need_no_ai(api, gemini):
    gemini()
    api.post(f"{R}/{save(api, ('Лосось', '100 г'))}/nutrition")
    fake = gemini()
    second = save(api, ("лосось ", "200 г"))
    result = api.post(f"{R}/{second}/nutrition").json()
    assert result["nutrition"]["macros"]["calories"] == 200
    assert fake.prompts == []


def test_a_finished_recipe_is_not_asked_about_again(api, gemini):
    gemini()
    recipe_id = save(api, ("Лосось", "100 г"), ("Соль", "по вкусу"))
    api.post(f"{R}/{recipe_id}/nutrition")
    fake = gemini()
    api.post(f"{R}/{recipe_id}/nutrition")
    assert fake.prompts == []


def test_a_match_that_was_not_offered_is_not_used(api, gemini):
    gemini(usda={"Лосось": 999999999})
    recipe_id = save(api, ("Лосось", "100 г"))
    [item] = api.post(f"{R}/{recipe_id}/nutrition").json()["nutrition"]["items"]
    assert item["food"]["source"] == "ai"


def test_ai_failure_saves_nothing(api, gemini):
    def fail():
        raise RuntimeError("503")

    gemini(on_ask=fail)
    recipe_id = save(api, ("Лосось", "100 г"))
    before = favorite(api, recipe_id)
    assert api.post(f"{R}/{recipe_id}/nutrition").status_code == 500
    assert favorite(api, recipe_id) == before


def test_an_edit_made_while_ai_works_survives(api, gemini):
    recipe_id = save(api, ("Лосось", "100 г"), ("Лук", "1 шт"))

    def edit():
        body = {
            "title": "Новое имя",
            "ingredients": [{"name": "Лосось", "amount": "300 г"}],
        }
        api.put(f"{R}/{recipe_id}", json=body)

    gemini(on_ask=edit)
    api.post(f"{R}/{recipe_id}/nutrition")
    saved = favorite(api, recipe_id)["recipe_data"]
    assert saved["title"] == "Новое имя"
    assert [i["amount"] for i in saved["ingredients"]] == ["300 г"]


def test_editing_one_ingredient_keeps_the_grams_of_others(api, gemini):
    gemini(grams={"Чеснок": 10, "Лук": 70})
    recipe_id = save(api, ("Чеснок", "2 зубчика"), ("Лук", "1 шт"))
    api.post(f"{R}/{recipe_id}/nutrition")
    body = {
        "title": "Суп",
        "ingredients": [
            {"name": "Чеснок", "amount": "2 зубчика"},
            {"name": "Лук", "amount": "3 шт"},
        ],
    }
    after = api.put(f"{R}/{recipe_id}", json=body).json()
    garlic, onion = after["recipe_data"]["ingredients"]
    assert garlic["grams"] == 10
    assert "grams" not in onion
    assert after["nutrition"] is None


def test_corrected_grams_win_and_stay(api, gemini):
    gemini(grams={"Лук": 70})
    recipe_id = save(api, ("Лук", "1 шт"))
    api.post(f"{R}/{recipe_id}/nutrition")
    url = f"{R}/{recipe_id}/grams"

    fixed = api.put(url, json={"index": 0, "name": "Лук", "grams": 150}).json()
    assert fixed["nutrition"]["macros"]["calories"] == 150
    again = api.post(f"{R}/{recipe_id}/nutrition").json()
    assert again["nutrition"]["items"][0]["grams_source"] == "own"

    stale = {"index": 0, "name": "Морковь", "grams": 5}
    assert api.put(url, json=stale).status_code == 409
    negative = {"index": 0, "name": "Лук", "grams": -1}
    assert api.put(url, json=negative).status_code == 422


def test_filling_in_a_missing_amount_completes_the_total(api, gemini):
    gemini()
    recipe_id = save(api, ("Лосось", "100 г"), ("Говядина", ""))
    api.post(f"{R}/{recipe_id}/nutrition")
    fix = {"index": 1, "name": "Говядина", "grams": 200}
    api.put(f"{R}/{recipe_id}/grams", json=fix)
    after = api.post(f"{R}/{recipe_id}/nutrition").json()["nutrition"]
    assert after["macros"]["calories"] == 300


def test_corrected_food_updates_every_recipe(api, gemini):
    gemini()
    ids = [save(api, ("Сыр", "100 г")), save(api, ("сыр", "200 г"))]
    for recipe_id in ids:
        api.post(f"{R}/{recipe_id}/nutrition")

    own = {"name": "Сыр", "kcal": 300, "protein_g": 20, "fat_g": 25, "carbs_g": 2}
    assert api.put("/api/foods", json=own).json()["source"] == "own"

    totals = [favorite(api, i)["nutrition"]["macros"]["calories"] for i in ids]
    assert totals == [300, 600]


def test_food_can_be_corrected_with_another_usda_entry(api, gemini):
    gemini()
    recipe_id = save(api, ("Лосось", "100 г"))
    api.post(f"{R}/{recipe_id}/nutrition")
    found = api.get("/api/foods/usda", params={"q": "salmon atlantic farmed raw"})
    entry = found.json()["foods"][0]
    assert entry["name"] == "Fish, salmon, Atlantic, farmed, raw"

    food = api.put("/api/foods", json={"name": "Лосось", "usda_id": entry["id"]}).json()
    assert (food["source"], food["usda_name"], food["kcal"]) == (
        "own",
        entry["name"],
        208,
    )
    assert favorite(api, recipe_id)["nutrition"]["macros"]["calories"] == 208


@pytest.mark.parametrize(
    "body",
    [
        {"name": "Сыр"},
        {"name": "Сыр", "kcal": 300},
        {"name": "Сыр", "kcal": 901, "protein_g": 1, "fat_g": 1, "carbs_g": 1},
        {"name": "Сыр", "usda_id": 1},
    ],
)
def test_incomplete_or_impossible_food_is_rejected(api, body):
    assert api.put("/api/foods", json=body).status_code in (404, 422)


M = "/api/household/members"


def member(**changes):
    return {
        "name": "Анна",
        "height_cm": 180,
        "weight_kg": 80,
        "age": 40,
        "sex": "male",
        "activity": "moderate",
        "goal": "maintain",
        **changes,
    }


def test_people_can_be_added_changed_and_removed(api):
    added = api.post(M, json=member()).json()
    assert added["daily_kcal"] == 2682
    changed = api.put(f"{M}/{added['id']}", json=member(goal="lose")).json()
    assert changed["daily_kcal"] == 2282
    assert api.get(M).json() == {"members": [changed]}
    assert api.delete(f"{M}/{added['id']}").status_code == 200
    assert api.get(M).json() == {"members": []}
    assert api.put(f"{M}/{added['id']}", json=member()).status_code == 404


def test_own_daily_number_needs_no_body_data(api):
    body = {"name": "Анна", "own_daily_kcal": 1800}
    assert api.post(M, json=body).json()["daily_kcal"] == 1800


@pytest.mark.parametrize(
    "body",
    [
        {"name": "Анна"},
        member(name=" "),
        member(weight_kg=None),
        member(age=12),
        member(goal="lose", weight_kg=55),
        {"name": "Анна", "own_daily_kcal": 500},
    ],
)
def test_unsafe_or_incomplete_person_is_rejected(api, body):
    assert api.post(M, json=body).status_code == 422


@pytest.fixture
def dinner(api, gemini):
    """A 1000 kcal dish and two people with dinner targets of 700 and 525."""
    fake = gemini()
    recipe_id = save(api, ("Лосось", "1 кг"))
    api.post(f"{R}/{recipe_id}/nutrition")
    ids = [
        api.post(M, json={"name": name, "own_daily_kcal": kcal}).json()["id"]
        for name, kcal in [("Анна", 2000), ("Борис", 1500)]
    ]
    return SimpleNamespace(url=f"{R}/{recipe_id}/portions", ids=ids, gemini=fake)


def test_portions_share_the_dish(api, dinner):
    api.put(dinner.url.replace("portions", "cooked-weight"), json={"grams": 1400})
    params = {"member_ids": dinner.ids, "meal": "dinner"}
    result = api.get(dinner.url, params=params).json()

    first, second = result["portions"]
    assert (first["name"], first["target_kcal"], first["percent"]) == ("Анна", 700, 57)
    assert first["macros"]["calories"] == 571
    assert first["grams"] == 800
    assert (second["target_kcal"], second["percent"], second["grams"]) == (525, 43, 600)
    assert result["leftover"] is None


def test_leftovers_are_shown_and_grams_need_a_weight(api, dinner):
    params = {"member_ids": dinner.ids[:1], "meal": "dinner"}
    result = api.get(dinner.url, params=params).json()
    [portion] = result["portions"]
    assert (portion["percent"], portion["grams"]) == (70, None)
    assert result["leftover"] == {
        "percent": 30,
        "calories": 300,
        "grams": None,
        "portions": None,
    }


def test_people_are_never_sent_to_ai(api, dinner):
    api.get(dinner.url, params={"member_ids": dinner.ids, "meal": "dinner"})
    assert "Анна" not in "".join(dinner.gemini.prompts)


def test_portions_need_calories_and_known_people(api, dinner):
    params = {"member_ids": [999], "meal": "dinner"}
    assert api.get(dinner.url, params=params).status_code == 404
    plain = save(api, ("Кефир", "100 г"))
    params = {"member_ids": dinner.ids, "meal": "dinner"}
    assert api.get(f"{R}/{plain}/portions", params=params).status_code == 409
