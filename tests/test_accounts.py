import app as app_module
import pytest
from email_checker.rate_limiter import limiter
from email_checker import accounts


@pytest.fixture
def client():
    app_module.app.config["TESTING"] = True
    limiter.enabled = False
    yield app_module.app.test_client()
    limiter.enabled = True


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_account_lifecycle(client):
    r = client.post("/api/auth/signup", json={"email": "Owner@Example.com", "password": "correct horse"})
    assert r.status_code == 201
    token = r.get_json()["token"]
    assert r.get_json()["user"]["email"] == "owner@example.com"

    # Duplicate, weak password, bad email
    assert client.post("/api/auth/signup", json={"email": "owner@example.com", "password": "another pw"}).status_code == 400
    assert client.post("/api/auth/signup", json={"email": "new@example.com", "password": "short"}).status_code == 400
    assert client.post("/api/auth/signup", json={"email": "nope", "password": "long enough"}).status_code == 400

    # Wrong password and unknown email give the same answer
    bad = client.post("/api/auth/login", json={"email": "owner@example.com", "password": "wrong password"})
    unknown = client.post("/api/auth/login", json={"email": "ghost@example.com", "password": "wrong password"})
    assert bad.status_code == unknown.status_code == 401
    assert bad.get_json() == unknown.get_json()

    # History sync: newest scan per domain wins, stale writes are ignored
    client.post("/api/me/scans", json={"domain": "stripe.com", "score": 70, "grade": "C", "scanned_at": 100}, headers=auth(token))
    client.post("/api/me/scans", json={"domain": "stripe.com", "score": 77, "grade": "C", "scanned_at": 200}, headers=auth(token))
    client.post("/api/me/scans", json={"domain": "stripe.com", "score": 10, "grade": "F", "scanned_at": 150}, headers=auth(token))
    assert client.post("/api/me/scans", json={"domain": "stripe.com", "score": 500, "grade": "C", "scanned_at": 1}, headers=auth(token)).status_code == 400

    # A second device signs in and sees the same history
    token2 = client.post("/api/auth/login", json={"email": "OWNER@example.com", "password": "correct horse"}).get_json()["token"]
    scans = client.get("/api/me/scans", headers=auth(token2)).get_json()["scans"]
    assert [(s["domain"], s["score"]) for s in scans] == [("stripe.com", 77)]

    # Signed-out tokens stop working; others keep working
    client.post("/api/auth/logout", headers=auth(token))
    assert client.get("/api/auth/me", headers=auth(token)).status_code == 401
    assert client.get("/api/auth/me", headers=auth(token2)).status_code == 200
    assert client.get("/api/me/scans").status_code == 401

    # Deleting the account removes it entirely
    assert client.delete("/api/auth/me", headers=auth(token2)).status_code == 200
    assert client.get("/api/auth/me", headers=auth(token2)).status_code == 401
    assert client.post("/api/auth/login", json={"email": "owner@example.com", "password": "correct horse"}).status_code == 401


def test_profile_name_methods_and_password_change(client):
    t = client.post("/api/auth/signup", json={"email": "p@example.com", "password": "first password"}).get_json()["token"]
    other = client.post("/api/auth/login", json={"email": "p@example.com", "password": "first password"}).get_json()["token"]
    me = client.get("/api/auth/me", headers=auth(t)).get_json()["user"]
    assert me["name"] is None and me["methods"] == ["password"] and me["scans"] == 0 and me["created_at"] > 0 and "id" not in me

    r = client.patch("/api/auth/me", json={"name": "  Vighnesh   Nair "}, headers=auth(t))
    assert r.status_code == 200 and r.get_json()["user"]["name"] == "Vighnesh Nair"
    assert client.patch("/api/auth/me", json={"name": "x" * 41}, headers=auth(t)).status_code == 400
    assert client.patch("/api/auth/me", json={"name": ""}, headers=auth(t)).get_json()["user"]["name"] is None

    assert client.post("/api/auth/password", json={"current": "wrong one", "new": "second password"}, headers=auth(t)).status_code == 400
    assert client.post("/api/auth/password", json={"current": "first password", "new": "second password"}, headers=auth(t)).status_code == 200
    assert client.get("/api/auth/me", headers=auth(t)).status_code == 200  # this device stays signed in
    assert client.get("/api/auth/me", headers=auth(other)).status_code == 401  # other devices signed out
    assert client.post("/api/auth/login", json={"email": "p@example.com", "password": "second password"}).status_code == 200


def test_wrong_passwords_back_off_per_email(monkeypatch):
    # audit L6: a per-email throttle that holds across IPs and workers
    t = [1_000_000]
    monkeypatch.setattr(accounts.time, "time", lambda: t[0])
    accounts.sign_up("s@example.com", "right password")
    for _ in range(accounts.LOGIN_FREE_FAILURES):
        with pytest.raises(accounts.AccountError, match="incorrect"):
            accounts.sign_in("s@example.com", "wrong password")
    with pytest.raises(accounts.AccountError, match="Too many"):
        accounts.sign_in("s@example.com", "right password")  # even the right one waits
    t[0] += 61
    assert accounts.sign_in("s@example.com", "right password")["token"]
    # unknown emails get the same treatment, so the throttle reveals nothing
    for _ in range(accounts.LOGIN_FREE_FAILURES):
        with pytest.raises(accounts.AccountError, match="incorrect"):
            accounts.sign_in("nobody@example.com", "x" * 10)
    with pytest.raises(accounts.AccountError, match="Too many"):
        accounts.sign_in("nobody@example.com", "x" * 10)


def test_deleting_an_account_removes_its_counters():
    from email_checker.db import connect

    accounts.sign_up("gone@example.com", "right password")
    with pytest.raises(accounts.AccountError):
        accounts.sign_in("gone@example.com", "wrong password")
    with connect() as conn:
        uid = conn.execute("SELECT id FROM users WHERE email = ?", ("gone@example.com",)).fetchone()["id"]
        assert conn.execute("SELECT COUNT(*) AS n FROM login_failures").fetchone()["n"] == 1
    accounts.delete_account(uid)
    with connect() as conn:
        for table in ("users", "email_codes", "code_attempts", "login_failures"):
            assert conn.execute(f"SELECT COUNT(*) AS n FROM {table} WHERE email = ?", ("gone@example.com",)).fetchone()["n"] == 0, table
