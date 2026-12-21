import os

import pytest

# Tests must never reach a developer's real Redis (rate-limit counters, caches) from .env:
# set before app.py's load_dotenv runs, which never overrides a variable that already exists
os.environ["REDIS_URL"] = ""


@pytest.fixture(autouse=True)
def _isolated_database(tmp_path, monkeypatch):
    """No test may touch the real instance/monitor.db (or a DATABASE_URL)."""
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("MONITOR_DB", str(tmp_path / "test.db"))
    # Sign-in providers come only from each test, never from a developer's real .env
    for name in ("GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "APPLE_AUDIENCES", "APP_REDIRECT_PREFIXES"):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture(autouse=True)
def _fresh_rate_limits():
    """Each test starts with empty per-IP counters, so earlier tests can't use up 127.0.0.1's minute."""
    from email_checker.rate_limiter import limiter

    limiter.reset()
