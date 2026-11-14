"""Load test: many scans at once through the production scan engine (live DNS).

For each concurrency level, the cache is cleared and the 20 benchmark domains are scanned with
that many scans in flight at once. This measures the engine (analyzers, DNS layer, scoring), not
HTTP or the per-IP rate limits, which would refuse a single client's burst on purpose.

    venv/bin/python eval_load.py         # -> eval_load.json
"""
import asyncio
import json
import os
import statistics
import time
from concurrent.futures import ThreadPoolExecutor

os.environ["REDIS_URL"] = ""
os.environ.pop("DATABASE_URL", None)

from app import _run_all_analyzers, build_report  # noqa: E402
from email_checker.cache import dns_cache  # noqa: E402
from email_checker.real_world_benchmark import TOP_DOMAINS  # noqa: E402

LEVELS = (1, 5, 10, 20)


def scan(domain: str) -> tuple:
    t0 = time.perf_counter()
    results = asyncio.run(_run_all_analyzers(domain))
    report = build_report(domain, results, 0)  # build_report only: no history write
    return (time.perf_counter() - t0) * 1000, report["overall"]["grade"] == "?"


def p95(xs):
    return sorted(xs)[max(0, int(len(xs) * 0.95) - 1)]  # nearest rank


def run():
    out = []
    for n in LEVELS:
        dns_cache.clear()
        t0 = time.perf_counter()
        with ThreadPoolExecutor(n) as pool:
            done = list(pool.map(scan, TOP_DOMAINS))
        wall = time.perf_counter() - t0
        lat = [ms for ms, _ in done]
        row = {"concurrency": n, "scans": len(done), "wall_s": round(wall, 2),
               "scans_per_s": round(len(done) / wall, 2), "p50_ms": round(statistics.median(lat)),
               "p95_ms": round(p95(lat)), "max_ms": round(max(lat)), "incomplete": sum(i for _, i in done)}
        print(row, flush=True)
        out.append(row)
    return out


if __name__ == "__main__":
    rows = run()
    json.dump({"generated_at": int(time.time()), "levels": rows}, open("eval_load.json", "w"), indent=2)
