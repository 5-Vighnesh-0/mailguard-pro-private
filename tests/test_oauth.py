import base64
import hashlib
import secrets
import time
from urllib.parse import parse_qs, urlsplit

import app as app_module
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from email_checker import oauth
from email_checker.rate_limiter import limiter

APP = "mailguard://auth"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("GITHUB_CLIENT_ID", "cid")
    monkeypatch.setenv("GITHUB_CLIENT_SECRET", "secret")
    monkeypatch.setenv("APPLE_AUDIENCES", "com.mailguard.app")
    monkeypatch.setenv("APP_REDIRECT_PREFIXES", "mailguard://")
    app_module.app.config["TESTING"] = True
    limiter.enabled = False
    yield app_module.app.test_client()
    limiter.enabled = True


def pkce():
    verifier = secrets.token_urlsafe(48)
    return verifier, base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()


def login(client, monkeypatch, subject="42", email="dev@example.com"):
    monkeypatch.setattr(oauth, "exchange", lambda p, code: (subject, email))
    verifier, challenge = pkce()
    r = client.get("/api/auth/oauth/github/start", query_string={"redirect": APP, "challenge": challenge})
    assert r.status_code == 302 and r.location.startswith("https://github.com/login/oauth/authorize")
    state = parse_qs(urlsplit(r.location).query)["state"][0]
    back = client.get("/api/auth/oauth/github/callback", query_string={"code": "c", "state": state})
    assert back.location.startswith(APP + "?")
    q = parse_qs(urlsplit(back.location).query)
    return q, verifier, state


def test_oauth_round_trip_needs_the_apps_verifier(client, monkeypatch):
    assert client.get("/api/auth/providers").get_json()["providers"] == ["github", "apple"]
    q, verifier, state = login(client, monkeypatch)
    code = q["code"][0]
    assert client.post("/api/auth/oauth/finish", json={"code": code, "verifier": pkce()[0]}).status_code == 401  # wrong verifier burns it
    q, verifier, state = login(client, monkeypatch)
    r = client.post("/api/auth/oauth/finish", json={"code": q["code"][0], "verifier": verifier})
    assert r.status_code == 200 and r.get_json()["user"]["email"] == "dev@example.com"
    assert client.post("/api/auth/oauth/finish", json={"code": q["code"][0], "verifier": verifier}).status_code == 401  # single use
    assert client.get("/api/auth/oauth/github/callback", query_string={"code": "c", "state": state}).status_code == 400  # state replay


def test_oauth_refuses_foreign_redirects_and_unknown_providers(client):
    _, challenge = pkce()
    assert client.get("/api/auth/oauth/github/start", query_string={"redirect": "https://evil.test/x", "challenge": challenge}).status_code == 400
    assert client.get("/api/auth/oauth/github/start", query_string={"redirect": APP, "challenge": "short"}).status_code == 400
    assert client.get("/api/auth/oauth/google/start", query_string={"redirect": APP, "challenge": challenge}).status_code == 404


def test_provider_login_takes_over_a_squatted_password_account(client, monkeypatch):
    squat = client.post("/api/auth/signup", json={"email": "dev@example.com", "password": "attacker pw"}).get_json()["token"]
    q, verifier, _ = login(client, monkeypatch)
    token = client.post("/api/auth/oauth/finish", json={"code": q["code"][0], "verifier": verifier}).get_json()["token"]
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {squat}"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "dev@example.com", "password": "attacker pw"}).status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).get_json()["user"]["email"] == "dev@example.com"


def test_new_provider_login_without_email_is_refused(client, monkeypatch):
    q, _, _ = login(client, monkeypatch, subject="7", email=None)
    assert "error" in q and "email" in q["error"][0]


def test_apple_token_checks(client, monkeypatch):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    class Keys:
        def get_signing_key_from_jwt(self, token):
            return type("K", (), {"key": key.public_key()})()

    monkeypatch.setattr(oauth, "_apple_keys", Keys())
    now = int(time.time())
    claims = {"iss": "https://appleid.apple.com", "aud": "com.mailguard.app", "sub": "apple-1", "email": "a@privaterelay.appleid.com", "email_verified": "true", "iat": now, "exp": now + 600}
    good = jwt.encode(claims, key, algorithm="RS256")
    r = client.post("/api/auth/apple", json={"identity_token": good})
    assert r.status_code == 200 and r.get_json()["user"]["email"] == "a@privaterelay.appleid.com"
    for bad in ({**claims, "aud": "someone.else"}, {**claims, "iss": "https://evil.test"}, {**claims, "exp": now - 10}):
        assert client.post("/api/auth/apple", json={"identity_token": jwt.encode(bad, key, algorithm="RS256")}).status_code == 401
    # Later Apple logins may omit the email; the identity alone signs in
    again = jwt.encode({k: v for k, v in claims.items() if k not in ("email", "email_verified")}, key, algorithm="RS256")
    assert client.post("/api/auth/apple", json={"identity_token": again}).get_json()["user"]["email"] == "a@privaterelay.appleid.com"


def test_an_abandoned_hand_off_holds_no_session(client, monkeypatch):
    # audit L3: the pending row keeps only the user id; the session is made at /finish
    from email_checker.db import connect

    login(client, monkeypatch)
    with connect() as conn:
        rows = [r["data"] for r in conn.execute("SELECT data FROM oauth_pending").fetchall()]
        sessions = conn.execute("SELECT COUNT(*) AS n FROM sessions").fetchone()["n"]
    assert rows and not any("token" in d for d in rows)
    assert sessions == 0


def test_only_the_exact_app_route_may_receive_codes(monkeypatch):
    # audit M1: exact match, so nothing else under the scheme gets a hand-off code
    monkeypatch.setenv("APP_REDIRECT_PREFIXES", "mailguard://auth")
    assert oauth.redirect_allowed("mailguard://auth")
    for bad in ("mailguard://auth.evil", "mailguard://other", "mailguard://auth/x", "exp://1.2.3.4:8081/--/auth"):
        assert not oauth.redirect_allowed(bad), bad
    monkeypatch.setenv("APP_REDIRECT_PREFIXES", "mailguard://")  # the old setting still means only /auth
    assert oauth.redirect_allowed("mailguard://auth") and not oauth.redirect_allowed("mailguard://other")
    monkeypatch.setenv("APP_REDIRECT_PREFIXES", "mailguard://auth, exp://*")  # explicit dev prefix
    assert oauth.redirect_allowed("exp://1.2.3.4:8081/--/auth")
