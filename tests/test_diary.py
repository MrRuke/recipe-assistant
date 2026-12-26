"""The food diary. Gemini is faked."""

import base64
import json
from types import SimpleNamespace

import pytest

from app import database

DIARY = "/api/diary"
DAY = "2026-12-26"
PHOTO = base64.b64encode(b"\xff\xd8\xff fake jpeg").decode()
MEAL = {
    "meal": "lunch",
    "title": "Обед",
    "items": [
        {"name": "Гречка варёная", "grams": 200, "grams_source": "amount"},
        {"name": "Курица жареная", "grams": 100, "grams_source": "ai"},
    ],
}


class FakeGemini:
    """Reads every meal as `foods`, and values every food at 200 kcal per 100 g."""

    def __init__(self, foods):
        self.models = self
        self.foods = foods
        self.read = []

    def generate_content(self, model, contents, config):
        if config.response_schema["type"] == "object":
            self.read.append(contents)
            return SimpleNamespace(
                text=json.dumps({"title": "Обед", "foods": self.foods})
            )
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
def gemini(monkeypatch):
    fake = FakeGemini(
        [
            {"name": "Гречка варёная", "grams": 200, "stated": True},
            {"name": "Курица жареная", "grams": 120, "stated": False},
            {"name": "Соль", "grams": 0, "stated": False},
        ]
    )
    monkeypatch.setattr("app.ai_service.client", fake)
    return fake


@pytest.fixture
def anna(api):
    with database.sqlite_conn as conn:
        for table in ("foods", "household_members", "diary_entries"):
            conn.execute(f"DELETE FROM {table}")
    for name in ("Гречка варёная", "Курица жареная"):
        values = {"kcal": 200, "protein_g": 10, "fat_g": 5, "carbs_g": 1}
        api.put("/api/foods", json={"name": name, **values})
    return add_person(api, "Anna")


def add_person(api, name, kcal=2000):
    person = {"name": name, "own_daily_kcal": kcal}
    return api.post("/api/household/members", json=person).json()["id"]


def read_day(api, member, day=DAY):
    return api.get(f"{DIARY}/{member}/{day}").json()


def add(api, member, day=DAY, **changes):
    return api.post(f"{DIARY}/{member}/{day}", json={**MEAL, **changes})


def test_text_becomes_foods_with_calories_and_saves_nothing(api, anna, gemini):
    answer = api.post(f"{DIARY}/read", json={"text": "гречка 200 г и курица"}).json()
    assert answer["title"] == "Обед"
    assert [
        (i["name"], i["grams"], i["grams_source"], i["kcal"]) for i in answer["items"]
    ] == [("Гречка варёная", 200, "amount", 400), ("Курица жареная", 120, "ai", 240)]
    assert "гречка 200 г и курица" in gemini.read[0][0]
    assert read_day(api, anna)["entries"] == []


def test_new_foods_are_looked_up(api, anna, gemini):
    gemini.foods = [{"name": "Сырник", "grams": 50, "stated": False}]
    [item] = api.post(f"{DIARY}/read", json={"text": "сырник"}).json()["items"]
    assert (item["kcal"], item["food"]["source"]) == (100, "ai")


def test_photo_is_sent_as_a_picture(api, anna, gemini):
    response = api.post(f"{DIARY}/read", json={"photo": PHOTO, "language": "ru"})
    assert response.status_code == 200
    prompt, picture = gemini.read[0]
    assert "Russian" in prompt
    assert picture.inline_data.mime_type == "image/jpeg"
    assert picture.inline_data.data == b"\xff\xd8\xff fake jpeg"


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"text": "  "},
        {"photo": "not base64!"},
        {"photo": base64.b64encode(b"<svg>").decode()},
        {"text": "x" * 2001},
    ],
)
def test_nothing_useful_costs_nothing(api, anna, gemini, body):
    assert api.post(f"{DIARY}/read", json=body).status_code == 422
    assert gemini.read == []


def test_no_food_found(api, anna, gemini):
    gemini.foods = []
    answer = api.post(f"{DIARY}/read", json={"text": "стол"}).json()
    assert answer["items"] == []


