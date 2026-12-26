"""The household's own products. Gemini is faked: every food has 200 kcal per 100 g."""

import json
from types import SimpleNamespace

import pytest

from app import database
from test_ask_and_portion import WRITTEN

PRODUCTS = "/api/products"
DAY = "2026-12-26"


class FakeGemini:
    def __init__(self):
        self.models = self
        self.foods = []
        self.prompts = []
        self.lookups = 0
        self.fails = False

    def generate_content(self, model, contents, config):
        if config.response_schema["type"] == "object":
            prompt = contents if isinstance(contents, str) else contents[0]
            self.prompts.append(prompt)
            if "foods" in config.response_schema["properties"]:
                answer = {"title": "Обед", "foods": self.foods}
            else:
                answer = WRITTEN
            return SimpleNamespace(text=json.dumps(answer))
        if self.fails:
            raise RuntimeError("overloaded")
        self.lookups += 1
        asked = json.loads(contents[contents.index("[") :])
        if "options" in asked[0]:
            answer = [{"n": a["n"], "id": None} for a in asked]
        else:
            values = {"kcal": 200, "protein_g": 10, "fat_g": 5, "carbs_g": 1}
            answer = [
                {"n": a["n"], "grams": 10, "search": "zzz", **values} for a in asked
            ]
        return SimpleNamespace(text=json.dumps(answer))


@pytest.fixture
def gemini(api, monkeypatch):
    with database.sqlite_conn as conn:
        for table in ("foods", "products", "diary_entries", "household_members"):
            conn.execute(f"DELETE FROM {table}")
    fake = FakeGemini()
    monkeypatch.setattr("app.ai_service.client", fake)
    return fake


@pytest.fixture
def anna(api, gemini):
    person = {"name": "Anna", "own_daily_kcal": 2000}
    return api.post("/api/household/members", json=person).json()["id"]


def add(api, name="Лёгкий сыр 35%", kcal=132, per_g=50, words=("сыр",), **more):
    form = {"name": name, "kcal": kcal, "per_g": per_g, "words": list(words), **more}
    return api.post(PRODUCTS, json=form)


def macros(**changes):
    return {"protein_g": 15, "fat_g": 8, "carbs_g": 1, **changes}


def cook(api, *names):
    rows = [{"name": name, "amount": "100 г"} for name in names]
    form = {"title": "Блюдо", "ingredients": rows, "steps": []}
    saved = api.post("/api/recipes/own", json=form).json()
    counted = api.post(f"/api/recipes/favorites/{saved['id']}/nutrition").json()
    return counted["nutrition"]["items"]


def eat(api, anna, name="Сыр", grams=100, **more):
    meal = {"meal": "lunch", "title": "Обед"}
    meal["items"] = [{"name": name, "grams": grams, **more}]
    return api.post(f"/api/diary/{anna}/{DAY}", json=meal)


def read(api, text):
    return api.post("/api/diary/read", json={"text": text}).json()["items"]


def eaten(api, anna):
    return api.get(f"/api/diary/{anna}/{DAY}").json()["macros"]["calories"]


def found(name="Сыр Reibekäse", grams=40, kcal=None, kcal_grams=None):
    return {
        "name": name,
        "grams": grams,
        "stated": True,
        "kcal": kcal,
        "kcal_grams": kcal_grams,
    }


def test_label_for_any_weight_is_kept_per_100_g(api, gemini):
    product = add(api, **macros()).json()
    assert (product["kcal"], product["protein_g"]) == (264, 30)
    assert product["macros_source"] == "own"
    assert gemini.lookups == 0
    assert api.get(PRODUCTS).json()["products"] == [product]


def test_missing_macros_are_estimated_and_scaled(api, gemini):
    product = add(api, kcal=100, per_g=100, fat_g=1).json()
    assert (product["protein_g"], product["fat_g"], product["carbs_g"]) == (5, 1, 0.5)
    assert product["macros_source"] == "ai"


def test_product_is_saved_without_macros_when_ai_fails(api, gemini):
    gemini.fails = True
    product = add(api).json()
    assert (product["kcal"], product["macros_source"]) == (264, None)


def test_impossible_or_repeated_products_are_refused(api, gemini):
    assert add(api, kcal=500, per_g=50).status_code == 422
    assert add(api, **macros(fat_g=60)).status_code == 422
    assert add(api, name=" ").status_code == 422
    assert add(api).status_code == 200
    assert add(api, name="лёгкий сыр 35 %").status_code == 409


def test_recipes_with_the_word_use_the_product(api, gemini):
    add(api)
    items = cook(api, "Тёртый сыр", "Лёгкий сыр 35%", "Сыр пармезан")
    assert [item["kcal"] for item in items] == [264, 264, 200]
    assert items[0]["food"]["name"] == "Лёгкий сыр 35%"
    assert [item["food"]["source"] for item in items] == ["product", "product", "ai"]


def test_the_latest_choice_of_the_household_wins(api, gemini):
    correction = {"name": "Сыр", "kcal": 400, **macros()}
    api.put("/api/foods", json=correction)
    add(api)
    assert cook(api, "Сыр")[0]["kcal"] == 264
    assert api.put("/api/foods", json=correction).json()["kcal"] == 400
    assert cook(api, "Сыр")[0]["kcal"] == 400


