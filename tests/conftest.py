import pytest


@pytest.fixture(autouse=True)
def _isolated_database(tmp_path, monkeypatch):
    """No test may touch the real instance/monitor.db (or a DATABASE_URL)."""
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("MONITOR_DB", str(tmp_path / "test.db"))
