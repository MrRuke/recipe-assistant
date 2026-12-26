"""Weight log, trend, and suggested changes to the daily calories."""

from datetime import date, timedelta

import pytest

from app import database
from app.weight import advise, smooth

TODAY = date(2026, 12, 26)
PERSON = {
    "name": "Anna",
    "height_cm": 170,
    "weight_kg": 80.0,
    "age": 40,
    "sex": "female",
    "activity": "light",
    "goal": "lose",
}


def weigh_ins(per_week, start=80.0, days=28, every=3, last=TODAY):
    """A steady change, with the daily ups and downs of a real scale."""
    noise = [0.3, -0.3, 0.1, -0.1]
    result = {}
    for n, ago in enumerate(range(days - 1, -1, -every)):
        day = last - timedelta(days=ago)
        change = per_week * (days - 1 - ago) / 7
        result[day] = round(start + change + noise[n % 4], 1)
    return result


def ask(weights, *, goal="lose", height=170, daily=2000, since=None, diary=None):
    member = {
        **PERSON,
        "goal": goal,
        "height_cm": height,
        "daily_kcal": daily,
        "own_daily_kcal": None,
        "kcal_since": since,
    }
    return advise(member, weights, diary or {}, TODAY)


def eaten(kcal, days=28):
    return {TODAY - timedelta(days=n): kcal for n in range(1, days + 1)}


def test_the_line_smooths_the_jumps():
    days = [TODAY - timedelta(days=n) for n in (2, 1, 0)]
    line = smooth(dict(zip(days, (80, 82, 80))))
    assert line[days[0]] == 80
    assert 80 < line[days[1]] < 80.5
    assert smooth({}) == {}


@pytest.mark.parametrize(
    "weights",
    [
        {},
        weigh_ins(-0.4, days=14, every=2),  # too short
        weigh_ins(-0.4, every=7),  # too few
        weigh_ins(-0.4, last=TODAY - timedelta(days=9)),  # too old
    ],
)
def test_waits_for_enough_weigh_ins(weights):
    advice = ask(weights)
    assert (advice["status"], advice["suggested_kcal"]) == ("collecting", None)


def test_says_what_is_missing():
    advice = ask(weigh_ins(-0.4, days=10, every=3))
    assert (advice["weigh_ins_left"], advice["days_left"]) == (2, 11)


def test_on_track():
    advice = ask(weigh_ins(-0.36))
    assert advice["status"] == "on_track"
    assert advice["rate_kg_week"] == pytest.approx(-0.36, abs=0.08)
    assert advice["goal_kg_week"] == pytest.approx(-0.36, abs=0.01)


@pytest.mark.parametrize(
    ("goal", "per_week", "kcal"),
    [
        ("lose", 0.0, 1850),  # nothing happens: the largest step down
        ("lose", -0.8, 2150),  # faster than planned: eat more
        ("maintain", 0.3, 1850),
        ("maintain", -0.3, 2150),
        ("gain", 0.0, 2150),
    ],
)
def test_small_steps_towards_the_goal(goal, per_week, kcal):
    advice = ask(weigh_ins(per_week), goal=goal)
    assert (advice["status"], advice["suggested_kcal"]) == ("suggestion", kcal)


def test_weeks_before_the_last_change_do_not_count():
    weights = weigh_ins(0.0)
    since = (TODAY - timedelta(days=10)).isoformat()
    assert ask(weights, since=since)["status"] == "collecting"


def test_never_below_1200():
    assert ask(weigh_ins(0.0), daily=1260)["suggested_kcal"] == 1200
    advice = ask(weigh_ins(0.0), daily=1200)
    assert (advice["status"], advice["suggested_kcal"]) == ("at_minimum", None)


@pytest.mark.parametrize("goal", ["lose", "maintain", "gain"])
def test_never_less_food_at_a_low_weight(goal):
    advice = ask(weigh_ins(0.5, start=50), goal=goal)
    assert (advice["status"], advice["suggested_kcal"]) == ("low_weight", None)


def test_losing_very_fast_means_eating_more_whatever_the_diary_says():
    advice = ask(weigh_ins(-1.2), diary=eaten(1000))
    assert (advice["status"], advice["suggested_kcal"]) == ("suggestion", 2150)
    assert advice["too_fast"] and not advice["see_doctor"]


def test_unplanned_loss_points_to_a_doctor():
    assert ask(weigh_ins(-0.6), goal="maintain")["see_doctor"]
    assert not ask(weigh_ins(-0.2), goal="maintain")["see_doctor"]


def test_following_the_target_comes_before_changing_it():
    above = ask(weigh_ins(0.0), diary=eaten(2400))
    assert (above["status"], above["suggested_kcal"]) == ("above_target", None)
    below = ask(weigh_ins(0.0), goal="gain", diary=eaten(1500))
    assert (below["status"], below["suggested_kcal"]) == ("below_target", None)
    close = ask(weigh_ins(0.0), diary=eaten(2020))
    assert close["status"] == "suggestion"


def test_a_patchy_diary_is_mentioned_but_not_trusted():
    advice = ask(weigh_ins(0.0), diary=eaten(2400, days=5))
    assert advice["status"] == "suggestion"
    assert (advice["diary_days"], advice["period_days"]) == (5, 27)


