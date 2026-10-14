"""
test_usage.py — Anonymous daily usage counters.
"""

import app as app_module
import pytest
from email_checker import usage
from email_checker.rate_limiter import limiter


@pytest.fixture
def client():
    app_module.app.config["TESTING"] = True
    limiter.enabled = False
    yield app_module.app.test_client()
    limiter.enabled = True


def test_client_events_are_allowlisted(client):
    for e in ("view:/results/:domain", "view:/results/:domain", "record_copied", "view:/results/stripe.com", "made-up"):
        assert client.post("/api/event", json={"event": e}).status_code == 204
    totals = usage.summary(1)["totals"]
    assert totals == {"view:/results/:domain": 2, "record_copied": 1}  # a real domain or unknown name is never stored


def test_successful_actions_are_counted_server_side(client):
    client.post("/api/auth/signup", json={"email": "u@example.com", "password": "long enough"})
    client.post("/api/auth/signup", json={"email": "u@example.com", "password": "long enough"})  # 400: not counted
    assert usage.summary(1)["totals"].get("signup") == 1


def test_usage_needs_the_metrics_token(client, monkeypatch):
    assert client.get("/api/usage").status_code == 401  # no token configured: closed
    monkeypatch.setenv("METRICS_TOKEN", "t0ken")
    assert client.get("/api/usage", headers={"Authorization": "Bearer wrong"}).status_code == 401
    r = client.get("/api/usage?days=7", headers={"Authorization": "Bearer t0ken"})
    assert r.status_code == 200 and "totals" in r.get_json()
