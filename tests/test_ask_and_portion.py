"""Asking for a recipe returns it counted, scaled and shared. Gemini is faked."""

import json
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

import pytest

from app import database

API = "/api/recipes"
WRITTEN = {
    "title": "Рыба с рисом",
    "description": "Ужин",
    "macros": {"calories": 999, "protein_g": 1, "fat_g": 1, "carbs_g": 1},
    "prep_time_minutes": 30,
    "ingredients": [
        {"name": "Рыба", "amount": "300 г"},
        {"name": "Рис", "amount": "100 г"},
        {"name": "Соль", "amount": "по вкусу"},
    ],
    "steps": ["Сварить рис"],
    "substitutions": [],
    "cooked_weight_g": 600,
}


class FakeGemini:
    """Writes WRITTEN, and values every food at 200 kcal per 100 g."""

    def __init__(self, counting_fails=False):
        self.models = self
        self.counting_fails = counting_fails
        self.recipe_prompts = []

    def generate_content(self, model, contents, config):
        if config.response_schema["type"] == "object":
            self.recipe_prompts.append(contents)
            return SimpleNamespace(text=json.dumps(WRITTEN))
        if self.counting_fails:
            raise RuntimeError("overloaded")
        asked = json.loads(contents[contents.index("[") :])
        if "options" in asked[0]:
            answer = [{"n": a["n"], "id": None} for a in asked]
        else:
            values = {"kcal": 200, "protein_g": 10, "fat_g": 5, "carbs_g": 1}
            answer = [
                {"n": a["n"], "grams": 0, "search": "zzz", **values} for a in asked
            ]
        return SimpleNamespace(text=json.dumps(answer))


@pytest.fixture
def people(api):
    with database.sqlite_conn as conn:
        conn.execute("DELETE FROM foods")
        conn.execute("DELETE FROM household_members")
    return [
        api.post(
            "/api/household/members", json={"name": name, "own_daily_kcal": kcal}
        ).json()["id"]
        for name, kcal in (("Anna", 1000), ("Boris", 2000))
    ]


@pytest.fixture
def gemini(monkeypatch):
    def use(**kwargs):
        fake = FakeGemini(**kwargs)
        monkeypatch.setattr("app.ai_service.client", fake)
        return fake

    return use


def ask(api, query="рыба", **choice):
    return api.post(f"{API}/generate", json={"query": query, **choice})


def test_recipe_is_counted_scaled_and_shared(api, people, gemini):
    gemini()
    answer = ask(api, member_ids=people, meal="dinner").json()

    # 400 g at 200 kcal is 800 kcal; dinner for both is 350 + 700.
    recipe = answer["recipe_data"]
    assert [row["amount"] for row in recipe["ingredients"]] == [
        "394 г",
        "131 г",
        "по вкусу",
    ]
    assert (recipe["servings"], recipe["adapted"]) == (2, "dinner")
    assert answer["nutrition"]["macros"]["calories"] == 1050
    assert [
        (p["name"], p["macros"]["calories"]) for p in answer["portions"]["portions"]
    ] == [("Anna", 350), ("Boris", 700)]
    assert answer["portions"]["leftover"] is None
    # 600 g, made 1050/800 times larger.
    assert answer["portions"]["cooked"] == {"grams": 788, "estimated": True}
    assert [p["grams"] for p in answer["portions"]["portions"]] == [260, 530]
    assert recipe["cooked_weight_source"] == "ai"
    assert api.get(f"{API}/favorites").json() == {"favorites": []}


def test_gemini_gets_one_total_and_nothing_personal(api, people, gemini):
    fake = gemini()
    ask(api, member_ids=people, meal="dinner")
    [prompt] = fake.recipe_prompts
    assert "1050 kcal" in prompt
    assert "2 people" in prompt
    for private in ("Anna", "Boris", "350", "700"):
        assert private not in prompt


