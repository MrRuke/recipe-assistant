"""Logins of the family: passwords, sessions, and who is asking."""

import hashlib
import hmac
import secrets
import time

from fastapi import Cookie, HTTPException

from .database import sqlite_conn
from .nutrition import food_key

COOKIE = "session"
SESSION_SECONDS = 90 * 24 * 3600
SHORTEST_PASSWORD = 10
TRIES = 5
WAIT_SECONDS = 60
MAX_TRACKED = 1000

# Wrong tries per name: how many, and when the last one was.
failures: dict[str, tuple[int, float]] = {}


class AccountError(ValueError):
    """A mistake to show to the person managing the accounts."""


def _scrypt(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=5)


def _hash_password(password: str) -> str:
    if len(password) < SHORTEST_PASSWORD:
        raise AccountError(f"Use at least {SHORTEST_PASSWORD} characters")
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}${_scrypt(password, salt).hex()}"


# Compared when the name is unknown, so that the answer takes equally long.
_NOBODY = _hash_password(secrets.token_hex())


def _matches(password: str, stored: str) -> bool:
    salt, expected = (bytes.fromhex(part) for part in stored.split("$"))
    return hmac.compare_digest(_scrypt(password, salt), expected)


def _find(name: str) -> tuple | None:
    return sqlite_conn.execute(
        "SELECT id, name, password_hash FROM users WHERE name_key = ?",
        (food_key(name),),
    ).fetchone()


def _existing(name: str) -> tuple:
    user = _find(name)
    if user is None:
        raise AccountError(f"There is no account called {name}")
    return user


def list_users() -> list[str]:
    return [row[0] for row in sqlite_conn.execute("SELECT name FROM users ORDER BY id")]


def add_user(name: str, password: str) -> None:
    name = name.strip()
    if not name:
        raise AccountError("Give the account a name")
    if _find(name):
        raise AccountError(f"There already is an account called {name}")
    password_hash = _hash_password(password)
    with sqlite_conn:
        sqlite_conn.execute(
            "INSERT INTO users (name_key, name, password_hash) VALUES (?, ?, ?)",
            (food_key(name), name, password_hash),
        )


def set_password(name: str, password: str, keep_token: str | None = None) -> None:
    """Also logs out every device, except the one with keep_token."""
    user_id = _existing(name)[0]
    password_hash = _hash_password(password)
    with sqlite_conn:
        sqlite_conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?", (password_hash, user_id)
        )
        sqlite_conn.execute(
            "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
            (user_id, _token_hash(keep_token or "")),
        )


def remove_user(name: str) -> None:
    user_id = _existing(name)[0]
    with sqlite_conn:
        sqlite_conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
        sqlite_conn.execute("DELETE FROM users WHERE id = ?", (user_id,))


def note_failure(key: str) -> None:
    now = time.time()
    if len(failures) >= MAX_TRACKED:
        for old in [k for k, (_, at) in failures.items() if now - at > WAIT_SECONDS]:
            del failures[old]
        if len(failures) >= MAX_TRACKED:
            del failures[next(iter(failures))]
    failures[key] = (failures.get(key, (0, now))[0] + 1, now)


def check_password(name: str, password: str) -> str | None:
    """The account's name when the password is right."""
    key = food_key(name)
    count, last = failures.get(key, (0, 0.0))
    if count >= TRIES:
        if time.time() - last < WAIT_SECONDS:
            raise HTTPException(
                status_code=429, detail="Too many tries. Wait a minute."
            )
        del failures[key]
    user = _find(name)
    if _matches(password, user[2] if user else _NOBODY) and user:
        failures.pop(key, None)
        return user[1]
    note_failure(key)
    return None


def _token_hash(token: str) -> str:
    # The token is long and random, so a plain hash is enough.
    return hashlib.sha256(token.encode()).hexdigest()


def open_session(name: str) -> str:
    token, now = secrets.token_urlsafe(32), time.time()
    with sqlite_conn:
        sqlite_conn.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))
        sqlite_conn.execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            (_token_hash(token), _existing(name)[0], now + SESSION_SECONDS),
        )
    return token


def close_session(token: str) -> None:
    with sqlite_conn:
        sqlite_conn.execute(
            "DELETE FROM sessions WHERE token_hash = ?", (_token_hash(token),)
        )


async def current_user(session: str | None = Cookie(None)) -> str:
    """Name of the logged-in person. Every route except logging in depends on this."""
    row = sqlite_conn.execute(
        "SELECT users.name FROM sessions JOIN users ON users.id = user_id "
        "WHERE token_hash = ? AND expires_at > ?",
        (_token_hash(session or ""), time.time()),
    ).fetchone()
    if row is None:
        detail = "Log in first" if list_users() else "No accounts yet"
        raise HTTPException(status_code=401, detail=detail)
    return row[0]
