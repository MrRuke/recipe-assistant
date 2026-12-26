import sqlite3
from datetime import date, datetime, timedelta

from scripts import backup


def make_database(path):
    with sqlite3.connect(path) as conn:
        conn.execute("CREATE TABLE recipes (title TEXT)")
        conn.execute("INSERT INTO recipes VALUES ('Борщ')")
    conn.close()


def test_backup_is_a_complete_copy(tmp_path):
    make_database(tmp_path / "live.db")
    copy = backup.back_up(
        tmp_path / "live.db", tmp_path / "backups", date(2026, 12, 26)
    )
    assert copy.name == "pp_recipes-2026-12-26.db"
    conn = sqlite3.connect(copy)
    assert conn.execute("SELECT title FROM recipes").fetchall() == [("Борщ",)]
    conn.close()
    assert [p.name for p in copy.parent.iterdir()] == [copy.name]


def test_keeps_the_last_14_and_nothing_else_is_touched(tmp_path):
    make_database(tmp_path / "live.db")
    folder = tmp_path / "backups"
    folder.mkdir()
    (folder / "mine.db").write_text("keep")
    for n in range(20):
        day = date(2026, 12, 1) + timedelta(days=n)
        backup.back_up(tmp_path / "live.db", folder, day)
    names = sorted(p.name for p in folder.glob("pp_recipes-*.db"))
    assert (len(names), names[0]) == (14, "pp_recipes-2026-12-07.db")
    assert (folder / "mine.db").exists()


def test_a_missing_database_is_an_error_not_an_empty_backup(tmp_path):
    folder = tmp_path / "backups"
    try:
        backup.back_up(tmp_path / "none.db", folder, date(2026, 12, 26))
        raise AssertionError("should fail")
    except FileNotFoundError:
        pass
    assert not (tmp_path / "none.db").exists()
    assert not list(folder.glob("*")) if folder.exists() else True


def test_next_run_is_at_three_at_night():
    assert backup.seconds_until_three(datetime(2026, 12, 26, 2, 0)) == 3600
    assert backup.seconds_until_three(datetime(2026, 12, 26, 3, 0)) == 24 * 3600
