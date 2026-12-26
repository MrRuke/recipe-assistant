"""What a phone needs to put the app on its home screen."""

import json
import struct
from pathlib import Path

FRONTEND = Path(__file__).parent.parent / "frontend"
PUBLIC = FRONTEND / "public"


def png_size(path: Path) -> str:
    data = path.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    return "{}x{}".format(*struct.unpack(">II", data[16:24]))


def test_manifest_opens_the_app_without_a_browser_bar():
    manifest = json.loads((PUBLIC / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["display"] == "standalone"
    assert manifest["start_url"] == "/"
    assert manifest["name"] == manifest["short_name"] == "Culina"


def test_icons_exist_in_the_sizes_the_manifest_promises():
    manifest = json.loads((PUBLIC / "manifest.json").read_text(encoding="utf-8"))
    icons = manifest["icons"]
    assert {(i["sizes"], i["purpose"]) for i in icons} == {
        ("192x192", "any"),
        ("512x512", "any"),
        ("512x512", "maskable"),
    }
    for icon in icons:
        assert png_size(PUBLIC / icon["src"].lstrip("/")) == icon["sizes"]


def test_the_page_links_to_them():
    page = (FRONTEND / "src" / "index.html").read_text(encoding="utf-8")
    assert '<link rel="manifest" href="manifest.json">' in page
    assert '<link rel="apple-touch-icon" href="apple-touch-icon.png">' in page
    assert png_size(PUBLIC / "apple-touch-icon.png") == "180x180"
