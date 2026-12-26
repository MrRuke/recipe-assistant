import pytest

from app import nutrition as n


@pytest.mark.parametrize(
    "amount, grams",
    [
        ("300 г", 300),
        ("240г (2 шт по 120г)", 240),
        ("1.5 г", 1.5),
        ("1,5 кг", 1500),
        ("400 g", 400),
        ("2 kg", 2000),
        ("", None),
        ("2 зубчика", None),
        ("30 мл (2 ст.л.)", None),
        ("1 шт. (средняя, около 300-350г)", None),
        ("100-150 г", None),
        ("1/2 кг", None),
        ("2 груши", None),
        ("3 garlic cloves", None),
        ("по вкусу", None),
    ],
)
def test_only_clear_gram_amounts_are_read_by_code(amount, grams):
    assert n.parse_grams(amount) == grams


SALMON = {"kcal": 142, "protein_g": 19.8, "fat_g": 6.3, "carbs_g": 0}
OIL = {"kcal": 884, "protein_g": 0, "fat_g": 100, "carbs_g": 0}


def ingredient(name, grams, source="amount"):
    return {"name": name, "amount": "x", "grams": grams, "grams_source": source}


def test_dish_total_is_the_sum_of_its_ingredients():
    recipe = {
        "ingredients": [
            ingredient("Лосось", 400),
            ingredient("Масло", 10, "ai"),
            ingredient("Соль", 0, "ai"),
            ingredient("Сыр", None, "missing"),
        ]
    }
    result = n.recipe_nutrition(recipe, {"лосось": SALMON, "масло": OIL})

    assert result["macros"] == {
        "calories": 656,
        "protein_g": 79,
        "fat_g": 35,
        "carbs_g": 0,
    }
    assert [item["kcal"] for item in result["items"]] == [568, 88, 0, None]
    assert result["items"][0]["food"] == SALMON


@pytest.mark.parametrize(
    "ingredients",
    [
        [{"name": "Лосось", "amount": "400 г"}],
        [ingredient("Неизвестно", 100)],
        [ingredient("Соль", None, "missing")],
    ],
)
def test_no_total_until_everything_is_known(ingredients):
    assert n.recipe_nutrition({"ingredients": ingredients}, {"лосось": SALMON}) is None


def person(**changes):
    return {
        "height_cm": 180,
        "weight_kg": 80,
        "age": 40,
        "sex": "male",
        "activity": "moderate",
        "goal": "maintain",
        "own_daily_kcal": None,
        **changes,
    }


@pytest.mark.parametrize(
    "changes, kcal",
    [
        # BMR 10*80 + 6.25*180 - 5*40 + 5 = 1730; * 1.55 = 2681.5
        ({}, 2682),
        ({"goal": "lose"}, 2282),
        ({"goal": "gain"}, 2982),
        # BMR 1564; * 1.2 = 1876.8
        ({"sex": "female", "activity": "sedentary"}, 1877),
        ({"own_daily_kcal": 2000}, 2000),
        # BMR 864; * 1.2 - 400 = 636.8, raised to the floor
        (
            {
                "sex": "female",
                "activity": "sedentary",
                "goal": "lose",
                "height_cm": 150,
                "weight_kg": 45,
                "age": 72,
            },
            1200,
        ),
    ],
)
def test_daily_target(changes, kcal):
    assert n.daily_kcal(person(**changes)) == kcal


def test_meal_targets_add_up_to_the_day():
    assert n.meal_target(2000, "dinner") == 700
    assert sum(n.MEAL_FRACTIONS.values()) == pytest.approx(1)


def test_small_dish_is_shared_in_proportion_to_targets():
    shares, leftover = n.split_dish(1100, [840, 630])
    assert shares == pytest.approx([0.5714, 0.4286], abs=1e-4)
    assert leftover == 0


def test_large_dish_gives_each_their_target_and_leaves_the_rest():
    shares, leftover = n.split_dish(2000, [800, 600])
    assert shares == pytest.approx([0.4, 0.3])
    assert leftover == pytest.approx(0.3)
