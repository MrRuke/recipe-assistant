"""Usual meals: a recipe with its sides, or foods that are always the same."""

import pytest

from app import database
from test_products import DAY, add, anna, gemini  # noqa: F401

USUAL = "/api/usual-meals"
RICE = {"name": "Рис варёный", "grams": 150, "grams_source": "amount"}
CUCUMBER = {"name": "Огурец", "grams": 100, "grams_source": "ai"}


@pytest.fixture(autouse=True)
def foods(api, anna):  # noqa: F811
    """Rice has 120 kcal per 100 g and cucumber 15."""
    with database.sqlite_conn as conn:
        conn.execute("DELETE FROM usual_meals")
        conn.execute("DELETE FROM saved_recipes")
    for name, kcal in (("Рис варёный", 120), ("Огурец", 15)):
        values = {"kcal": kcal, "protein_g": 1, "fat_g": 1, "carbs_g": 1}
        api.put("/api/foods", json={"name": name, **values})


@pytest.fixture
def boris(api):
    person = {"name": "Boris", "own_daily_kcal": 2000}
    return api.post("/api/household/members", json=person).json()["id"]


@pytest.fixture
def meatballs(api):
    """800 kcal in four portions."""
    return cook(api)


def cook(api, servings=4, counted=True):
    form = {
        "title": "Тефтели",
        "servings": servings,
        "ingredients": [{"name": "Фарш", "amount": "400 г"}],
    }
    recipe = api.post("/api/recipes/own", json=form).json()["id"]
    if counted:
        api.post(f"/api/recipes/favorites/{recipe}/nutrition")
    return recipe


def save(api, title="Тефтели с рисом", items=(RICE, CUCUMBER), **more):
    return api.post(USUAL, json={"title": title, "items": list(items), **more})


def listed(api):
    return api.get(USUAL).json()["usual_meals"]


def choices(api, member):
    return api.get(f"/api/diary/{member}/choices").json()


def eat(api, usual, member, grams=(150, 100), **more):
    body = {"member_id": member, "day": DAY, "meal": "dinner", "grams": list(grams)}
    return api.post(f"{USUAL}/{usual}/eat", json={**body, **more})


def test_a_recipe_with_its_sides_can_be_prepared(api, meatballs, anna):  # noqa: F811
    saved = save(api, recipe_id=meatballs, count=2).json()
    assert saved["title"] == "Тефтели с рисом"
    assert saved["recipe"] == {
        "recipe_id": meatballs,
        "title": "Тефтели",
        "servings": 4,
        "count": 2,
        "dish_kcal": 800,
        "missing": False,
    }
    assert [(i["name"], i["grams"], i["kcal"]) for i in saved["items"]] == [
        ("Рис варёный", 150, 180),
        ("Огурец", 100, 15),
    ]
    assert saved["calories"] == 400 + 180 + 15
    assert listed(api) == [saved]
    # Preparing it adds nothing to the diary.
    assert api.get(f"/api/diary/{anna}/{DAY}").json()["entries"] == []


def test_foods_alone_and_a_recipe_alone_are_enough(api, meatballs):
    assert save(api, "Рис", [RICE]).json()["recipe"] is None
    alone = save(api, "Две тефтели", [], recipe_id=meatballs, count=1).json()
    assert (alone["items"], alone["calories"]) == ([], 200)
    assert save(api, "Ничего", []).status_code == 422
    assert save(api, "Без числа", [], recipe_id=meatballs).status_code == 422


def test_calories_written_for_the_food_are_kept(api):
    values = {"kcal": 280, "protein_g": 5, "fat_g": 10, "carbs_g": 40}
    muffin = {"name": "Маффин", "grams": 50, "grams_source": "ai", "values": values}
    [item] = save(api, "Маффин", [muffin]).json()["items"]
    assert (item["kcal"], item["values"]) == (140, values)


@pytest.mark.parametrize("servings, counted", [(None, True), (4, False)])
def test_a_recipe_must_be_countable(api, servings, counted):
    recipe = cook(api, servings, counted)
    assert save(api, recipe_id=recipe, count=1).status_code == 409


def test_wrong_input_is_refused(api, meatballs):
    assert save(api, recipe_id=meatballs, count=5).status_code == 422
    assert save(api, recipe_id=99999, count=1).status_code == 404
    unknown = {**RICE, "name": "Неизвестное"}
    assert save(api, items=[unknown]).status_code == 409
    save(api)
    assert save(api, " тефтели С рисом ").status_code == 409


