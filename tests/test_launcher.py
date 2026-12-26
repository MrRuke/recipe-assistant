import json
import subprocess
from pathlib import Path

import pytest

import launcher

ROOT = Path(__file__).parent.parent


def test_only_this_computer_can_reach_the_app(monkeypatch):
    calls = []
    monkeypatch.setattr(launcher.uvicorn, "run", lambda app, **kw: calls.append(kw))
    launcher.run_server()
    assert calls[0]["host"] == "127.0.0.1"


def test_the_frontend_finds_the_backend_and_port_8000_stays_free(monkeypatch):
    calls = []
    monkeypatch.setattr(launcher.uvicorn, "run", lambda app, **kw: calls.append(kw))
    launcher.run_server()
    proxy = json.loads((ROOT / "frontend/proxy.conf.json").read_text())
    port = calls[0]["port"]
    assert proxy["/api"]["target"] == f"http://localhost:{port}"
    assert port != 8000  # the owner's other project uses it


@pytest.mark.parametrize(
    "path",
    [".env", "data/pp_recipes.db", "data/backups/pp_recipes-2026-12-26.db", "data/x"],
)
def test_private_files_stay_out_of_the_public_repository(path):
    check = subprocess.run(["git", "check-ignore", "-q", path], cwd=ROOT)
    assert check.returncode == 0


def test_images_hold_code_only():
    rules = (ROOT / ".dockerignore").read_text().split("\n")
    kept = [rule for rule in rules if rule.startswith("!")]
    assert "*" in rules and kept == ["!app/", "!scripts/", "!requirements.txt"]
