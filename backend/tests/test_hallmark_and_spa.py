from __future__ import annotations

import re
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import FRONTEND_DIST_DIR, REPO_ROOT
from app.main import app


def test_hallmark_dusk_floor_compliance() -> None:
    src_root = REPO_ROOT / "frontend" / "src"
    tokens_file = src_root / "styles" / "tokens.css"
    tokens_lines = tokens_file.read_text(encoding="utf-8").splitlines()

    # Gate 20: First non-empty line is Hallmark stamp with scope: app and theme: dusk
    assert tokens_lines[0].startswith("/* Hallmark")
    assert "theme: dusk" in tokens_lines[0]
    assert "scope: app" in tokens_lines[0]

    # Gate 48: Every color and font goes through :root tokens in tokens.css
    color_literal_re = re.compile(r"(#[0-9a-fA-F]{3,8}\b|oklch\(|rgb\(|hsl\()")
    banned_floor_re = re.compile(
        r"(transition:\s*all|100vw|text-transform:\s*uppercase|font-family:\s*[\"'])"
    )

    for path in src_root.rglob("*"):
        if not path.is_file():
            continue
        text = path.read_text(encoding="utf-8")
        if path.name != "tokens.css":
            assert not color_literal_re.search(
                text
            ), f"Literal color found outside tokens.css in {path}"
            assert not banned_floor_re.search(
                text
            ), f"Hallmark Floor rule violated in {path}"


def test_spa_dist_served_with_dusk_default() -> None:
    assert (FRONTEND_DIST_DIR / "index.html").exists(), "Frontend dist/index.html should exist"
    client = TestClient(app)
    res = client.get("/")
    assert res.status_code == 200
    assert 'data-theme="dusk"' in res.text
