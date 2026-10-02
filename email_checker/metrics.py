"""
metrics.py — Minimal Prometheus-format metrics, no extra dependencies.

Counters and a latency histogram. With REDIS_URL set they are kept in Redis,
so /api/metrics reports totals across every gunicorn worker and instance;
otherwise each process counts on its own (fine for a single worker).
Exposed at /api/metrics, protected by METRICS_TOKEN when set.
"""

import json
import os
import threading
import time
from collections import defaultdict
from contextlib import contextmanager

_lock = threading.Lock()
_counters: dict = defaultdict(float)
_hist_buckets = (0.25, 0.5, 1, 2, 5, 10, 20)
_hists: dict = {}

HIST_NAMES = {"mailguard_scan_seconds"}

HELP = {
    "mailguard_scans_total": "Domain scans run, by outcome",
    "mailguard_scan_seconds": "Wall time of a full domain scan",
    "mailguard_analyzer_timeouts_total": "Analyzers that missed the scan deadline",
    "mailguard_cache_total": "Scan cache lookups, by result",
    "mailguard_messages_total": "Messages triaged, by verdict",
    "mailguard_dns_queries_total": "DNS queries sent (excluding cache hits), by outcome",
}


_REDIS_KEY = "mailguard:metrics"


def _redis():
    from email_checker.store import redis_client

    return redis_client()


def _field(name: str, labels: tuple) -> str:
    return json.dumps([name, list(labels)])


def inc(name: str, amount: float = 1, **labels) -> None:
    key = (name, tuple(sorted(labels.items())))
    client = _redis()
    if client is not None:
        try:
            client.hincrbyfloat(_REDIS_KEY, _field(*key), amount)
            return
        except Exception:
            pass
    with _lock:
        _counters[key] += amount


def observe(name: str, value: float) -> None:
    client = _redis()
    if client is not None:
        try:
            pipe = client.pipeline()
            for bound in _hist_buckets:
                if value <= bound:
                    pipe.hincrbyfloat(_REDIS_KEY, _field(f"{name}_bucket", (("le", str(bound)),)), 1)
            pipe.hincrbyfloat(_REDIS_KEY, _field(f"{name}_sum", ()), value)
            pipe.hincrbyfloat(_REDIS_KEY, _field(f"{name}_count", ()), 1)
            pipe.execute()
            return
        except Exception:
            pass
    with _lock:
        h = _hists.setdefault(name, {"buckets": [0] * len(_hist_buckets), "sum": 0.0, "count": 0})
        for i, bound in enumerate(_hist_buckets):
            if value <= bound:
                h["buckets"][i] += 1
        h["sum"] += value
        h["count"] += 1


@contextmanager
def timed(name: str):
    start = time.perf_counter()
    try:
        yield
    finally:
        observe(name, time.perf_counter() - start)


def _labels(pairs) -> str:
    return "{" + ",".join(f'{k}="{v}"' for k, v in pairs) + "}" if pairs else ""


def _load_redis():
    """Rebuild counters/histograms from the shared Redis hash."""
    client = _redis()
    if client is None:
        return None
    try:
        raw = client.hgetall(_REDIS_KEY)
    except Exception:
        return None
    counters, hists = defaultdict(float), {}
    for field, value in raw.items():
        name, labels = json.loads(field)
        value = float(value)
        for suffix in ("_bucket", "_sum", "_count"):
            base = name[: -len(suffix)]
            if name.endswith(suffix) and base in HIST_NAMES:
                h = hists.setdefault(base, {"buckets": [0] * len(_hist_buckets), "sum": 0.0, "count": 0})
                if suffix == "_bucket":
                    h["buckets"][[str(b) for b in _hist_buckets].index(dict(labels)["le"])] = value
                elif suffix == "_sum":
                    h["sum"] = value
                else:
                    h["count"] = value
                break
        else:
            counters[(name, tuple(tuple(x) for x in labels))] = value
    return counters, hists


def open_files():
    """(open file descriptors, soft limit) for this process, or None off Linux."""
    try:
        import resource

        return len(os.listdir("/proc/self/fd")), resource.getrlimit(resource.RLIMIT_NOFILE)[0]
    except (ImportError, OSError):
        return None


def render() -> str:
    lines = []
    shared = _load_redis()
    counters, hists = shared if shared is not None else (_counters, _hists)
    with _lock:
        _render(lines, counters, hists)
    fds = open_files()
    if fds:
        # Per worker process; a steady climb is a leak (see the dnspython 2.7 incident)
        lines += ["# HELP mailguard_open_fds Open file descriptors in this worker", "# TYPE mailguard_open_fds gauge", f"mailguard_open_fds {fds[0]}",
                  "# HELP mailguard_max_fds File descriptor limit for this worker", "# TYPE mailguard_max_fds gauge", f"mailguard_max_fds {fds[1]}"]
    return "\n".join(lines) + "\n"


def _render(lines: list, counters: dict, hists: dict) -> None:
    for name in sorted({name for name, _ in counters}):
        lines.append(f"# HELP {name} {HELP.get(name, name)}")
        lines.append(f"# TYPE {name} counter")
        for (n, labels), value in sorted(counters.items()):
            if n == name:
                lines.append(f"{name}{_labels(labels)} {value:g}")
    for name, h in sorted(hists.items()):
        lines.append(f"# HELP {name} {HELP.get(name, name)}")
        lines.append(f"# TYPE {name} histogram")
        for bound, count in zip(_hist_buckets, h["buckets"]):
            lines.append(f'{name}_bucket{{le="{bound}"}} {count:g}')
        lines.append(f'{name}_bucket{{le="+Inf"}} {h["count"]:g}')
        lines.append(f"{name}_sum {h['sum']:.4f}")
        lines.append(f"{name}_count {h['count']:g}")


def reset() -> None:
    with _lock:
        _counters.clear()
        _hists.clear()
    client = _redis()
    if client is not None:
        try:
            client.delete(_REDIS_KEY)
        except Exception:
            pass
