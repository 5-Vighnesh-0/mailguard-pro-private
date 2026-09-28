"""Scan history: recorded per complete scan, served by /api/history/<domain>."""

import app
from email_checker import history
from tests.test_monitor import report


def full_report(score=80, grade="B", incomplete=False):
    r = report()
    r["domain"] = "example.com"
    r["overall"].update({"overall_score": score, "grade": grade, "incomplete": incomplete,
                         "components": {"spf": {"percentage": 100.0}}})
    return r


def test_complete_scans_are_recorded_newest_first():
    history.record(full_report(70, "C"), now=1000)
    history.record(full_report(85, "B"), now=2000)
    rows = history.recent("example.com")
    assert [(r["score"], r["grade"], r["scanned_at"]) for r in rows] == [(85, "B", 2000), (70, "C", 1000)]
    assert rows[0]["components"] == {"spf": 100.0}


def test_incomplete_scans_are_not_recorded():
    history.record(full_report(incomplete=True), now=1000)
    assert history.recent("example.com") == []


def test_history_is_pruned_per_domain(monkeypatch):
    monkeypatch.setattr(history, "KEEP_PER_DOMAIN", 3)
    for t in range(5):
        history.record(full_report(score=60 + t), now=t)
    assert [r["score"] for r in history.recent("example.com")] == [64, 63, 62]


def test_history_endpoint(monkeypatch):
    history.record(full_report(88, "B"), now=5)
    client = app.app.test_client()
    body = client.get("/api/history/Example.com").get_json()
    assert body["domain"] == "example.com" and body["scans"][0]["score"] == 88
    assert client.get("/api/history/not a domain").status_code == 400


def test_cors_only_for_allowlisted_origins(monkeypatch):
    client = app.app.test_client()
    monkeypatch.setattr(app, "CORS_ORIGINS", {"http://localhost:8081"})
    ok = client.options("/api/scan", headers={"Origin": "http://localhost:8081", "Access-Control-Request-Method": "POST"})
    assert ok.headers["Access-Control-Allow-Origin"] == "http://localhost:8081"
    assert "Content-Type" in ok.headers["Access-Control-Allow-Headers"]
    other = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert "Access-Control-Allow-Origin" not in other.headers
