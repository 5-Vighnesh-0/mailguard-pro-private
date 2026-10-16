"""
test_feedback.py — "This result looks wrong" reports.
"""

import app as app_module
import pytest
from email_checker.rate_limiter import limiter


@pytest.fixture
def client():
    app_module.app.config["TESTING"] = True
    limiter.enabled = False
    yield app_module.app.test_client()
    limiter.enabled = True


def test_report_is_stored_capped_and_listed_for_the_owner(client, monkeypatch):
    r = client.post("/api/feedback", json={"domain": "Example.COM", "check": "DKIM", "note": "x" * 900, "score": 85, "grade": "B", "source": "app"})
    assert r.status_code == 201
    assert client.get("/api/feedback").status_code == 401  # no token configured: closed
    monkeypatch.setenv("METRICS_TOKEN", "t0ken")
    rows = client.get("/api/feedback", headers={"Authorization": "Bearer t0ken"}).get_json()["feedback"]
    assert rows[0]["domain"] == "example.com" and rows[0]["check_name"] == "dkim" and rows[0]["source"] == "app"
    assert len(rows[0]["note"]) == 500 and rows[0]["score"] == 85


def test_bad_reports_are_rejected(client):
    assert client.post("/api/feedback", json={"domain": "not a domain", "check": "spf"}).status_code == 400
    assert client.post("/api/feedback", json={"domain": "example.com", "check": "everything"}).status_code == 400
    r = client.post("/api/feedback", json={"domain": "example.com", "check": "score", "score": 999})
    assert r.status_code == 201  # an impossible score is dropped, not stored
