import os
import sys
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

# app.database opens its files on import, so redirect every path before anything imports it.
# Without this the tests would write to the household's real recipes.
_tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["GEMINI_API_KEY"] = "test-key"

from app import config  # noqa: E402

config.DATA_DIR = _tmp.name
config.SQLITE_DB_PATH = os.path.join(_tmp.name, "pp_recipes.db")


@pytest.fixture
def api():
    from fastapi.testclient import TestClient

    from app.accounts import current_user
    from app.database import sqlite_conn
    from app.main import app

    sqlite_conn.execute("DELETE FROM saved_recipes")
    sqlite_conn.commit()
    # Logging in has its own tests in test_auth.py.
    app.dependency_overrides[current_user] = lambda: "Tester"
    yield TestClient(app)
    app.dependency_overrides.clear()
