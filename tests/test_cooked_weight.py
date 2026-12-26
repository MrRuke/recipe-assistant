"""How much to put on each plate: the estimated or weighed cooked dish."""

import json
from types import SimpleNamespace

import pytest

from app import database
from app.nutrition import adapt_recipe, with_estimated_weight

R = "/api/recipes/favorites"
INGREDIENTS = [("Говядина", "800 г"), ("Лук", "200 г"), ("Соль", "по вкусу")]


class FakeGemini:
    """Values every food at 100 kcal per 100 g, and weighs every dish as told."""

    def __init__(self):
        self.models = self
        self.weight = 700
        self.weighed = []
        self.on_weigh = None

    def generate_content(self, model, contents, config):
        if config.response_schema["type"] == "object":
            self.weighed.append(contents)
            if self.on_weigh:
                self.on_weigh()
            return SimpleNamespace(text=json.dumps({"cooked_weight_g": self.weight}))
        asked = json.loads(contents[contents.index("[") :])
        values = {"kcal": 100, "protein_g": 10, "fat_g": 5, "carbs_g": 1}
        answer = [
            {"n": a["n"], "id": None, "grams": 0, "search": "zzz", **values}
            for a in asked
        ]
        return SimpleNamespace(text=json.dumps(answer))


@pytest.fixture
def gemini(monkeypatch):
    fake = FakeGemini()
    monkeypatch.setattr("app.ai_service.client", fake)
    return fake


@pytest.fixture
def people(api):
    with database.sqlite_conn as conn:
        conn.execute("DELETE FROM foods")
        conn.execute("DELETE FROM household_members")
    return [
        api.post(
            "/api/household/members", json={"name": name, "own_daily_kcal": 2000}
        ).json()["id"]
        for name in ("Anna", "Boris")
    ]


def form(ingredients=INGREDIENTS, **changes):
    rows = [{"name": name, "amount": amount} for name, amount in ingredients]
    return {"title": "Рагу", "servings": 6, "ingredients": rows, **changes}


@pytest.fixture
def stew(api, gemini, people):
    """A counted dish of 1000 g raw, 1000 kcal and 6 portions."""
    recipe = api.post("/api/recipes/own", json=form(notes="Для Анны")).json()["id"]
    assert api.post(f"{R}/{recipe}/nutrition").status_code == 200
    return f"{R}/{recipe}"


def shared(api, stew, people, *counts):
    params = {"member_ids": people, "meal": "dinner", "counts": counts or [2, 1]}
    return api.get(f"{stew}/portions", params=params).json()


def weight(answer):
    recipe = answer.json()["recipe_data"]
    return recipe.get("cooked_weight_g"), recipe.get("cooked_weight_source")


def test_counting_the_calories_also_estimates_the_grams(api, gemini, stew, people):
    result = shared(api, stew, people)
    # 700 g for 6 portions: 233 and 117 g, rounded because it is a guess.
    assert [p["grams"] for p in result["portions"]] == [230, 120]
    assert result["leftover"]["grams"] == 350
    assert result["cooked"] == {"grams": 700, "estimated": True}
    [prompt] = gemini.weighed
    assert "Говядина" in prompt
    assert "Анн" not in prompt


def test_a_weighed_dish_is_exact_and_remembered(api, gemini, stew, people):
    assert weight(api.put(f"{stew}/cooked-weight", json={"grams": 750})) == (750, "own")
    result = shared(api, stew, people)
    assert [p["grams"] for p in result["portions"]] == [250, 125]
    assert result["cooked"] == {"grams": 750, "estimated": False}
    # Neither counting again nor asking for an estimate replaces it.
    assert weight(api.post(f"{stew}/nutrition")) == (750, "own")
    assert weight(api.post(f"{stew}/cooked-weight")) == (750, "own")
    assert len(gemini.weighed) == 1


@pytest.mark.parametrize("grams", [0, -5, 60_000])
def test_an_impossible_weight_is_refused(api, stew, grams):
    answer = api.put(f"{stew}/cooked-weight", json={"grams": grams})
    assert answer.status_code == 422


@pytest.mark.parametrize("guess", [100, 9000, 0, None, "many"])
def test_an_absurd_estimate_is_not_used(api, gemini, people, guess):
    gemini.weight = guess
    recipe = api.post("/api/recipes/own", json=form()).json()["id"]
    answer = api.post(f"{R}/{recipe}/nutrition")
    assert answer.json()["nutrition"]["macros"]["calories"] == 1000
    assert weight(answer) == (None, None)
    result = shared(api, f"{R}/{recipe}", people)
    assert result["cooked"] is None
    assert result["portions"][0]["grams"] is None
    assert api.post(f"{R}/{recipe}/cooked-weight").status_code == 500


def test_an_estimate_can_be_asked_for_later(api, gemini, people):
    gemini.weight = None
    recipe = api.post("/api/recipes/own", json=form()).json()["id"]
    assert api.post(f"{R}/{recipe}/cooked-weight").status_code == 409
    api.post(f"{R}/{recipe}/nutrition")
    gemini.weight = 700
    assert weight(api.post(f"{R}/{recipe}/cooked-weight")) == (700, "ai")


def test_a_different_dish_loses_its_weight(api, stew):
    kept = api.put(stew, json=form(title="Рагу по-нашему", servings=5))
    assert weight(kept) == (700, "ai")
    more = [("Говядина", "900 г"), *INGREDIENTS[1:]]
    assert weight(api.put(stew, json=form(more))) == (None, None)


def test_an_estimate_for_an_edited_recipe_is_dropped(api, gemini, stew):
    api.put(stew, json=form([("Говядина", "1 кг")]))
    gemini.on_weigh = lambda: api.put(stew, json=form([("Говядина", "2 кг")]))
    assert weight(api.post(f"{stew}/nutrition")) == (None, None)


def test_corrected_grams_scale_an_estimate_only(api, stew):
    change = {"index": 0, "name": "Говядина", "grams": 1800}
    assert weight(api.put(f"{stew}/grams", json=change)) == (1400, "ai")
    api.put(f"{stew}/cooked-weight", json={"grams": 750})
    change["grams"] = 800
    assert weight(api.put(f"{stew}/grams", json=change)) == (750, "own")


def test_an_adapted_dish_is_an_estimate_again():
    recipe = {
        "title": "Рагу",
        "ingredients": [],
        "cooked_weight_g": 750,
        "cooked_weight_source": "own",
    }
    adapted = adapt_recipe(recipe, 2)
    assert adapted["cooked_weight_g"] == 1500
    assert adapted["cooked_weight_source"] == "ai"


def test_soup_may_weigh_more_than_its_ingredients():
    recipe = {"ingredients": [{"name": "Рис", "amount": "100 г", "grams": 100}]}
    assert with_estimated_weight(recipe, 300)["cooked_weight_g"] == 300