@pytest.mark.parametrize("query", ["рыба до 400 ккал", "fish under 400kcal", "400 cal"])
def test_calories_in_the_request_win(api, people, gemini, query):
    fake = gemini()
    answer = ask(api, query, member_ids=people, meal="dinner").json()
    assert "1050" not in fake.recipe_prompts[0]
    assert answer["recipe_data"]["ingredients"][0]["amount"] == "300 г"
    assert answer["nutrition"]["macros"]["calories"] == 800
    assert len(answer["portions"]["portions"]) == 2


def test_works_without_people(api, people, gemini):
    gemini()
    answer = ask(api).json()
    assert answer["recipe_data"]["ingredients"][0]["amount"] == "300 г"
    assert answer["nutrition"]["macros"]["calories"] == 800
    assert answer["portions"] is None


def test_recipe_survives_when_counting_fails(api, people, gemini):
    gemini(counting_fails=True)
    response = ask(api, member_ids=people, meal="dinner")
    assert response.status_code == 200
    answer = response.json()
    assert answer["recipe_data"]["title"] == "Рыба с рисом"
    assert answer["recipe_data"]["macros"]["calories"] == 999
    assert (answer["nutrition"], answer["portions"]) == (None, None)


def test_unknown_person_costs_nothing(api, people, gemini):
    fake = gemini()
    assert ask(api, member_ids=[999999], meal="dinner").status_code == 404
    assert fake.recipe_prompts == []


def test_a_change_is_counted_and_scaled_again(api, people, gemini):
    fake = gemini()
    first = ask(api, member_ids=people, meal="dinner").json()["recipe_data"]
    body = {
        "current_recipe": first,
        "refinement": "без лука",
        "query": "рыба",
        "member_ids": people,
        "meal": "lunch",
    }
    changed = api.post(f"{API}/refine", json=body).json()
    assert changed["nutrition"]["macros"]["calories"] == pytest.approx(900, abs=2)
    assert changed["recipe_data"]["adapted"] == "lunch"
    assert "без лука" in fake.recipe_prompts[1]
    assert "grams_source" not in fake.recipe_prompts[1]


def test_calories_from_the_first_request_still_win_after_a_change(api, people, gemini):
    gemini()
    body = {
        "current_recipe": WRITTEN,
        "refinement": "без лука",
        "query": "рыба до 400 ккал",
        "member_ids": people,
        "meal": "dinner",
    }
    changed = api.post(f"{API}/refine", json=body).json()
    assert changed["nutrition"]["macros"]["calories"] == 800


def test_saving_keeps_the_calculation(api, people, gemini):
    gemini()
    answer = ask(api, member_ids=people, meal="dinner").json()
    body = {"original_query": "рыба", "recipe_data": answer["recipe_data"]}
    saved = api.post(f"{API}/save", json=body).json()
    assert saved["nutrition"] == answer["nutrition"]
    assert api.get(f"{API}/favorites").json()["favorites"] == [saved]


def test_grams_written_as_a_word_are_grams(api, people, gemini, monkeypatch):
    gemini()
    rows = [
        {"name": "Рыба", "amount": "300 граммов"},
        {"name": "Рис", "amount": "100 грамм"},
        {"name": "Fish", "amount": "100 grams"},
    ]
    monkeypatch.setitem(WRITTEN, "ingredients", rows)
    recipe = ask(api, member_ids=people, meal="dinner").json()["recipe_data"]
    assert [row["amount"] for row in recipe["ingredients"]] == [
        "315 г",
        "105 г",
        "105 г",
    ]


def test_people_can_be_read_from_several_threads(people):
    """Slow routes run in threads, and all of them share one connection."""
    from app.routers.household import load_members

    with ThreadPoolExecutor(8) as pool:
        answers = list(pool.map(lambda _: load_members(), range(3000)))
    assert {tuple(m["id"] for m in members) for members in answers} == {tuple(people)}