def test_a_day_adds_up(api, anna):
    assert add(api, anna).status_code == 200
    add(api, anna, meal="snack", title="Гречка", items=MEAL["items"][:1])
    day = read_day(api, anna)
    assert [(e["title"], e["macros"]["calories"]) for e in day["entries"]] == [
        ("Обед", 600),
        ("Гречка", 400),
    ]
    assert day["macros"] == {
        "calories": 1000,
        "protein_g": 50,
        "fat_g": 25,
        "carbs_g": 5,
    }
    assert day["target_kcal"] == 2000


def test_meals_follow_the_order_of_the_day(api, anna):
    for meal in ("dinner", "breakfast", "snack", "lunch"):
        add(api, anna, meal=meal)
    assert [e["meal"] for e in read_day(api, anna)["entries"]] == [
        "breakfast",
        "lunch",
        "dinner",
        "snack",
    ]


def test_days_and_people_are_separate(api, anna):
    boris = add_person(api, "Boris")
    add(api, anna)
    assert read_day(api, boris)["entries"] == []
    assert read_day(api, anna, "2026-12-25")["entries"] == []


def test_week_ends_on_the_day_and_marks_empty_days(api, anna):
    add(api, anna)
    add(api, anna, day="2026-12-24")
    add(api, anna, day="2026-12-19")  # eight days back
    week = read_day(api, anna)["week"]
    assert [d["day"][-2:] for d in week] == ["20", "21", "22", "23", "24", "25", "26"]
    assert [d["calories"] for d in week] == [None, None, None, None, 600, None, 600]


def test_a_meal_can_be_changed_and_removed(api, anna):
    entry = add(api, anna).json()
    url = f"{DIARY}/entries/{entry['id']}"
    changed = {**MEAL, "meal": "dinner", "items": MEAL["items"][:1]}
    assert api.put(url, json=changed).json()["macros"]["calories"] == 400
    assert read_day(api, anna)["entries"][0]["meal"] == "dinner"
    assert api.delete(url).status_code == 200
    assert read_day(api, anna)["entries"] == []
    assert api.put(url, json=changed).status_code == 404
    assert api.delete(url).status_code == 404


def test_a_corrected_food_corrects_the_diary(api, anna):
    add(api, anna)
    values = {"kcal": 100, "protein_g": 4, "fat_g": 1, "carbs_g": 20}
    api.put("/api/foods", json={"name": "Гречка варёная", **values})
    assert read_day(api, anna)["macros"]["calories"] == 400


@pytest.mark.parametrize(
    ("changes", "status"),
    [
        ({"items": []}, 422),
        ({"items": [{**MEAL["items"][0], "grams": 0}]}, 422),
        ({"meal": "brunch"}, 422),
        ({"items": [{**MEAL["items"][0], "name": "Неизвестное"}]}, 409),
    ],
)
def test_only_countable_meals_are_added(api, anna, changes, status):
    assert add(api, anna, **changes).status_code == status
    assert read_day(api, anna)["entries"] == []


def test_unknown_person_or_day(api, anna):
    assert add(api, 999999).status_code == 404
    assert api.get(f"{DIARY}/999999/{DAY}").status_code == 404
    assert api.get(f"{DIARY}/{anna}/yesterday").status_code == 422


def test_removing_a_person_removes_only_their_diary(api, anna):
    boris = add_person(api, "Boris")
    add(api, anna)
    add(api, boris)
    api.delete(f"/api/household/members/{anna}")
    left = database.sqlite_conn.execute("SELECT member_id FROM diary_entries")
    assert left.fetchall() == [(boris,)]


def save_dish(api):
    dish = {
        "title": "Курица с гречкой",
        "ingredients": [
            {"name": n, "amount": f"{g} г", "grams": g, "grams_source": "amount"}
            for n, g in (("Гречка варёная", 500), ("Курица жареная", 550))
        ]
        + [
            {"name": "Соль", "amount": "по вкусу", "grams": 0, "grams_source": "ai"},
            {"name": "Мята", "amount": "", "grams": None, "grams_source": "missing"},
        ],
    }
    body = {"original_query": "", "recipe_data": dish}
    return api.post("/api/recipes/save", json=body).json()["id"]