def test_own_number_gets_the_trend_only():
    member = {**PERSON, "goal": None, "own_daily_kcal": 2000, "daily_kcal": 2000}
    advice = advise({**member, "kcal_since": None}, weigh_ins(0.0), {}, TODAY)
    assert (advice["status"], advice["suggested_kcal"]) == ("no_goal", None)
    assert advice["rate_kg_week"] is not None


# --- API ---


@pytest.fixture
def anna(api):
    with database.sqlite_conn as conn:
        for table in ("household_members", "diary_entries", "weights"):
            conn.execute(f"DELETE FROM {table}")
    return api.post("/api/household/members", json=PERSON).json()["id"]


def person(api, member):
    people = api.get("/api/household/members").json()["members"]
    return next(p for p in people if p["id"] == member)


def log(api, member, weights):
    for day, kg in weights.items():
        url = f"/api/weight/{member}/{day}"
        assert api.put(url, json={"weight_kg": kg}).status_code == 200


def read(api, member):
    return api.get(f"/api/weight/{member}", params={"day": TODAY.isoformat()}).json()


def test_one_weight_a_day_can_be_corrected_and_removed(api, anna):
    log(api, anna, {TODAY: 81})
    log(api, anna, {TODAY: 80.4})
    assert read(api, anna)["weights"] == [
        {"day": "2026-12-26", "weight_kg": 80.4, "trend_kg": 80.4}
    ]
    api.delete(f"/api/weight/{anna}/{TODAY}")
    assert read(api, anna)["weights"] == []


def test_the_formula_follows_the_smoothed_weight(api, anna):
    before = person(api, anna)["daily_kcal"]
    log(api, anna, {TODAY - timedelta(days=1): 78, TODAY: 78})
    after = person(api, anna)
    assert after["weight_kg"] == 78
    assert before - after["daily_kcal"] == pytest.approx(27.5, abs=1)


@pytest.mark.parametrize("kg", [20, 814, None, "x"])
def test_impossible_weights_are_refused(api, anna, kg):
    url = f"/api/weight/{anna}/{TODAY}"
    assert api.put(url, json={"weight_kg": kg}).status_code == 422
    assert (
        api.put(f"/api/weight/999/{TODAY}", json={"weight_kg": 80}).status_code == 404
    )


def accept(api, member, kcal):
    body = {"kcal": kcal, "day": TODAY.isoformat()}
    return api.post(f"/api/weight/{member}/target", json=body)


def test_accepting_changes_the_target_and_starts_a_new_wait(api, anna):
    log(api, anna, weigh_ins(0.0))
    daily = person(api, anna)["daily_kcal"]
    kcal = read(api, anna)["advice"]["suggested_kcal"]
    assert kcal == daily - 150
    assert accept(api, anna, kcal + 10).status_code == 409
    assert accept(api, anna, kcal).status_code == 200
    changed = person(api, anna)
    assert (changed["daily_kcal"], changed["adjustment_kcal"]) == (kcal, -150)
    assert read(api, anna)["advice"]["status"] == "collecting"
    assert accept(api, anna, kcal).status_code == 409

    url = f"/api/weight/{anna}/target"
    api.delete(url, params={"day": TODAY.isoformat()})
    assert person(api, anna)["daily_kcal"] == daily


def test_editing_a_person_keeps_the_accepted_step(api, anna):
    log(api, anna, weigh_ins(0.0))
    accept(api, anna, read(api, anna)["advice"]["suggested_kcal"])
    now = person(api, anna)
    api.put(
        f"/api/household/members/{anna}",
        json={**PERSON, "weight_kg": now["weight_kg"], "name": "Аня"},
    )
    assert person(api, anna)["daily_kcal"] == now["daily_kcal"]


def test_a_new_goal_starts_a_new_wait(api, anna):
    log(api, anna, weigh_ins(0.0))
    api.put(f"/api/household/members/{anna}", json={**PERSON, "name": "Аня"})
    assert read(api, anna)["advice"]["status"] == "suggestion"
    api.put(f"/api/household/members/{anna}", json={**PERSON, "goal": "gain"})
    advice = read(api, anna)["advice"]
    assert advice["status"] == "collecting"


def test_removing_a_person_removes_their_weights(api, anna):
    log(api, anna, {TODAY: 80})
    api.delete(f"/api/household/members/{anna}")
    left = database.sqlite_conn.execute("SELECT COUNT(*) FROM weights").fetchone()
    assert left == (0,)


def test_an_older_database_gets_the_new_columns(tmp_path, monkeypatch):
    import sqlite3

    path = tmp_path / "old.db"
    with sqlite3.connect(path) as conn:
        conn.execute(
            "CREATE TABLE household_members (id INTEGER PRIMARY KEY, name TEXT)"
        )
        conn.execute("INSERT INTO household_members VALUES (1, 'Anna')")
    conn.close()
    monkeypatch.setattr(database, "SQLITE_DB_PATH", str(path), raising=False)
    for _ in range(2):  # also when it runs again
        conn = database.init_sqlite()
        row = conn.execute(
            "SELECT name, adjustment_kcal, kcal_since FROM household_members"
        ).fetchone()
        conn.close()
        assert row == ("Anna", 0, None)
