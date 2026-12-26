import json
from types import SimpleNamespace

import pytest

BASE = "/api/recipes"

AI_RECIPE = {
    "title": "Salmon soup",
    "description": "A soup",
    "macros": {"calories": 341, "protein_g": 26, "fat_g": 21, "carbs_g": 11},
    "prep_time_minutes": 40,
    "ingredients": [{"name": "Salmon", "amount": "200g"}],
    "steps": ["Boil"],
    "substitutions": ["Trout"],
}


def form(**changes):
    return {
        "title": "Chicken in cream",
        "servings": 2,
        "prep_time_minutes": 30,
        "ingredients": [{"name": "Chicken", "amount": "400 g"}],
        "steps": ["Fry the chicken"],
        "notes": "Less salt",
        **changes,
    }


def favorites(api):
    return api.get(f"{BASE}/favorites").json()["favorites"]


@pytest.fixture
def ai_favorite(api):
    api.post(f"{BASE}/save", json={"original_query": "soup", "recipe_data": AI_RECIPE})
    return favorites(api)[0]


def edit(api, favorite, **changes):
    recipe = favorite["recipe_data"]
    body = form(
        title=recipe["title"],
        servings=None,
        prep_time_minutes=recipe["prep_time_minutes"],
        ingredients=recipe["ingredients"],
        steps=recipe["steps"],
        notes="",
    )
    return api.put(f"{BASE}/favorites/{favorite['id']}", json={**body, **changes})


def test_own_recipe_is_saved_and_listed(api):
    response = api.post(f"{BASE}/own", json=form())

    assert response.status_code == 200
    [saved] = favorites(api)
    assert response.json() == saved
    assert saved["recipe_data"] == {
        **form(),
        "source": "own",
        "description": "",
        "macros": None,
        "substitutions": [],
    }


def test_name_and_one_ingredient_are_enough(api):
    body = {"title": "Eggs", "ingredients": [{"name": "Egg"}]}
    recipe = api.post(f"{BASE}/own", json=body).json()["recipe_data"]

    assert recipe["ingredients"] == [{"name": "Egg", "amount": ""}]
    assert recipe["servings"] is None
    assert recipe["prep_time_minutes"] is None
    assert recipe["steps"] == []


@pytest.mark.parametrize(
    "changes",
    [
        {"title": "   "},
        {"ingredients": []},
        {"ingredients": [{"name": " ", "amount": "400 g"}]},
        {"servings": 0},
        {"prep_time_minutes": -5},
    ],
)
def test_incomplete_recipe_is_rejected(api, changes):
    assert api.post(f"{BASE}/own", json=form(**changes)).status_code == 422
    assert favorites(api) == []


def test_browser_cannot_set_calories_or_source(api):
    body = form(macros={"calories": 1}, source="ai")
    recipe = api.post(f"{BASE}/own", json=body).json()["recipe_data"]
    assert recipe["macros"] is None
    assert recipe["source"] == "own"


def test_editing_own_recipe_keeps_it_own(api):
    saved = api.post(f"{BASE}/own", json=form()).json()
    response = edit(api, saved, title="Chicken pie")

    assert response.status_code == 200
    [after] = favorites(api)
    assert response.json() == after
    assert after["id"] == saved["id"]
    assert after["recipe_data"]["title"] == "Chicken pie"
    assert after["recipe_data"]["source"] == "own"


def test_editing_ai_recipe_keeps_what_the_form_does_not_show(api, ai_favorite):
    after = edit(api, ai_favorite, title="Our soup", notes="Tasty").json()

    assert after["original_query"] == "soup"
    assert after["created_at"] == ai_favorite["created_at"]
    assert after["recipe_data"] == {
        **AI_RECIPE,
        "title": "Our soup",
        "notes": "Tasty",
        "servings": None,
    }


@pytest.mark.parametrize(
    "ingredients",
    [
        [{"name": "Salmon", "amount": "300g"}],
        [{"name": "Salmon", "amount": "200g"}, {"name": "Cream", "amount": "50 ml"}],
    ],
)
def test_changing_ingredients_removes_ai_calories(api, ai_favorite, ingredients):
    after = edit(api, ai_favorite, ingredients=ingredients).json()
    assert after["recipe_data"]["macros"] is None


def test_editing_a_missing_recipe_is_404(api):
    assert api.put(f"{BASE}/favorites/999", json=form()).status_code == 404


class FakeGemini:
    def __init__(self, answer):
        self.models = self
        self.answer = answer
        self.prompt = ""

    def generate_content(self, model, contents, config):
        self.prompt = contents
        if isinstance(self.answer, Exception):
            raise self.answer
        return SimpleNamespace(text=json.dumps(self.answer))


def test_rough_text_is_sorted_without_saving(api, monkeypatch):
    gemini = FakeGemini(
        {
            "title": " Chicken ",
            "servings": 0,
            "prep_time_minutes": 30,
            "ingredients": [
                {"name": "Chicken", "amount": "400 g"},
                {"name": "Cream"},
                {"name": "", "amount": ""},
            ],
            "steps": ["Fry", " "],
        }
    )
    monkeypatch.setattr("app.ai_service.client", gemini)

    response = api.post(f"{BASE}/parse", json={"text": "fried 400g chicken"})

    assert response.json() == {
        "title": "Chicken",
        "servings": None,
        "prep_time_minutes": 30,
        "ingredients": [
            {"name": "Chicken", "amount": "400 g"},
            {"name": "Cream", "amount": ""},
        ],
        "steps": ["Fry"],
        "notes": "",
    }
    assert "fried 400g chicken" in gemini.prompt
    assert favorites(api) == []


def test_blank_or_huge_text_never_reaches_ai(api, monkeypatch):
    gemini = FakeGemini({})
    monkeypatch.setattr("app.ai_service.client", gemini)
    for text in ["  ", "x" * 10_001]:
        assert api.post(f"{BASE}/parse", json={"text": text}).status_code == 422
    assert gemini.prompt == ""


def test_ai_failure_is_reported(api, monkeypatch):
    monkeypatch.setattr("app.ai_service.client", FakeGemini(RuntimeError("quota")))
    assert api.post(f"{BASE}/parse", json={"text": "soup"}).status_code == 500
