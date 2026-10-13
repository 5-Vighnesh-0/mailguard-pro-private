"""
test_store.py — Shared caches and counters, with and without Redis (fakeredis).
"""

import fakeredis
import pytest
from email_checker import store
from email_checker.domain_limiter import DomainRateLimiter


@pytest.fixture
def fake_redis():
    server = fakeredis.FakeServer()
    store.set_client_for_tests(fakeredis.FakeRedis(server=server))
    yield server
    store.set_client_for_tests(None)


@pytest.fixture
def no_redis():
    store.set_client_for_tests(None)
    yield


class TestSharedCache:
    def test_memory_fallback(self, no_redis):
        c = store.SharedCache("t", ttl=60)
        c.set("k", {"a": [1, 2]})
        assert c.get("k") == {"a": [1, 2]}
        c.clear()
        assert c.get("k") is None

    def test_two_workers_share_one_redis(self, fake_redis):
        worker_a = store.SharedCache("scan", ttl=60)
        worker_b = store.SharedCache("scan", ttl=60)  # separate process, same Redis
        worker_a.set("example.com|", {"score": 80})
        assert worker_b.get("example.com|") == {"score": 80}

    def test_ttl_is_applied(self, fake_redis):
        store.SharedCache("dns", ttl=42).set("TXT:example.com", ["v=spf1 -all"])
        client = store.redis_client()
        assert 0 < client.ttl("mailguard:dns:TXT:example.com") <= 42

    def test_clear_only_touches_own_namespace(self, fake_redis):
        a, b = store.SharedCache("dns", ttl=60), store.SharedCache("scan", ttl=60)
        a.set("x", 1)
        b.set("x", 2)
        a.clear()
        assert a.get("x") is None and b.get("x") == 2

    def test_redis_errors_become_cache_misses(self):
        class Broken:
            def get(self, *a, **k):
                raise ConnectionError("down")

            def set(self, *a, **k):
                raise ConnectionError("down")

        store.set_client_for_tests(Broken())
        try:
            c = store.SharedCache("t", ttl=60)
            c.set("k", 1)  # must not raise
            assert c.get("k") is None
        finally:
            store.set_client_for_tests(None)


class TestCounters:
    def test_domain_limit_is_shared_across_workers(self, fake_redis):
        worker_a, worker_b = DomainRateLimiter(max_per_domain=3), DomainRateLimiter(max_per_domain=3)
        assert [worker_a.allow("example.com"), worker_b.allow("example.com"), worker_a.allow("example.com")] == [True, True, True]
        assert worker_b.allow("example.com") is False  # 4th scan, even from another worker
        assert worker_a.allow("other.example") is True

    def test_memory_counter(self, no_redis):
        lim = DomainRateLimiter(max_per_domain=2)
        assert [lim.allow("d.example"), lim.allow("d.example"), lim.allow("d.example")] == [True, True, False]

    def test_counter_fails_open(self):
        class Broken:
            def pipeline(self):
                raise ConnectionError("down")

        store.set_client_for_tests(Broken())
        try:
            assert DomainRateLimiter(max_per_domain=1).allow("x.example") is True
        finally:
            store.set_client_for_tests(None)


class TestMetrics:
    def test_counts_from_two_workers_add_up_in_redis(self, fake_redis):
        from email_checker import metrics

        metrics.reset()
        metrics.inc("mailguard_scans_total", outcome="ok")  # worker A
        metrics.inc("mailguard_scans_total", outcome="ok")  # worker B (same Redis)
        metrics.observe("mailguard_scan_seconds", 1.5)
        text = metrics.render()
        assert 'mailguard_scans_total{outcome="ok"} 2' in text
        assert 'mailguard_scan_seconds_bucket{le="2"} 1' in text
        assert "mailguard_scan_seconds_count 1" in text
        metrics.reset()

    def test_in_memory_without_redis(self, no_redis):
        from email_checker import metrics

        metrics.reset()
        metrics.inc("mailguard_cache_total", result="hit")
        assert 'mailguard_cache_total{result="hit"} 1' in metrics.render()
        metrics.reset()


def test_redis_url_survives_common_paste_mistakes(monkeypatch):
    # A pasted `redis-cli ...` line or a non-redis URL used to crash startup
    from email_checker.store import redis_url

    for raw, want in [
        ("", ""),
        ("rediss://default:pw@h.upstash.io:6379", "rediss://default:pw@h.upstash.io:6379"),
        ("redis-cli --tls -u redis://default:pw@h.upstash.io:6379", "rediss://default:pw@h.upstash.io:6379"),
        ("https://h.upstash.io", ""),
    ]:
        monkeypatch.setenv("REDIS_URL", raw)
        assert redis_url() == want, raw
