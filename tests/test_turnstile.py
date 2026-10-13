"""
test_turnstile.py — the Cloudflare Turnstile gate on /api/scan, /api/analyze-email and
/api/dmarc-report (siteverify is mocked; offline).
"""

import io
import json

import app as app_module
import pytest
from email_checker import turnstile

BROWSER = {"Sec-Fetch-Site": "same-origin"}
BAD_SCAN = {"domain": "not a domain"}  # passes the gate -> 400, blocked -> 403


class _Resp:
    def __init__(self, body):
        self.data = json.dumps(body).encode()


@pytest.fixture
def client():
    app_module.app.config["TESTING"] = True
    return app_module.app.test_client()


@pytest.fixture
def siteverify(monkeypatch):
    """Turnstile on, with Cloudflare's answers recorded and scripted."""
    monkeypatch.setenv("TURNSTILE_SECRET", "1x0000000000000000000000000000000AA")  # Cloudflare's always-passes test secret
    calls = []
    answer = {"success": True}

    def fake_request(method, url, fields=None, **kw):
        calls.append(fields)
        return _Resp(answer)

    monkeypatch.setattr(turnstile._http, "request", fake_request)
    return calls, answer


def test_off_when_secret_unset(client, monkeypatch):
    monkeypatch.delenv("TURNSTILE_SECRET", raising=False)
    monkeypatch.setattr(turnstile._http, "request", lambda *a, **k: pytest.fail("siteverify called while off"))
    assert client.post("/api/scan", json=BAD_SCAN, headers=BROWSER).status_code == 400
    assert "challenges.cloudflare.com" not in client.get("/api/health").headers["Content-Security-Policy"]


def test_missing_token_is_403_without_calling_cloudflare(client, siteverify):
    calls, _ = siteverify
    r = client.post("/api/scan", json=BAD_SCAN, headers=BROWSER)
    assert r.status_code == 403 and "bot check" in r.get_json()["error"]
    assert calls == []


def test_invalid_token_is_403(client, siteverify):
    calls, answer = siteverify
    answer.update(success=False, **{"error-codes": ["invalid-input-response"]})
    r = client.post("/api/analyze-email", json={"raw_email": "From: a@b.c\n\nhello there"}, headers={**BROWSER, "X-Turnstile-Token": "bad"})
    assert r.status_code == 403
    assert calls[0]["response"] == "bad" and calls[0]["secret"].startswith("1x0000")


def test_valid_token_passes_and_sends_client_ip(client, siteverify):
    calls, _ = siteverify
    r = client.post("/api/scan", json=BAD_SCAN, headers={**BROWSER, "X-Turnstile-Token": "good"}, environ_base={"REMOTE_ADDR": "203.0.113.9"})
    assert r.status_code == 400  # through the gate, then the normal validation
    assert calls == [{"secret": "1x0000000000000000000000000000000AA", "response": "good", "remoteip": "203.0.113.9"}]


def test_token_in_json_body_and_form_field(client, siteverify):
    calls, _ = siteverify
    assert client.post("/api/scan", json={**BAD_SCAN, "turnstile": "from-json"}, headers=BROWSER).status_code == 400
    upload = {"file": (io.BytesIO(b"<feedback/>"), "report.txt"), "cf-turnstile-response": "from-form"}
    assert client.post("/api/dmarc-report", data=upload, headers=BROWSER).status_code == 400
    assert [c["response"] for c in calls] == ["from-json", "from-form"]


def test_tokens_are_never_cached(client, siteverify):
    calls, _ = siteverify
    for _ in range(2):
        client.post("/api/scan", json=BAD_SCAN, headers={**BROWSER, "X-Turnstile-Token": "same"})
    assert len(calls) == 2  # a replay goes back to Cloudflare, which rejects duplicates


def test_cloudflare_unreachable_fails_closed(client, monkeypatch):
    monkeypatch.setenv("TURNSTILE_SECRET", "s")

    def boom(*a, **k):
        raise TimeoutError

    monkeypatch.setattr(turnstile._http, "request", boom)
    assert client.post("/api/scan", json=BAD_SCAN, headers={**BROWSER, "X-Turnstile-Token": "t"}).status_code == 403


def test_signed_in_account_is_exempt(client, siteverify):
    calls, _ = siteverify
    token = client.post("/api/auth/signup", json={"email": "app@example.com", "password": "correct horse"}).get_json()["token"]
    r = client.post("/api/scan", json=BAD_SCAN, headers={**BROWSER, "Authorization": f"Bearer {token}"})
    assert r.status_code == 400 and calls == []
    # a made-up bearer token is no exemption
    assert client.post("/api/scan", json=BAD_SCAN, headers={**BROWSER, "Authorization": "Bearer nope"}).status_code == 403


def test_non_browser_clients_are_left_to_the_rate_limits(client, siteverify):
    calls, _ = siteverify
    assert client.post("/api/scan", json=BAD_SCAN).status_code == 400  # no Origin / Sec-Fetch-Site: native app, script
    assert client.post("/api/scan", json=BAD_SCAN, headers={"Origin": "https://evil.example"}).status_code == 403
    assert calls == []


def test_csp_allows_the_widget_when_on(client, siteverify):
    csp = client.get("/api/health").headers["Content-Security-Policy"]
    assert "script-src 'self' https://challenges.cloudflare.com" in csp
    assert "frame-src 'self' https://challenges.cloudflare.com" in csp
