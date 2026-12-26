"""Logging in. Uses the real check; other tests skip it (see conftest)."""

import pytest
from fastapi.testclient import TestClient

from app import accounts, database

LOGIN = "/api/auth/login"
ME = "/api/auth/me"
PASSWORD = "correct horse battery"


@pytest.fixture
def client():
    from app.main import app

    with database.sqlite_conn as conn:
        conn.execute("DELETE FROM users")
        conn.execute("DELETE FROM sessions")
    accounts.failures.clear()
    return TestClient(app)


@pytest.fixture
def eduard(client):
    accounts.add_user("Эдуард", PASSWORD)
    return client


def log_in(client, name="Эдуард", password=PASSWORD):
    return client.post(LOGIN, json={"name": name, "password": password})


def test_every_route_but_login_needs_a_login(eduard):
    checked = 0
    for path, methods in eduard.app.openapi()["paths"].items():
        for method in methods:
            if not path.startswith("/api") or path == LOGIN:
                continue
            url = path.replace("{day}", "2026-12-26")
            url = url.replace("{", "").replace("}", "")
            assert eduard.request(method, url).status_code == 401, (method, path)
            checked += 1
    assert checked > 20


def test_login_opens_the_app(eduard):
    answer = log_in(eduard)
    assert answer.json() == {"name": "Эдуард"}
    assert eduard.get(ME).json() == {"name": "Эдуард"}
    assert eduard.get("/api/recipes/favorites").status_code == 200


def test_name_ignores_case_and_spaces(eduard):
    assert log_in(eduard, " эдуард ").status_code == 200


def test_cookie_is_out_of_reach_of_scripts_and_other_sites(eduard, monkeypatch):
    cookie = log_in(eduard).headers["set-cookie"]
    assert "HttpOnly" in cookie and "SameSite=strict" in cookie
    assert "Secure" not in cookie
    monkeypatch.setenv("COOKIE_SECURE", "1")
    assert "Secure" in log_in(eduard).headers["set-cookie"]


def test_nothing_secret_is_stored(eduard):
    log_in(eduard)
    token = eduard.cookies[accounts.COOKIE]
    stored = repr(database.sqlite_conn.execute("SELECT * FROM users").fetchall())
    stored += repr(database.sqlite_conn.execute("SELECT * FROM sessions").fetchall())
    assert PASSWORD not in stored and token not in stored


@pytest.mark.parametrize(
    ("name", "password"), [("Эдуард", "wrong"), ("Nobody", PASSWORD), ("", "")]
)
def test_wrong_name_and_wrong_password_look_the_same(eduard, name, password):
    answer = log_in(eduard, name, password)
    assert answer.status_code == 401
    assert answer.json() == {"detail": "Wrong name or password"}
    assert eduard.get(ME).status_code == 401


def test_repeated_wrong_passwords_have_to_wait(eduard, monkeypatch):
    now = 1000.0
    monkeypatch.setattr(accounts.time, "time", lambda: now)
    for _ in range(5):
        assert log_in(eduard, password="wrong").status_code == 401
    assert log_in(eduard).status_code == 429
    now += 61
    assert log_in(eduard).status_code == 200


def test_waiting_names_do_not_fill_the_memory(eduard):
    for n in range(accounts.MAX_TRACKED + 50):
        accounts.note_failure(f"name {n}")
    assert len(accounts.failures) <= accounts.MAX_TRACKED


def test_session_ends_after_90_days(eduard, monkeypatch):
    log_in(eduard)
    later = accounts.time.time() + 91 * 24 * 3600
    monkeypatch.setattr(accounts.time, "time", lambda: later)
    assert eduard.get(ME).status_code == 401


def test_logging_out_ends_the_session_itself(eduard):
    log_in(eduard)
    token = eduard.cookies[accounts.COOKIE]
    assert eduard.post("/api/auth/logout").status_code == 200
    eduard.cookies.set(accounts.COOKIE, token)
    assert eduard.get(ME).status_code == 401


def test_changing_the_password_logs_out_other_devices(eduard):
    other = TestClient(eduard.app)
    log_in(eduard)
    log_in(other)
    url, new = "/api/auth/password", "another long password"
    wrong = eduard.post(url, json={"current": "wrong", "new": new})
    assert wrong.status_code == 403
    short = eduard.post(url, json={"current": PASSWORD, "new": "short"})
    assert short.status_code == 422
    good = eduard.post(url, json={"current": PASSWORD, "new": new})
    assert good.status_code == 200
    assert eduard.get(ME).status_code == 200
    assert other.get(ME).status_code == 401
    assert log_in(other).status_code == 401
    assert log_in(other, password=new).status_code == 200


def test_without_accounts_the_app_says_so(client):
    assert client.get(ME).json() == {"detail": "No accounts yet"}
    assert log_in(client).status_code == 401


def test_accounts_command(client, monkeypatch, capsys):
    from scripts import manage_users

    typed = iter([PASSWORD, PASSWORD, "one long password", "a different one"])
    monkeypatch.setattr(manage_users, "getpass", lambda _: next(typed))
    manage_users.main(["add", "Anna"])
    assert log_in(client, "anna").status_code == 200
    with pytest.raises(SystemExit):  # typed differently the second time
        manage_users.main(["password", "Anna"])

    typed = iter(["a whole new password"] * 2)
    manage_users.main(["password", "Anna"])
    assert client.get(ME).status_code == 401
    assert log_in(client, "Anna", "a whole new password").status_code == 200

    manage_users.main(["list"])
    assert "Anna" in capsys.readouterr().out
    manage_users.main(["remove", "Anna"])
    assert client.get(ME).status_code == 401


@pytest.mark.parametrize(
    "command", [["add", "Эдуард"], ["password", "Nobody"], ["remove", "Nobody"]]
)
def test_accounts_command_explains_mistakes(eduard, monkeypatch, command):
    from scripts import manage_users

    monkeypatch.setattr(manage_users, "getpass", lambda _: PASSWORD)
    with pytest.raises(SystemExit) as problem:
        manage_users.main(command)
    assert problem.value.code not in (0, None)
    assert log_in(eduard).status_code == 200


def test_short_password_is_refused(client, monkeypatch):
    from scripts import manage_users

    monkeypatch.setattr(manage_users, "getpass", lambda _: "short")
    with pytest.raises(SystemExit):
        manage_users.main(["add", "Anna"])
    assert accounts.list_users() == []