def test_a_portion_of_a_recipe_is_added_without_ai(api, anna, gemini):
    boris, recipe = add_person(api, "Boris", 4000), save_dish(api)
    body = {"recipe_id": recipe, "member_ids": [anna, boris], "meal": "dinner"}
    # 2100 kcal, exactly dinner for both: 700 + 1400.
    entry = api.post(f"{DIARY}/{anna}/{DAY}/portion", json=body).json()
    assert (entry["title"], entry["meal"]) == ("Курица с гречкой", "dinner")
    assert entry["macros"]["calories"] == pytest.approx(700, abs=1)
    assert [i["name"] for i in entry["items"]] == ["Гречка варёная", "Курица жареная"]
    api.delete(f"/api/recipes/favorites/{recipe}")
    assert len(read_day(api, anna)["entries"]) == 1
    assert gemini.read == []


def test_only_an_eater_gets_a_portion(api, anna):
    boris, recipe = add_person(api, "Boris"), save_dish(api)
    body = {"recipe_id": recipe, "member_ids": [boris], "meal": "dinner"}
    assert api.post(f"{DIARY}/{anna}/{DAY}/portion", json=body).status_code == 422


def save_batch(api, servings=10):
    """2100 kcal, so 210 in each of ten portions."""
    recipe = save_dish(api)
    row = api.get("/api/recipes/favorites").json()["favorites"][0]
    data = row["recipe_data"]
    form = {
        "title": data["title"],
        "servings": servings,
        "ingredients": [
            {"name": i["name"], "amount": i["amount"]} for i in data["ingredients"]
        ],
    }
    url = f"/api/recipes/favorites/{recipe}"
    assert api.put(url, json=form).json()["nutrition"]["macros"]["calories"] == 2100
    return recipe


def test_counted_portions_go_to_the_diary(api, anna, gemini):
    recipe = save_batch(api)
    body = {"recipe_id": recipe, "member_ids": [anna], "meal": "dinner", "count": 1.5}
    entry = api.post(f"{DIARY}/{anna}/{DAY}/portion", json=body).json()
    assert entry["macros"]["calories"] == pytest.approx(315, abs=1)


@pytest.mark.parametrize("servings, count, status", [(10, 11, 422), (None, 1, 409)])
def test_impossible_counts_are_refused(api, anna, gemini, servings, count, status):
    recipe = save_batch(api, servings)
    body = {"recipe_id": recipe, "member_ids": [anna], "meal": "dinner", "count": count}
    response = api.post(f"{DIARY}/{anna}/{DAY}/portion", json=body)
    assert response.status_code == status


def test_sharing_by_counted_portions(api, anna, gemini):
    boris, recipe = add_person(api, "Boris", 4000), save_batch(api)
    url = f"/api/recipes/favorites/{recipe}/portions"
    params = {"member_ids": [anna, boris], "meal": "dinner", "counts": [1, 2]}
    api.put(url.replace("portions", "cooked-weight"), json={"grams": 1500})
    shared = api.get(url, params=params).json()
    assert [p["macros"]["calories"] for p in shared["portions"]] == [210, 420]
    assert [p["grams"] for p in shared["portions"]] == [150, 300]
    assert [p["target_kcal"] for p in shared["portions"]] == [700, 1400]
    assert shared["leftover"] == {
        "percent": 70,
        "calories": 1470,
        "grams": 1050,
        "portions": 7,
    }
    assert api.get(url, params={**params, "counts": [1]}).status_code == 422
    assert api.get(url, params={**params, "counts": [5, 6]}).status_code == 422
    fitted = api.get(url, params={"member_ids": [anna], "meal": "dinner"}).json()
    assert fitted["portions"][0]["macros"]["calories"] == 700
    assert fitted["leftover"]["portions"] is None


def test_the_numbers_are_remembered_with_the_recipe(api, anna, gemini):
    recipe = save_batch(api)
    url = f"/api/recipes/favorites/{recipe}"
    for body in ({"5": 0}, {"5": 1000}, {"x": 1}):
        assert api.put(f"{url}/eaten-portions", json=body).status_code == 422
    stored = api.put(f"{url}/eaten-portions", json={str(anna): 2, "5": 0.5}).json()
    assert stored["recipe_data"]["eaten_portions"] == {str(anna): 2, "5": 0.5}
    # Editing keeps them; adapting makes another dish.
    form = {"title": "Другое", "servings": 8, "ingredients": [{"name": "Рис"}]}
    api_url = f"{url}/adapted?member_ids={anna}&meal=dinner"
    assert "eaten_portions" not in api.post(api_url).json()["recipe_data"]
    assert api.put(url, json=form).json()["recipe_data"]["eaten_portions"]


