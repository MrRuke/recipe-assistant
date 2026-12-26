"""Reading the label of a package from photos. Gemini is faked."""

import base64
import json
from types import SimpleNamespace

import pytest

from app import database

URL = "/api/products/read-label"
PHOTO = base64.b64encode(b"\xff\xd8\xff fake jpeg").decode()
CHEESE = {
    "name": " Reibekäse leicht ",
    "per": 100,
    "unit": "g",
    "kcal": 264,
    "kj": 1105,
    "protein_g": 30,
    "fat_g": 16,
    "carbs_g": 0.5,
    "fibre_g": None,
    "piece_g": None,
    "words": ["сыр", " тёртый сыр ", ""],
}


class FakeGemini:
    def __init__(self):
        self.models = self
        self.label = CHEESE
        self.sent = []

    def generate_content(self, model, contents, config):
        self.sent.append(contents)
        return SimpleNamespace(text=json.dumps(self.label))


@pytest.fixture
def gemini(api, monkeypatch):
    fake = FakeGemini()
    monkeypatch.setattr("app.ai_service.client", fake)
    return fake


def read(api, gemini, photos=(PHOTO,), **changes):
    gemini.label = {**CHEESE, **changes}
    return api.post(URL, json={"photos": list(photos), "language": "ru"})


def test_a_label_fills_the_product(api, gemini):
    assert read(api, gemini).json() == {
        "name": "Reibekäse leicht",
        "kcal": 264,
        "per_g": 100,
        "protein_g": 30,
        "fat_g": 16,
        "carbs_g": 0.5,
        "words": ["сыр", "тёртый сыр"],
        "piece_g": None,
        "per_ml": False,
        "doubtful": False,
    }


def test_reading_saves_nothing(api, gemini):
    count = "SELECT count(*) FROM products"
    before = database.sqlite_conn.execute(count).fetchone()
    read(api, gemini)
    assert database.sqlite_conn.execute(count).fetchone() == before


def test_both_sides_are_read_together(api, gemini):
    read(api, gemini, [PHOTO, PHOTO])
    [contents] = gemini.sent
    assert len(contents) == 3
    assert "Russian" in contents[0]


def test_energy_only_in_kilojoules_is_converted(api, gemini):
    assert read(api, gemini, kcal=None).json()["kcal"] == 264


def test_what_was_not_read_stays_empty(api, gemini):
    empty = dict.fromkeys(CHEESE, None)
    label = read(api, gemini, **{**empty, "words": [], "unit": "g"}).json()
    assert label["name"] == ""
    assert (label["kcal"], label["protein_g"], label["per_g"]) == (None, None, 100)
    assert label["doubtful"] is False


@pytest.mark.parametrize("wrong", [{"kcal": 2640, "kj": None}, {"kcal": -5}])
def test_impossible_calories_are_dropped(api, gemini, wrong):
    assert read(api, gemini, **wrong).json()["kcal"] in (None, 264)
    assert read(api, gemini, kcal=2640, kj=None).json()["kcal"] is None


def test_impossible_macros_are_dropped(api, gemini):
    label = read(api, gemini, fat_g=160).json()
    assert (label["fat_g"], label["protein_g"]) == (None, 30)


@pytest.mark.parametrize(
    "changes, doubtful",
    [
        ({"fat_g": 1.6}, True),
        ({"kcal": 164}, True),
        # Bran: a third of its calories come from fibre.
        (
            {"kcal": 280, "protein_g": 16, "fat_g": 5, "carbs_g": 18, "fibre_g": 45},
            False,
        ),
        ({"kcal": 1, "protein_g": 0, "fat_g": 0, "carbs_g": 0}, False),
    ],
)
def test_numbers_that_do_not_fit_are_reported(api, gemini, changes, doubtful):
    assert read(api, gemini, **changes).json()["doubtful"] is doubtful


def test_values_per_serving_and_per_100_ml(api, gemini):
    portion = {"per": 30, "kcal": 79, "protein_g": 9, "fat_g": 4.8, "carbs_g": 0.1}
    label = read(api, gemini, **portion, piece_g=30).json()
    assert (label["per_g"], label["piece_g"], label["doubtful"]) == (30, 30, False)
    assert read(api, gemini, unit="ml").json()["per_ml"] is True


@pytest.mark.parametrize("photos", [[], [PHOTO] * 3, ["bm90IGEganBlZw=="], ["%"]])
def test_only_one_or_two_photos(api, gemini, photos):
    assert read(api, gemini, photos).status_code == 422
    assert gemini.sent == []


def test_a_failure_is_reported(api, gemini, monkeypatch):
    monkeypatch.setattr(gemini, "generate_content", lambda **_: 1 / 0)
    assert read(api, gemini).status_code == 500


def test_a_snack_keeps_the_macros_of_its_label(api, gemini, monkeypatch):
    def refuse(*_):
        raise AssertionError("nothing to estimate")

    monkeypatch.setattr("app.routers.snacks.estimate_macros", refuse)
    database.sqlite_conn.execute("DELETE FROM snacks")
    macros = {"protein_g": 20, "fat_g": 7, "carbs_g": 15}
    form = {"name": "Батончик", "kcal": 203, "count": 2}
    snack = api.post("/api/snacks", json={**form, **macros}).json()
    assert {name: snack[name] for name in macros} == macros
    # Another number of pieces changes nothing else.
    changed = api.put(f"/api/snacks/{snack['id']}", json={**form, "count": 5}).json()
    assert (changed["count"], changed["protein_g"]) == (5, 20)
    assert api.post("/api/snacks", json=form).json()["fat_g"] == 7
