"""
test_api.py — HTTP-level behaviour: deadline, log injection, metrics, headers (offline).
"""

import asyncio
import time

import app as app_module
import pytest


@pytest.fixture
def client():
    app_module.app.config["TESTING"] = True
    return app_module.app.test_client()


def test_slow_analyzer_hits_deadline(monkeypatch):
    monkeypatch.setattr(app_module, "SCAN_DEADLINE", 0.3)
    for name in ("analyze_spf", "analyze_dmarc", "analyze_mx", "analyze_blacklists"):
        monkeypatch.setattr(app_module, name, lambda d: {"exists": True, "raw_record": "", "analysis": {}, "issues": [], "score": 1, "max_score": 1})
    monkeypatch.setattr(app_module, "analyze_dkim", lambda d, extra_selectors=None: time.sleep(2))
    start = time.time()
    results = asyncio.run(app_module._run_all_analyzers("example.com"))
    assert time.time() - start < 1.5
    assert results["dkim"]["analysis"]["timed_out"] is True
    assert results["spf"]["exists"] is True


def test_audit_log_cannot_be_forged(client, monkeypatch):
    logged = []
    monkeypatch.setattr(app_module, "log_audit_event", lambda **k: logged.append(k["details"]))
    client.post("/api/scan", json={"domain": "x\nIP=1.2.3.4 | Event=admin_login"})
    assert "\n" not in logged[0] and "\\n" in logged[0]


def test_security_headers(client):
    r = client.get("/api/health")
    csp = r.headers["Content-Security-Policy"]
    assert "object-src 'none'" in csp and "frame-ancestors 'none'" in csp and "script-src 'self'" in csp
    assert r.headers["Cross-Origin-Opener-Policy"] == "same-origin"
    assert r.headers["X-Content-Type-Options"] == "nosniff"


def test_metrics_require_token_when_set(client, monkeypatch):
    monkeypatch.setenv("METRICS_TOKEN", "s3cret")
    assert client.get("/api/metrics").status_code == 401
    ok = client.get("/api/metrics", headers={"Authorization": "Bearer s3cret"})
    assert ok.status_code == 200 and ok.content_type.startswith("text/plain")


def test_unknown_api_route_is_json_404(client):
    r = client.get("/api/does-not-exist")
    assert r.status_code == 404 and r.get_json()["error"]


def test_scan_rejects_bad_domain(client):
    r = client.post("/api/scan", json={"domain": "not a domain"})
    assert r.status_code == 400 and "Invalid domain" in r.get_json()["error"]


@pytest.mark.parametrize("target", [
    "127.0.0.1", "127.1", "2130706433", "0177.0.0.1", "0x7f000001", "0x7f.0.0.1",
    "169.254.169.254", "10.0.0.1", "localhost", "[::1]", "::1", "::ffff:127.0.0.1",
])
def test_scan_rejects_ssrf_targets(client, target):
    """SSRF: IP literals in any encoding, and names that aren't public domains, never reach DNS."""
    r = client.post("/api/scan", json={"domain": target})
    assert r.status_code == 400, target


def test_scan_rejects_domain_resolving_to_private_ip(client, monkeypatch):
    """SSRF via DNS: a public-looking name that points at an internal address is refused."""
    import socket
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [(None, None, None, None, ("10.1.2.3", 0))])
    r = client.post("/api/scan", json={"domain": "internal.example.com"})
    assert r.status_code == 400 and "private IP" in r.get_json()["error"]


def test_scan_is_rate_limited_per_client(client, monkeypatch):
    """DoS: the 21st scan from one address within a minute gets 429; another address is unaffected."""
    monkeypatch.setattr(app_module, "validate_domain_safe", lambda d: d)
    monkeypatch.setattr(app_module, "get_assessment", lambda d, **k: {"domain": d})
    codes = [client.post("/api/scan", json={"domain": "example.com"}, environ_overrides={"REMOTE_ADDR": "203.0.113.77"}).status_code
             for _ in range(21)]
    assert 429 not in codes[:20] and codes[20] == 429
    other = client.post("/api/scan", json={"domain": "example.com"}, environ_overrides={"REMOTE_ADDR": "203.0.113.78"})
    assert other.status_code != 429


def test_api_keys_plain_and_hashed(monkeypatch):
    import hashlib

    from email_checker import auth

    monkeypatch.setattr(auth, "API_KEYS", f"ci:plain-secret, ops:sha256:{hashlib.sha256(b'hashed-secret').hexdigest()}")
    assert auth.verify_api_key("ci", "plain-secret")
    assert auth.verify_api_key("ops", "hashed-secret")
    assert not auth.verify_api_key("ops", "wrong")
    assert not auth.verify_api_key("ci", "hashed-secret")
    assert not auth.verify_api_key("", "")


def test_keyed_api_disabled_without_keys(client, monkeypatch):
    from email_checker import auth

    monkeypatch.setattr(auth, "API_KEYS", "")
    assert client.get("/api/check/example.com", headers={"X-API-Key": "a", "X-API-Secret": "b"}).status_code == 401


def test_cold_benchmark_does_not_block(client, monkeypatch):
    import threading

    gate = threading.Event()

    def slow_build():
        gate.wait(5)
        return {"generated_at": 1, "elapsed_seconds": 0, "domains": []}

    monkeypatch.setattr(app_module, "_run_benchmark", slow_build)
    monkeypatch.setattr(app_module, "_last_benchmark", None, raising=False)
    app_module.benchmark_cache.clear()
    t = time.monotonic()
    r = client.get("/api/benchmark")
    assert time.monotonic() - t < 1 and r.status_code == 503 and r.headers["Retry-After"] == "60"
    gate.set()
    for _ in range(50):
        r = client.get("/api/benchmark")
        if r.status_code == 200:
            break
        time.sleep(0.05)
    assert r.status_code == 200 and r.get_json()["domains"] == []
    app_module.benchmark_cache.clear()  # don't leak the stub into later tests


def test_report_has_four_scored_checks_plus_blocklists(monkeypatch):
    monkeypatch.setattr(app_module, "SCAN_DEADLINE", 0.5)
    stub = {"exists": False, "raw_record": "", "analysis": {}, "score": 0, "max_score": 10,
            "issues": [{"type": "no_record", "severity": "high", "description": "missing"}]}
    for name in ("analyze_spf", "analyze_dmarc", "analyze_mx"):
        monkeypatch.setattr(app_module, name, lambda d: dict(stub))
    monkeypatch.setattr(app_module, "analyze_dkim", lambda d, extra_selectors=None: dict(stub))
    listed = {"exists": True, "raw_record": "", "score": 0, "max_score": 10,
              "analysis": {"blacklisted": [{"ip": "192.0.2.1", "blacklist": "zen.spamhaus.org"}]},
              "issues": [{"type": "blacklisted", "severity": "critical", "description": "listed"}]}
    monkeypatch.setattr(app_module, "analyze_blacklists", lambda d: dict(listed))
    report = app_module._assess("example.com")
    four = {"spf", "dkim", "dmarc", "mx"}
    assert set(report["results"]) == four | {"blacklist"}
    # Blocklists are reported but unscored: they only cap the grade
    assert set(report["overall"]["components"]) == set(report["overall"]["breakdown"]) == four
    assert "blacklisted" in {c["id"] for c in report["overall"]["caps"]}
    assert {r["source"] for r in report["recommendations"]} <= four | {"blacklist"}
    assert {g["id"] for g in report["generated_records"]} <= {"spf", "dmarc"}