def test_correcting_a_product_changes_it(api, gemini):
    add(api)
    correction = {"name": "Лёгкий сыр 35%", "kcal": 250, **macros()}
    assert api.put("/api/foods", json=correction).json()["source"] == "product"
    [product] = api.get(PRODUCTS).json()["products"]
    assert (product["kcal"], product["words"]) == (250, ["сыр"])


def test_a_word_moves_to_the_product_that_got_it_last(api, gemini):
    add(api)
    add(api, name="Гауда", kcal=350, per_g=100, words=["Сыр", "сыра"])
    products = {p["name"]: p["words"] for p in api.get(PRODUCTS).json()["products"]}
    assert products == {"Гауда": ["Сыр"], "Лёгкий сыр 35%": []}
    assert cook(api, "сыр")[0]["kcal"] == 350


def test_product_can_be_changed(api, gemini):
    product = add(api).json()
    url = f"{PRODUCTS}/{product['id']}"
    form = {"name": "Сыр лёгкий", "kcal": 270, "per_g": 100, "words": []}
    changed = api.put(url, json=form).json()
    assert changed["name"] == "Сыр лёгкий"
    assert (changed["kcal"], changed["words"]) == (270, [])
    assert api.put(f"{PRODUCTS}/999", json=form).status_code == 404


def test_removed_product_leaves_the_diary_as_it_was(api, gemini, anna):
    product = add(api).json()
    assert eat(api, anna).status_code == 200
    assert eaten(api, anna) == 264
    assert api.delete(f"{PRODUCTS}/{product['id']}").status_code == 200
    assert eaten(api, anna) == 264
    assert api.delete(f"{PRODUCTS}/{product['id']}").status_code == 404


def test_taking_a_word_away_leaves_the_diary_as_it_was(api, gemini, anna):
    product = add(api).json()
    eat(api, anna)
    form = {"name": product["name"], "kcal": 264, "words": []}
    api.put(f"{PRODUCTS}/{product['id']}", json=form)
    assert eaten(api, anna) == 264


def test_label_in_an_ingredient_name_is_used(api, gemini):
    [item] = cook(api, "тортилья Palapa (289kcal / 100g)")
    assert (item["kcal"], item["food"]["source"]) == (289, "label")
    assert item["food"]["protein_g"] == 14.5


def test_own_correction_beats_the_label_in_a_name(api, gemini):
    name = "тортилья (289kcal / 100g)"
    api.put("/api/foods", json={"name": name, "kcal": 300, **macros()})
    assert cook(api, name)[0]["kcal"] == 300


def test_label_written_in_the_diary_becomes_a_product(api, gemini):
    gemini.foods = [found(kcal=132, kcal_grams=50)]
    [item] = read(api, "40 г сыра Reibekäse, 132 ккал на 50 г")
    assert (item["kcal"], item["food"]["source"]) == (106, "product")
    [product] = api.get(PRODUCTS).json()["products"]
    assert (product["name"], product["kcal"]) == ("Сыр Reibekäse", 264)
    gemini.foods = [found(kcal=130, kcal_grams=50)]
    read(api, "сыр Reibekäse 130 ккал на 50 г")
    [product] = api.get(PRODUCTS).json()["products"]
    assert product["kcal"] == 260


def test_a_label_never_changes_a_product_that_was_not_named(api, gemini):
    add(api)
    gemini.foods = [found("Лёгкий сыр 35%", 50, kcal=300, kcal_grams=100)]
    [item] = read(api, "50 г сыра Reibekäse, 300 ккал на 100 г")
    assert item["kcal"] == 150
    [product] = api.get(PRODUCTS).json()["products"]
    assert product["kcal"] == 264


def test_calories_of_the_whole_food_hold_for_this_meal_only(api, gemini, anna):
    gemini.foods = [found("Пицца", 400, kcal=1000)]
    [item] = read(api, "пицца, 1000 ккал")
    assert item["kcal"] == 1000
    assert api.get(PRODUCTS).json()["products"] == []
    entry = eat(api, anna, "Пицца", 400, values=item["values"]).json()
    assert entry["macros"]["calories"] == 1000
    [choice] = api.get(f"/api/diary/{anna}/choices").json()["meals"]
    assert choice["items"][0]["values"] == item["values"]
    assert cook(api, "Пицца")[0]["kcal"] == 200


def test_calories_nobody_wrote_are_not_believed(api, gemini):
    gemini.foods = [found(kcal=132, kcal_grams=50)]
    [item] = read(api, "40 г сыра Reibekäse")
    assert item["kcal"] == 80


def test_gemini_gets_only_the_names_of_products(api, gemini, anna):
    add(api, words=["чеддер"])
    gemini.foods = [found()]
    read(api, "сыр")
    api.post("/api/recipes/generate", json={"query": "паста", "member_ids": [anna]})
    changes = {"query": "паста", "current_recipe": WRITTEN, "refinement": "острее"}
    api.post("/api/recipes/refine", json=changes)
    assert len(gemini.prompts) == 3
    for prompt in gemini.prompts:
        assert "Лёгкий сыр 35%" in prompt
        assert "264" not in prompt and "чеддер" not in prompt


def test_without_products_the_prompts_do_not_mention_them(api, gemini):
    api.post("/api/recipes/generate", json={"query": "паста"})
    assert "PRODUCTS" not in gemini.prompts[0]
