"""The snack fridge."""

import pytest

from app import database
from test_products import DAY, anna, gemini  # noqa: F401

SNACKS = "/api/snacks"


@pytest.fixture(autouse=True)
def empty(anna):  # noqa: F811
    with database.sqlite_conn as conn:
        conn.execute("DELETE FROM snacks")


def add(api, name="Батончик", kcal=190, count=2):
    return api.post(SNACKS, json={"name": name, "kcal": kcal, "count": count})


def snacks(api):
    return {s["name"]: s["count"] for s in api.get(SNACKS).json()["snacks"]}


def eat(api, snack, member):
    return api.post(f"{SNACKS}/{snack}/eat", json={"member_id": member, "day": DAY})


def day(api, member):
    return api.get(f"/api/diary/{member}/{DAY}").json()


def test_snack_keeps_calories_per_piece(api):
    snack = add(api).json()
    assert (snack["kcal"], snack["count"], snack["protein_g"]) == (190, 2, 9.5)


def test_eating_moves_one_piece_to_the_diary(api, anna):  # noqa: F811
    snack = add(api).json()["id"]
    entry = eat(api, snack, anna).json()
    assert (entry["meal"], entry["title"]) == ("snack", "Батончик")
    assert entry["snack_id"] == snack
    assert entry["macros"]["calories"] == 190
    assert day(api, anna)["macros"]["calories"] == 190
    assert snacks(api) == {"Батончик": 1}


def test_the_last_piece_cannot_be_eaten_twice(api, anna):  # noqa: F811
    snack = add(api, count=1).json()["id"]
    assert eat(api, snack, anna).status_code == 200
    assert eat(api, snack, anna).status_code == 409
    assert snacks(api) == {"Батончик": 0}
    assert len(day(api, anna)["entries"]) == 1


def test_nothing_is_taken_for_an_unknown_person(api, anna):  # noqa: F811
    snack = add(api).json()["id"]
    assert eat(api, snack, 99999).status_code == 404
    assert snacks(api) == {"Батончик": 2}
    assert eat(api, 99999, anna).status_code == 404


def test_removing_the_meal_puts_the_snack_back(api, anna):  # noqa: F811
    snack = add(api).json()["id"]
    entry = eat(api, snack, anna).json()["id"]
    api.delete(f"/api/diary/entries/{entry}")
    assert snacks(api) == {"Батончик": 2}


def test_eaten_snack_keeps_its_calories(api, anna):  # noqa: F811
    snack = add(api).json()["id"]
    entry = eat(api, snack, anna).json()["id"]
    changed = {"name": "Батончик", "kcal": 250, "count": 5}
    assert api.put(f"{SNACKS}/{snack}", json=changed).json()["protein_g"] == 12.5
    assert day(api, anna)["macros"]["calories"] == 190
    api.delete(f"{SNACKS}/{snack}")
    assert day(api, anna)["macros"]["calories"] == 190
    assert api.delete(f"/api/diary/entries/{entry}").status_code == 200
    assert snacks(api) == {}


def test_adding_a_known_snack_adds_pieces(api):
    add(api)
    assert add(api, name=" батончик", kcal=200, count=3).json()["count"] == 5
    assert [s["kcal"] for s in api.get(SNACKS).json()["snacks"]] == [200]


def test_big_snacks_are_allowed_and_nonsense_is_not(api):
    assert add(api, name="Плитка шоколада", kcal=1100).status_code == 200
    assert add(api, kcal=-1).status_code == 422
    assert add(api, count=-1).status_code == 422
    unknown = {"name": "x", "kcal": 1, "count": 1}
    assert api.put(f"{SNACKS}/99999", json=unknown).status_code == 404


def test_snacks_are_not_offered_as_usual_meals(api, anna):  # noqa: F811
    eat(api, add(api).json()["id"], anna)
    assert api.get(f"/api/diary/{anna}/choices").json()["meals"] == []


def test_snack_is_saved_when_ai_fails(api, gemini):  # noqa: F811
    gemini.fails = True
    snack = add(api).json()
    assert (snack["kcal"], snack["protein_g"]) == (190, None)