def log_portion(api, member, recipe, count=1, day=DAY):
    body = {"recipe_id": recipe, "member_ids": [member], "meal": "dinner"}
    url = f"{DIARY}/{member}/{day}/portion"
    return api.post(url, json={**body, "count": count})


def read_choices(api, member):
    return api.get(f"{DIARY}/{member}/choices").json()


def test_recipes_to_choose_start_with_the_last_eaten(api, anna, gemini):
    database.sqlite_conn.execute("DELETE FROM saved_recipes")
    boris = add_person(api, "Boris")
    old, new = save_batch(api), save_dish(api)
    assert [r["recipe_id"] for r in read_choices(api, anna)["recipes"]] == [new, old]
    log_portion(api, anna, old, count=2)
    assert read_choices(api, anna)["recipes"][0] == {
        "recipe_id": old,
        "title": "Курица с гречкой",
        "servings": 10,
        "count": 2,
        "dish_kcal": 2100,
    }
    # The other person has another history.
    other = read_choices(api, boris)["recipes"]
    assert [(r["recipe_id"], r["count"]) for r in other] == [(new, None), (old, None)]


def test_a_recipe_without_calories_can_still_be_listed(api, anna, gemini):
    form = {"title": "Борщ", "ingredients": [{"name": "Что-то новое"}]}
    recipe = api.post("/api/recipes/own", json=form).json()["id"]
    listed = read_choices(api, anna)["recipes"]
    assert next(r for r in listed if r["recipe_id"] == recipe)["dish_kcal"] is None


def test_logging_remembers_only_this_persons_number(api, anna, gemini):
    recipe = save_batch(api)
    url = f"/api/recipes/favorites/{recipe}/eaten-portions"
    api.put(url, json={str(anna): 1, "77": 3})
    log_portion(api, anna, recipe, count=1.5)
    listed = api.get("/api/recipes/favorites").json()["favorites"]
    stored = next(f for f in listed if f["id"] == recipe)["recipe_data"]
    assert stored["eaten_portions"] == {str(anna): 1.5, "77": 3}


def test_earlier_meals_are_grouped_and_the_usual_ones_come_first(api, anna, gemini):
    boris = add_person(api, "Boris")
    items = [{"name": "Овсянка", "grams": 200}]
    for food in ("Овсянка", "Гречка варёная", "Курица жареная"):
        values = {"kcal": 200, "protein_g": 1, "fat_g": 1, "carbs_g": 1}
        api.put("/api/foods", json={"name": food, **values})

    def eat(member, title, day, grams=200, meal="breakfast"):
        body = {
            "meal": meal,
            "title": title,
            "items": [{**items[0], "grams": grams}],
        }
        assert api.post(f"{DIARY}/{member}/{day}", json=body).status_code == 200

    eat(anna, "Каша", "2026-12-20")
    eat(anna, "каша ", "2026-12-22", grams=300)
    eat(anna, "Суп", "2026-12-25", meal="lunch")
    eat(anna, "Давно", "2026-01-01")
    eat(boris, "Чужое", "2026-12-25")
    log_portion(api, anna, save_batch(api))

    meals = read_choices(api, anna)["meals"]
    assert [(m["title"], m["meal"], m["calories"]) for m in meals] == [
        ("каша", "breakfast", 600),
        ("Суп", "lunch", 400),
    ]
    assert meals[0]["items"] == [
        {"name": "Овсянка", "grams": 300, "grams_source": "own"}
    ]


def test_the_number_of_portions_can_be_added_to_a_recipe(api, gemini):
    recipe = save_dish(api)
    url = f"/api/recipes/favorites/{recipe}/servings"
    assert api.put(url, json={"servings": 0}).status_code == 422
    assert api.put(url, json={"servings": 6}).json()["recipe_data"]["servings"] == 6


def test_a_repeated_portion_still_counts_as_its_recipe(api, anna, gemini):
    recipe = save_batch(api)
    entry = log_portion(api, anna, recipe).json()
    assert entry["recipe_id"] == recipe
    items = [
        {key: item[key] for key in ("name", "grams", "grams_source")}
        for item in entry["items"]
    ]
    body = {"meal": "lunch", "title": entry["title"], "items": items}
    again = api.post(f"{DIARY}/{anna}/{DAY}", json={**body, "recipe_id": recipe})
    assert again.json()["recipe_id"] == recipe
    assert read_choices(api, anna)["meals"] == []
