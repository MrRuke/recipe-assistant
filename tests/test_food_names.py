"""Which names mean the same food, and labels written into a name."""

import pytest

from app.food_names import match_key, read_label


@pytest.mark.parametrize(
    "one, other",
    [
        ("Сыр", "тёртый сыр"),
        ("сыр", "сыра"),
        ("Cheese", "grated cheese"),
        ("egg", "Eggs"),
        ("light cheese 35%", "Cheese, light 35 %"),
        ("Сыр ja! leicht", "сыра ja! leicht (132 kcal / 50g)"),
    ],
)
def test_same_food(one, other):
    assert match_key(one) == match_key(other)


@pytest.mark.parametrize(
    "one, other",
    [
        ("сыр", "сыр пармезан"),
        ("сыр", "сыр 50%"),
        ("сыр", "сырой"),
        ("cheese", "cheesecake"),
        ("beef", "ground beef"),
        ("кофе", "молотый кофе"),
        ("молоко", "молоко кокосовое"),
    ],
)
def test_other_food(one, other):
    assert match_key(one) != match_key(other)


def test_a_name_of_only_cutting_words_means_itself():
    assert match_key("тёртый") != match_key("нарезанный")


@pytest.mark.parametrize(
    "name, kcal",
    [
        ("сыра ja! (132 kcal / 50g)", 264),
        ("тортилья (289kcal / 100g)", 289),
        ("йогурт 81,5 ккал на 100 г", 81.5),
        ("bar 400 kcal per 100 g", 400),
        ("сыр", None),
        ("батончик 190 ккал", None),
        ("масло 5000 ккал / 100 г", None),
        ("x 100 kcal / 0 g", None),
    ],
)
def test_label_in_a_name(name, kcal):
    assert read_label(name) == kcal
