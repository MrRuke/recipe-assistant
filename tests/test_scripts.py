"""Tests for the maintenance scripts. Gemini is faked; Chroma is real but temporary."""

import json
import os
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import chromadb
import pytest

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture
def collection(tmp_path):
    client = chromadb.PersistentClient(path=str(tmp_path / "chroma"))
    return client.get_or_create_collection("pp_recipes_knowledge")


class FakeGemini:
    """Stands in for google.genai.Client; fails on text containing fail_on."""

    def __init__(self, fail_on=None):
        self.models = self
        self.fail_on = fail_on

    def embed_content(self, model, contents):
        if self.fail_on and self.fail_on in contents:
            raise RuntimeError("quota exceeded")
        return SimpleNamespace(
            embeddings=[SimpleNamespace(values=[float(len(contents)), 1.0])]
        )


@pytest.mark.parametrize("script", ["extract_catalog", "ingest", "inspect_db"])
def test_script_loads_by_path_from_any_folder(script, tmp_path):
    code = f"import runpy; runpy.run_path(r'{ROOT / 'scripts' / script}.py')"
    result = subprocess.run(
        [sys.executable, "-c", code],
        cwd=tmp_path,
        env={**os.environ, "GEMINI_API_KEY": "test-key"},
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    assert list(tmp_path.iterdir()) == []


def test_catalog_is_written_where_the_app_reads_it(monkeypatch, tmp_path):
    from scripts import extract_catalog as script

    target = tmp_path / "catalog.json"
    monkeypatch.setattr(script, "CATALOG_PATH", str(target))
    monkeypatch.setattr(script, "extract_toc_text", lambda *a: "toc")
    monkeypatch.setattr(
        script,
        "generate_catalog_json",
        lambda text: [
            {"groupName": "Супы", "values": ["Б", "А"]},
            {"groupName": "Супы", "values": ["А"]},
        ],
    )

    script.main()

    assert json.loads(target.read_text("utf-8")) == [
        {"groupName": "Супы", "values": ["А", "Б"]}
    ]


def test_failed_extraction_keeps_the_old_catalog(monkeypatch, tmp_path):
    from scripts import extract_catalog as script

    target = tmp_path / "catalog.json"
    target.write_text("old", "utf-8")

    def fail(*args):
        raise RuntimeError("quota exceeded")

    monkeypatch.setattr(script, "CATALOG_PATH", str(target))
    monkeypatch.setattr(script, "extract_toc_text", fail)

    with pytest.raises(SystemExit):
        script.main()

    assert target.read_text("utf-8") == "old"


def add_chunks(collection, source, *texts):
    collection.add(
        ids=[f"{source}_{i}" for i in range(len(texts))],
        documents=list(texts),
        embeddings=[[1.0, 0.0]] * len(texts),
        metadatas=[{"source": source}] * len(texts),
    )


def test_reingesting_replaces_only_that_book(monkeypatch, collection):
    from scripts import ingest

    add_chunks(collection, "book1.pdf", "old one", "old two")
    add_chunks(collection, "other.pdf", "keep me")
    monkeypatch.setattr(ingest, "extract_text_from_pdf", lambda path: "new " * 30)
    monkeypatch.setattr(ingest.os.path, "exists", lambda path: True)

    ingest.embed_and_store_pdf("book1.pdf", collection, FakeGemini())

    assert sorted(collection.get()["documents"]) == [
        "keep me",
        ("new " * 30).strip(),
    ]


def test_failed_ingest_keeps_the_old_chunks(monkeypatch, collection):
    from scripts import ingest

    add_chunks(collection, "book1.pdf", "old one")
    text = "a" * 900 + "\n\n" + "b" * 900
    monkeypatch.setattr(ingest, "extract_text_from_pdf", lambda path: text)
    monkeypatch.setattr(ingest.os.path, "exists", lambda path: True)

    with pytest.raises(RuntimeError):
        ingest.embed_and_store_pdf("book1.pdf", collection, FakeGemini(fail_on="b"))

    assert collection.get()["documents"] == ["old one"]


def test_inspect_db_reads_the_apps_collection(capsys):
    from app.database import knowledge_collection
    from scripts import inspect_db

    add_chunks(knowledge_collection, "book1.pdf", "soup recipe")
    inspect_db.main()

    out = capsys.readouterr().out
    assert "Total chunks in db: 1" in out
    assert "soup recipe" in out
