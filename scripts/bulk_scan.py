"""
bulk_scan.py — Scan many domains with MailGuard's own checks and save one JSON line per domain.

Usage:
    venv/bin/python scripts/bulk_scan.py <domains.txt|tranco.csv> <out.jsonl> [--limit 10000] [--workers 8]

The input is one domain per line, or Tranco's "rank,domain" CSV. Resumable: domains already in
<out.jsonl> are skipped, so a stopped run continues where it left off. Blocklists are left out
(the public DNSBLs refuse bulk lookups, and they don't affect the score).

It never touches live services: REDIS_URL and DATABASE_URL are blanked before the app loads, so
nothing is cached in, or written to, a configured Redis or database.
"""

import os
import sys

# Before any MailGuard import: no shared Redis cache, no history database
os.environ["REDIS_URL"] = ""
os.environ.pop("DATABASE_URL", None)
os.environ.setdefault("MONITOR_DB", "/tmp/mailguard-bulk-scan.db")

import argparse  # noqa: E402
import json  # noqa: E402
import logging  # noqa: E402
import time  # noqa: E402
from concurrent.futures import ThreadPoolExecutor, as_completed  # noqa: E402
from pathlib import Path  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
logging.disable(logging.WARNING)  # analyzer chatter would bury the progress line

from app import build_report  # noqa: E402
from email_checker.dkim_analyzer import analyze_dkim  # noqa: E402
from email_checker.dmarc_analyzer import analyze_dmarc  # noqa: E402
from email_checker.mx_analyzer import analyze_mx  # noqa: E402
from email_checker.spf_analyzer import analyze_spf  # noqa: E402
from email_checker.validators import validate_domain  # noqa: E402


def read_domains(path: str, limit: int) -> list:
    out = []
    for line in Path(path).read_text().splitlines():
        d = line.strip().split(",")[-1].strip().lower().rstrip(".")
        if d and not d.startswith("#"):
            out.append(d)
        if len(out) >= limit:
            break
    return out


def summarize(domain: str) -> dict:
    """Run the four scored checks and keep only what the analysis needs."""
    t = time.monotonic()
    try:
        validate_domain(domain)
    except Exception as e:
        return {"domain": domain, "ok": False, "error": f"invalid: {e}"}
    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = {k: pool.submit(f, domain) for k, f in (("spf", analyze_spf), ("dkim", analyze_dkim), ("dmarc", analyze_dmarc), ("mx", analyze_mx))}
        results = {}
        for k, f in futs.items():
            try:
                results[k] = f.result(timeout=90)
            except Exception as e:
                results[k] = {"exists": False, "analysis": {"error": str(e)[:120]}, "issues": [], "score": 0, "max_score": 0}
    if all(results[k]["analysis"].get("error") for k in ("spf", "dmarc", "mx")):
        return {"domain": domain, "ok": False, "error": "dns_unreachable", "seconds": round(time.monotonic() - t, 1)}
    overall = build_report(domain, results)["overall"]
    spf, dkim, dmarc, mx = (results[k] for k in ("spf", "dkim", "dmarc", "mx"))
    sa, ka, da, ma = (r.get("analysis", {}) for r in (spf, dkim, dmarc, mx))
    return {
        "domain": domain,
        "ok": True,
        "score": overall["overall_score"],
        "grade": overall["grade"],
        "spf": {
            "exists": spf.get("exists", False),
            "all": sa.get("effective_all"),
            "lookups": sa.get("lookup_count"),
            "over_limit": sa.get("exceeds_lookup_limit"),
            "permerror": sa.get("permerror"),
        },
        "dkim": {
            "exists": dkim.get("exists", False),
            "key_bits": ka.get("best_key_length"),
            "zone": ka.get("domainkey_zone"),
            "providers": ka.get("providers", []),
            "selectors": ka.get("selectors_found", []),
            "revoked_only": bool(ka.get("revoked_selectors")),
        },
        "dmarc": {
            "exists": dmarc.get("exists", False),
            "p": da.get("policy"),
            "sp": da.get("subdomain_policy"),
            "pct": da.get("percentage"),
            "rua": bool(da.get("has_reporting")),
        },
        "mx": {"exists": mx.get("exists", False), "servers": ma.get("server_count"), "null_mx": ma.get("null_mx")},
        "issues": sorted({i.get("type") for r in results.values() for i in r.get("issues", []) if i.get("type")}),
        "seconds": round(time.monotonic() - t, 1),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("domains")
    ap.add_argument("out")
    ap.add_argument("--limit", type=int, default=10000)
    ap.add_argument("--workers", type=int, default=8)
    args = ap.parse_args()

    domains = read_domains(args.domains, args.limit)
    out = Path(args.out)
    done = set()
    if out.exists():
        for line in out.read_text().splitlines():
            try:
                done.add(json.loads(line)["domain"])
            except Exception:
                pass
    todo = [d for d in domains if d not in done]
    print(f"{len(domains)} domains, {len(done)} already done, {len(todo)} to scan with {args.workers} workers", flush=True)

    start, n = time.monotonic(), 0
    with out.open("a") as f, ThreadPoolExecutor(max_workers=args.workers) as pool:
        for fut in as_completed({pool.submit(summarize, d): d for d in todo}):
            f.write(json.dumps(fut.result()) + "\n")
            f.flush()  # every finished domain is saved: a stop loses nothing
            n += 1
            if n % 50 == 0 or n == len(todo):
                rate = n / max(time.monotonic() - start, 1)
                eta = (len(todo) - n) / max(rate, 1e-9) / 60
                print(f"{n}/{len(todo)} done, {rate:.1f}/s, ~{eta:.0f} min left", flush=True)


if __name__ == "__main__":
    main()