def test_eating_adds_one_meal_with_the_amounts_of_today(api, meatballs, anna):  # noqa: F811
    usual = save(api, recipe_id=meatballs, count=1).json()["id"]
    entry = eat(api, usual, anna, (200, 0), count=2).json()
    assert (entry["title"], entry["meal"]) == ("Тефтели с рисом", "dinner")
    assert entry["usual_id"] == usual
    assert [(i["name"], i["grams"]) for i in entry["items"]] == [
        ("Фарш", 200),
        ("Рис варёный", 200),
    ]
    assert entry["macros"]["calories"] == 400 + 240


def test_each_person_has_their_own_amounts(api, meatballs, anna, boris):  # noqa: F811
    usual = save(api, recipe_id=meatballs, count=1).json()["id"]
    eat(api, usual, anna, (200, 0), count=2)

    def amounts(member):
        [meal] = choices(api, member)["usual"]
        grams = [item["grams"] for item in meal["items"]]
        return meal["recipe"]["count"], grams, meal["calories"]

    # What was left out today is offered again.
    assert amounts(anna) == (2, [200, 100], 400 + 240 + 15)
    assert amounts(boris) == (1, [150, 100], 200 + 180 + 15)
    assert listed(api)[0]["recipe"]["count"] == 1


def test_wrong_amounts_are_refused(api, meatballs, anna):  # noqa: F811
    usual = save(api, recipe_id=meatballs, count=1).json()["id"]
    assert eat(api, usual, anna, (150,), count=1).status_code == 422
    assert eat(api, usual, anna).status_code == 422
    assert eat(api, usual, anna, count=5).status_code == 422
    assert eat(api, usual, 99999, count=1).status_code == 404
    assert eat(api, 99999, anna).status_code == 404
    foods_only = save(api, "Рис", [RICE]).json()["id"]
    assert eat(api, foods_only, anna, (0,)).status_code == 409


def test_a_change_keeps_the_amounts_it_does_not_touch(api, meatballs, anna):  # noqa: F811
    usual = save(api, recipe_id=meatballs, count=1).json()["id"]
    eat(api, usual, anna, (200, 50), count=2)
    form = {
        "title": "С рисом",
        "recipe_id": meatballs,
        "count": 1,
        "items": [{**RICE, "grams": 120}, CUCUMBER],
    }
    assert api.put(f"{USUAL}/{usual}", json=form).json()["title"] == "С рисом"
    [meal] = choices(api, anna)["usual"]
    assert meal["recipe"]["count"] == 2
    assert [item["grams"] for item in meal["items"]] == [120, 50]
    save(api, "Другое")
    taken = api.put(f"{USUAL}/{usual}", json={**form, "title": "Другое"})
    assert taken.status_code == 409


def test_two_rows_with_one_name_keep_their_own_amounts(api, anna):  # noqa: F811
    usual = save(api, "Два риса", [RICE, {**RICE, "grams": 50}]).json()["id"]
    eat(api, usual, anna, (100, 30))
    [meal] = choices(api, anna)["usual"]
    assert [item["grams"] for item in meal["items"]] == [100, 30]


def test_a_deleted_recipe_is_reported(api, meatballs, anna):  # noqa: F811
    usual = save(api, recipe_id=meatballs, count=1).json()["id"]
    api.delete(f"/api/recipes/favorites/{meatballs}")
    [meal] = listed(api)
    assert meal["recipe"]["missing"] is True
    assert meal["recipe"]["title"] == "Тефтели"
    assert meal["calories"] is None
    assert eat(api, usual, anna, count=1).status_code == 409


def test_a_corrected_recipe_changes_the_usual_meal(api, meatballs):
    save(api, recipe_id=meatballs, count=1)
    api.put(f"/api/recipes/favorites/{meatballs}/servings", json={"servings": 8})
    assert listed(api)[0]["calories"] == 100 + 180 + 15


def test_removing_a_product_keeps_the_calories(api):
    product = add(api, name="Рис из пачки", kcal=350, per_g=100, words=[]).json()
    save(api, "Плов", [{**RICE, "name": "Рис из пачки", "grams": 100}])
    api.delete(f"/api/products/{product['id']}")
    assert listed(api)[0]["calories"] == 350


def test_earlier_meals_do_not_repeat_the_usual_ones(api, anna):  # noqa: F811
    for title in ("Рис", "Салат"):
        body = {"meal": "lunch", "title": title, "items": [RICE]}
        api.post(f"/api/diary/{anna}/{DAY}", json=body)
    save(api, "рис", [RICE])
    offered = choices(api, anna)
    assert [meal["title"] for meal in offered["meals"]] == ["Салат"]
    assert [meal["title"] for meal in offered["usual"]] == ["рис"]


def test_a_usual_meal_can_be_removed(api):
    usual = save(api).json()["id"]
    assert api.delete(f"{USUAL}/{usual}").status_code == 200
    assert listed(api) == []
    assert api.delete(f"{USUAL}/{usual}").status_code == 404
