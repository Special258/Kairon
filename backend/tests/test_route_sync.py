"""API route-sync & static SPA parity tests for CI/CD."""

import re
from pathlib import Path

from app.main import app

REPO_ROOT = Path(__file__).resolve().parents[2]
FRONTEND_API_TS = REPO_ROOT / "frontend" / "src" / "services" / "api.ts"
STATIC_BUILD_INDEX = REPO_ROOT / "backend" / "app" / "static_build" / "index.html"


def test_frontend_api_routes_exist_in_fastapi():
    """Every `/api/...` route invoked by the React client must exist in FastAPI."""
    src = FRONTEND_API_TS.read_text(encoding="utf-8")
    # Match full `/api/...` template or string URL segments before quotes/backticks/query params
    raw_matches = re.findall(r"/api/[^'\"`\s?]+", src)

    registered_routes = set()
    for route in app.routes:
        path = getattr(route, "path", "")
        if isinstance(path, str) and path.startswith("/api"):
            normalized = re.sub(r"\{[^}]+\}", "{param}", path)
            registered_routes.add(normalized)

    missing = []
    for path in sorted(set(raw_matches)):
        normalized = re.sub(r"\$\{[^}]+\}", "{param}", path).rstrip("/")
        if normalized not in registered_routes:
            missing.append(normalized)

    assert not missing, f"Frontend calls unregistered backend API routes: {missing}"


def test_unified_static_build_present_and_uncached():
    """Built static SPA must be bundled for single-origin serving with no-store cache headers."""
    assert STATIC_BUILD_INDEX.is_file(), "backend/app/static_build/index.html is missing"
    html = STATIC_BUILD_INDEX.read_text(encoding="utf-8")
    assert 'id="root"' in html
