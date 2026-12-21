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


def test_audit_files_older_than_retention_are_deleted(tmp_path):
    from email_checker import audit

    now = time.mktime((2026, 9, 28, 12, 0, 0, 0, 0, -1))
    for day in ("2026-08-01", "2026-08-29", "2026-08-30", "2026-09-28"):
        (tmp_path / f"audit-{day}.log").write_text("x\n")
    removed = audit.prune(str(tmp_path), 30, now=now)
    assert sorted(p.rsplit("audit-", 1)[1] for p in removed) == ["2026-08-01.log", "2026-08-29.log"]
    assert sorted(f.name for f in tmp_path.iterdir()) == ["audit-2026-08-30.log", "audit-2026-09-28.log"]


def test_ready_fails_when_file_descriptors_run_low(client, monkeypatch):
    from email_checker import metrics

    monkeypatch.setattr(metrics, "open_files", lambda: (900, 1024))
    r = client.get("/api/ready")
    assert r.status_code == 503 and r.get_json()["checks"]["open_files"] == "fail: 900/1024 in use"
    assert client.get("/api/health").status_code == 503
    monkeypatch.setattr(metrics, "open_files", lambda: (40, 1024))
    assert client.get("/api/health").status_code == 200


def test_production_warnings_flag_laptop_settings(monkeypatch):
    import wsgi

    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("MAIL_BACKEND", "console")
    monkeypatch.setenv("PUBLIC_BASE_URL", "http://127.0.0.1:5002")
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    assert len(wsgi.production_warnings()) == 4
    monkeypatch.setenv("MAIL_BACKEND", "smtp")
    monkeypatch.setenv("PUBLIC_BASE_URL", "https://mailguard.example.com")
    monkeypatch.setenv("SENTRY_DSN", "https://k@o0.ingest.sentry.io/0")
    assert [w.split(" ")[0] for w in wsgi.production_warnings()] == ["DATABASE_URL"]


def test_cold_benchmark_does_not_block(client, monkeypatch):
    import threading

    gate = threading.Event()

    def slow_build():
        gate.wait(5)
        return {"generated_at": 1, "elapsed_seconds": 0, "domains": []}

    monkeypatch.setattr(app_module, "_run_benchmark", slow_build)
    app_module.benchmark_cache.clear()
    t = time.monotonic()
    r = client.get("/api/benchmark")
    assert time.monotonic() - t < 1 and r.status_code == 503 and r.headers["Retry-After"] == "15"
    gate.set()
    for _ in range(50):
        r = client.get("/api/benchmark")
        if r.status_code == 200:
            break
        time.sleep(0.05)
    assert r.status_code == 200 and r.get_json()["domains"] == []
    app_module.benchmark_cache.clear()  # don't leak the stub into later tests


def test_benchmark_serves_the_last_copy_after_a_restart(client, monkeypatch):
    # Restart: the 6-hour copy has expired but the month-long "last" copy is still in the shared
    # cache, so visitors get it instantly while a rebuild runs (no 503, no Retry button)
    started = []
    monkeypatch.setattr(app_module.threading, "Thread", lambda target, daemon: type("T", (), {"start": lambda self: started.append(1)})())
    app_module.benchmark_cache.clear()
    app_module.benchmark_cache.set("last", {"generated_at": 7, "elapsed_seconds": 0, "domains": []}, ttl=60)
    r = client.get("/api/benchmark")
    assert r.status_code == 200 and r.get_json()["generated_at"] == 7
    assert started == [1]  # a fresh build was kicked off in the background
    app_module._benchmark_lock.release()  # the stub never ran the build that would release it
    app_module.benchmark_cache.clear()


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


def test_deep_health_reports_dependencies_without_failing_liveness(client, monkeypatch):
    import app as app_module

    app_module._deep["at"] = 0
    monkeypatch.setenv("REDIS_URL", "https://not-redis.example")
    r = client.get("/api/health?deep=1")
    assert r.status_code == 200
    checks = r.get_json()["checks"]
    assert checks["database"].startswith("ok") and checks["redis"].startswith("error")
    assert "not-redis" not in r.get_data(as_text=True)  # never echoes the configured value
    assert "checks" not in client.get("/api/health").get_json()


def test_client_error_reports_are_capped_and_never_fail(client, caplog):
    r = client.post("/api/client-error", json={"source": "web", "message": "x" * 5000, "path": "/monitor/secret?confirm=1"})
    assert r.status_code == 204
    assert client.post("/api/client-error", data="not json").status_code == 204
    assert "secret" not in caplog.text and "/monitor/[token]" in caplog.text


def test_security_txt_follows_rfc_9116(client, monkeypatch):
    monkeypatch.setenv("PUBLIC_BASE_URL", "https://mailguard.example")
    body = client.get("/.well-known/security.txt").get_data(as_text=True)
    assert "Contact: https://mailguard.example/security" in body and "Policy: https://mailguard.example/security" in body
    assert "Expires: 20" in body
    monkeypatch.setenv("SECURITY_CONTACT", "mailto:security@mailguard.example")
    assert "Contact: mailto:security@mailguard.example" in client.get("/.well-known/security.txt").get_data(as_text=True)


def test_report_page_has_its_own_link_preview(client, tmp_path, monkeypatch):
    import app as app_module
    (tmp_path / "index.html").write_text(
        '<title>MailGuard Pro</title><meta name="description" content="Generic" />'
        '<meta property="og:title" content="Generic" /><meta property="og:description" content="Generic" />'
    )
    monkeypatch.setattr(app_module, "FRONTEND_DIST", tmp_path)
    html = client.get("/state-of-email-security").get_data(as_text=True)
    assert "<title>State of email security 2026 · MailGuard Pro</title>" in html
    assert 'og:title" content="State of email security 2026' in html and "100,000 domains" in html
    assert "Generic" not in html
    assert "Generic" in client.get("/benchmark").get_data(as_text=True)  # other pages keep the defaults


def test_benchmark_builds_inside_the_request_on_vercel(client, monkeypatch):
    """Vercel freezes the process after the response, so the benchmark can't be built in the background there."""
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setattr(app_module.benchmark_cache, "get", lambda k: None)
    monkeypatch.setattr(app_module.benchmark_cache, "set", lambda *a, **k: None)
    monkeypatch.setattr(app_module, "_run_benchmark", lambda: {"domains": ["example.com"]})
    r = client.get("/api/benchmark")
    assert r.status_code == 200 and r.get_json() == {"domains": ["example.com"]}
