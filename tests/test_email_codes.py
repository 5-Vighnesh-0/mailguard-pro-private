import json
import re
from urllib.parse import parse_qs, urlsplit

import app as app_module
import pytest
from email_checker import accounts, mailer, oauth
from email_checker.rate_limiter import limiter


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("MAIL_BACKEND", "console")
    app_module.app.config["TESTING"] = True
    limiter.enabled = False
    mailer.outbox.clear()
    yield app_module.app.test_client()
    limiter.enabled = True


def last_code(to):
    msg = next(m for m in reversed(mailer.outbox) if m["To"] == to)
    return re.search(r"\b(\d{6})\b", msg.get_content()).group(1)


def auth(t):
    return {"Authorization": f"Bearer {t}"}


def test_sign_up_sends_a_code_that_verifies(client):
    r = client.post("/api/auth/signup", json={"email": "v@example.com", "password": "long enough"}).get_json()
    assert r["user"]["verified"] is False
    code = last_code("v@example.com")
    assert client.post("/api/auth/verify", json={"code": "000000" if code != "000000" else "111111"}, headers=auth(r["token"])).status_code == 400
    ok = client.post("/api/auth/verify", json={"code": code}, headers=auth(r["token"]))
    assert ok.status_code == 200 and ok.get_json()["user"]["verified"] is True
    assert client.get("/api/auth/me", headers=auth(r["token"])).get_json()["user"]["verified"] is True


def test_reset_flow_and_same_answer_for_unknown_emails(client):
    old = client.post("/api/auth/signup", json={"email": "r@example.com", "password": "old password"}).get_json()["token"]
    known = client.post("/api/auth/forgot", json={"email": "R@example.com"})
    unknown = client.post("/api/auth/forgot", json={"email": "nobody@example.com"})
    assert known.get_json() == unknown.get_json()
    assert not any(m["To"] == "nobody@example.com" for m in mailer.outbox)
    code = last_code("r@example.com")
    r = client.post("/api/auth/reset", json={"email": "r@example.com", "code": code, "password": "new password"})
    assert r.status_code == 200 and r.get_json()["user"]["verified"] is True
    assert client.get("/api/auth/me", headers=auth(old)).status_code == 401  # other devices signed out
    assert client.post("/api/auth/login", json={"email": "r@example.com", "password": "new password"}).status_code == 200
    assert client.post("/api/auth/reset", json={"email": "r@example.com", "code": code, "password": "again pw!"}).status_code == 400  # single use


def test_code_burns_after_five_wrong_guesses(client, monkeypatch):
    client.post("/api/auth/signup", json={"email": "g@example.com", "password": "long enough"})
    monkeypatch.setattr(accounts, "CODE_RESEND", 0)
    client.post("/api/auth/forgot", json={"email": "g@example.com"})
    code = last_code("g@example.com")
    wrong = f"{(int(code) + 1) % 10**6:06d}"
    for _ in range(5):
        assert client.post("/api/auth/reset", json={"email": "g@example.com", "code": wrong, "password": "new password"}).status_code == 400
    assert client.post("/api/auth/reset", json={"email": "g@example.com", "code": code, "password": "new password"}).status_code == 400


def test_verified_account_keeps_its_password_when_a_provider_links(client, monkeypatch):
    r = client.post("/api/auth/signup", json={"email": "k@example.com", "password": "my password"}).get_json()
    client.post("/api/auth/verify", json={"code": last_code("k@example.com")}, headers=auth(r["token"]))
    monkeypatch.setenv("GITHUB_CLIENT_ID", "cid")
    monkeypatch.setenv("GITHUB_CLIENT_SECRET", "secret")
    monkeypatch.setenv("APP_REDIRECT_PREFIXES", "mailguard://")
    monkeypatch.setattr(oauth, "exchange", lambda p, c: ("99", "k@example.com"))
    start = client.get("/api/auth/oauth/github/start", query_string={"redirect": "mailguard://auth", "challenge": "a" * 43})
    state = parse_qs(urlsplit(start.location).query)["state"][0]
    client.get("/api/auth/oauth/github/callback", query_string={"code": "c", "state": state})
    assert client.get("/api/auth/me", headers=auth(r["token"])).status_code == 200
    assert client.post("/api/auth/login", json={"email": "k@example.com", "password": "my password"}).status_code == 200


