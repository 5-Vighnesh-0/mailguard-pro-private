import pytest


@pytest.fixture(autouse=True)
def _isolated_database(tmp_path, monkeypatch):
    """No test may touch the real instance/monitor.db (or a DATABASE_URL)."""
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("MONITOR_DB", str(tmp_path / "test.db"))
    # Sign-in providers come only from each test, never from a developer's real .env
    for name in ("GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "APPLE_AUDIENCES", "APP_REDIRECT_PREFIXES"):
        monkeypatch.delenv(name, raising=False)
