"""
store.py — Shared state for multi-worker deployments.

With REDIS_URL set (e.g. redis://localhost:6379/0) caches and counters live
in Redis, so every gunicorn worker and every instance sees the same DNS
cache, scan cache, per-domain limits and benchmark. Without it, each process
keeps its own in-memory copy (fine for a single process or development).

Redis failures never break a request: caches fall back to a miss and the
per-domain limiter fails open, with a warning in the log.
"""

import json
import logging
import os
import re
import threading
import time
from collections import defaultdict

logger = logging.getLogger(__name__)

_client = None
_client_lock = threading.Lock()
_client_checked = False


def redis_url() -> str:
    """REDIS_URL as a usable redis:// or rediss:// URL, or "".

    Pasting Upstash's whole `redis-cli --tls -u redis://...` line used to crash startup (the
    limiter rejects unknown schemes), so the URL is picked out of it; anything else is ignored
    with a log line instead of taking the service down.
    """
    raw = os.getenv("REDIS_URL", "").strip()
    if not raw:
        return ""
    m = re.search(r"rediss?://\S+", raw)
    if not m:
        logger.error("REDIS_URL must start with redis:// or rediss://; ignoring it and using per-process memory.")
        return ""
    url = m.group(0)
    # redis-cli --tls with a redis:// URL means TLS; the Python client needs rediss:// for that
    return "rediss://" + url[len("redis://"):] if "--tls" in raw and url.startswith("redis://") else url


def redis_client():
    """The shared Redis client, or None when REDIS_URL is unset/unreachable."""
    global _client, _client_checked
    if _client_checked:
        return _client
    with _client_lock:
        if _client_checked:
            return _client
        url = redis_url()
        if url:
            try:
                import redis

                client = redis.Redis.from_url(url, socket_timeout=1.0, socket_connect_timeout=1.0)
                client.ping()
                _client = client
                logger.info("Shared state: Redis")
            except Exception as e:
                logger.warning(f"REDIS_URL is set but Redis is unreachable ({e}); using per-process memory.")
        _client_checked = True
        return _client


def set_client_for_tests(client) -> None:
    global _client, _client_checked
    _client, _client_checked = client, True


class SharedCache:
    """Same get/set/clear interface as TTLCache, backed by Redis when available."""

    def __init__(self, namespace: str, ttl: int, capacity: int = 500):
        self.namespace = namespace
        self.ttl = ttl
        # Imported here: cache.py builds its DNS cache from this class, so a
        # module-level import is circular when store is imported first
        from email_checker.cache import TTLCache

        self._local = TTLCache(capacity=capacity, ttl=ttl)

    def _key(self, key: str) -> str:
        return f"mailguard:{self.namespace}:{key}"

    def get(self, key: str):
        client = redis_client()
        if client is None:
            return self._local.get(key)
        try:
            raw = client.get(self._key(key))
            return json.loads(raw) if raw is not None else None
        except Exception as e:
            logger.warning(f"Redis get failed ({e}); treating as cache miss")
            return None

    def set(self, key: str, value, ttl: int | None = None) -> None:
        client = redis_client()
        if client is None:
            self._local.set(key, value, ttl)
            return
        try:
            client.set(self._key(key), json.dumps(value, default=str), ex=max(1, int(ttl if ttl is not None else self.ttl)))
        except Exception as e:
            logger.warning(f"Redis set failed ({e}); value not cached")

    def clear(self) -> None:
        self._local.clear()
        client = redis_client()
        if client is not None:
            try:
                for k in client.scan_iter(match=self._key("*"), count=500):
                    client.delete(k)
            except Exception as e:
                logger.warning(f"Redis clear failed ({e})")

    def __len__(self) -> int:
        return len(self._local)


class WindowCounter:
    """Fixed-window counter: hit(key) returns how many hits this window has seen."""

    def __init__(self, namespace: str, window_seconds: int):
        self.namespace = namespace
        self.window = window_seconds
        self._local = defaultdict(list)
        self._lock = threading.Lock()

    def hit(self, key: str) -> int:
        client = redis_client()
        if client is not None:
            bucket = int(time.time() // self.window)
            rkey = f"mailguard:{self.namespace}:{key}:{bucket}"
            try:
                pipe = client.pipeline()
                pipe.incr(rkey)
                pipe.expire(rkey, self.window + 5)
                count, _ = pipe.execute()
                return int(count)
            except Exception as e:
                logger.warning(f"Redis counter failed ({e}); allowing request")
                return 0
        with self._lock:
            now = time.time()
            hits = [t for t in self._local[key] if now - t < self.window]
            hits.append(now)
            self._local[key] = hits
            return len(hits)
