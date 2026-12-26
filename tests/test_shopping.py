"""The family's shopping list."""

import pytest

from app import database
from app.shopping import add_up

URL = "/api/shopping"


@pytest.fixture(autouse=True)
def empty_list(api):
    with database.sqlite_conn:
        database.sqlite_conn.execute("DELETE FROM shopping_items")


def add(api, *items):
    body = {"items": [{"name": name, "amount": amount} for name, amount in items]}
    response = api.post(f"{URL}/items", json=body)
    assert response.status_code == 200
    return response.json()["items"]


def lines(items):
    return [(i["name"], i["amount"], i["ticked"]) for i in items]


@pytest.mark.parametrize(
    "amounts, total",
    [
        (["240г (2 шт по 120г)"], "240г (2 шт по 120г)"),
        (["400 г", "300г"], "700 г"),
        (["240г (2 шт по 120г)", "1 кг"], "1240 г"),
        (["1.5 g", "2 g"], "3.5 g"),
        (["30 мл (2 ст.л.)", "0,5 л"], "530 мл"),
        (["2 ст.л.", "1 ст.л."], "3 ст.л."),
        (["1/2 tsp", "1 tsp"], "1.5 tsp"),
        (["2", "3"], "5"),
        (["2.6 cloves (13 g)", "2 cloves"], "4.6 cloves"),
        (["2 cloves", "10 g", "3 cloves"], "5 cloves + 10 g"),
        (["2 зубчика", "3 зубчика"], "2 зубчика + 3 зубчика"),
        (["2-3 веточки", "10 г"], "2-3 веточки + 10 г"),
        (["по вкусу", "", "по вкусу"], "по вкусу"),
        (["по вкусу", "5 г"], "5 г"),
        (["", ""], ""),
        ([], ""),
    ],
)
def test_amounts_are_added_up_only_when_that_is_certain(amounts, total):
    assert add_up(amounts) == total


def test_the_same_ingredient_becomes_one_line(api):
    add(api, ("Куриное филе", "400 г"), ("Лук", "2 шт."))
    items = add(api, ("куриное  филе", "300 г"), ("Куриная грудка", "1 кг"))
    assert lines(items) == [
        ("Куриное филе", "700 г", False),
        ("Лук", "2 шт.", False),
        ("Куриная грудка", "1 кг", False),
    ]
    assert api.get(URL).json()["items"] == items


def test_ticked_items_move_down_and_can_be_cleared(api):
    milk = add(api, ("Milk", ""), ("Bread", ""))[0]["id"]
    ticked = api.put(f"{URL}/items/{milk}", json={"ticked": True}).json()["items"]
    assert lines(ticked) == [("Bread", "", False), ("Milk", "", True)]
    back = api.put(f"{URL}/items/{milk}", json={"ticked": False}).json()["items"]
    assert [i["name"] for i in back] == ["Milk", "Bread"]
    api.put(f"{URL}/items/{milk}", json={"ticked": True})
    assert lines(api.delete(f"{URL}/ticked").json()["items"]) == [("Bread", "", False)]


def test_something_already_bought_starts_a_new_line(api):
    milk = add(api, ("Milk", "1 l"))[0]["id"]
    api.put(f"{URL}/items/{milk}", json={"ticked": True})
    assert lines(add(api, ("Milk", "2 l"))) == [
        ("Milk", "2 l", False),
        ("Milk", "1 l", True),
    ]


def test_changing_what_the_other_person_removed_is_no_error(api):
    milk = add(api, ("Milk", ""), ("Bread", ""))[0]["id"]
    assert lines(api.delete(f"{URL}/items/{milk}").json()["items"]) == [
        ("Bread", "", False)
    ]
    assert api.delete(f"{URL}/items/{milk}").status_code == 200
    late = api.put(f"{URL}/items/{milk}", json={"ticked": True})
    assert lines(late.json()["items"]) == [("Bread", "", False)]


def test_empty_names_are_refused(api):
    body = {"items": [{"name": "  ", "amount": ""}]}
    assert api.post(f"{URL}/items", json=body).status_code == 422
    assert api.post(f"{URL}/items", json={"items": []}).status_code == 422


def test_the_list_needs_a_login(api):
    api.app.dependency_overrides.clear()
    assert api.get(URL).status_code == 401