def test_brevo_backend_posts_the_message(monkeypatch):
    sent = {}

    class Resp:
        status = 201
        data = b'{"messageId":"<x@relay>"}'

    def fake_request(method, url, body=None, headers=None):
        sent.update(method=method, url=url, body=json.loads(body), headers=headers)
        return Resp()

    monkeypatch.setenv("MAIL_BACKEND", "brevo")
    monkeypatch.setenv("BREVO_API_KEY", "xkeysib-test")
    monkeypatch.setenv("SMTP_FROM", "MailGuard <alerts@example.com>")
    monkeypatch.setattr(mailer._http, "request", fake_request)
    assert mailer.send_mail("user@example.com", "Hello\nInjected: header", "Your code is 123456.") is True
    assert sent["url"] == "https://api.brevo.com/v3/smtp/email" and sent["headers"]["api-key"] == "xkeysib-test"
    assert sent["body"]["sender"] == {"email": "alerts@example.com", "name": "MailGuard"}
    assert sent["body"]["to"] == [{"email": "user@example.com"}]
    assert sent["body"]["subject"] == "Hello Injected: header"  # header-injection guard still applies
    assert sent["body"]["textContent"] == "Your code is 123456."

    Resp.status = 400
    assert mailer.send_mail("user@example.com", "Hi", "x") is False


def _reset(client, code, ip):
    return client.post("/api/auth/reset", json={"email": "b@example.com", "code": code, "password": "new password"}, environ_overrides={"REMOTE_ADDR": ip})


def _wrong(code):
    return f"{(int(code) + 1) % 10**6:06d}"


def test_an_attackers_guesses_do_not_lock_the_owner_out(client):
    # audit L1: wrong guesses from one source no longer lock the address for a day
    client.post("/api/auth/signup", json={"email": "b@example.com", "password": "long enough"})
    client.post("/api/auth/forgot", json={"email": "b@example.com"})
    code = last_code("b@example.com")
    for _ in range(5):
        assert _reset(client, _wrong(code), "203.0.113.9").status_code == 400
    assert _reset(client, code, "203.0.113.9").status_code == 400  # that source is out of guesses
    assert _reset(client, code, "198.51.100.7").status_code == 200  # the owner's code still works


def test_a_code_burns_after_ten_wrong_guesses_in_total(client, monkeypatch):
    client.post("/api/auth/signup", json={"email": "b@example.com", "password": "long enough"})
    monkeypatch.setattr(accounts, "CODE_RESEND", 0)
    client.post("/api/auth/forgot", json={"email": "b@example.com"})
    code = last_code("b@example.com")
    for ip in ("203.0.113.1", "203.0.113.2"):
        for _ in range(5):
            _reset(client, _wrong(code), ip)
    assert _reset(client, code, "198.51.100.7").status_code == 400
    # but a fresh code works straight away: no day-long lock
    client.post("/api/auth/forgot", json={"email": "b@example.com"})
    assert _reset(client, last_code("b@example.com"), "198.51.100.7").status_code == 200


def test_a_code_that_could_not_be_mailed_does_not_replace_the_owners(client, monkeypatch):
    client.post("/api/auth/signup", json={"email": "b@example.com", "password": "long enough"})
    monkeypatch.setattr(accounts, "CODE_RESEND", 0)
    client.post("/api/auth/forgot", json={"email": "b@example.com"})
    code = last_code("b@example.com")
    monkeypatch.setattr(accounts, "send_mail", lambda *a, **k: False)  # e.g. the address's mail budget is used up
    client.post("/api/auth/forgot", json={"email": "b@example.com"})
    assert _reset(client, code, "198.51.100.7").status_code == 200
