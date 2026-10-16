"""
compare_sample.py — Check a random sample of bulk-scan results against checkdmarc (task 5).

Usage:
    venv/bin/python scripts/compare_sample.py data/scan-10k.jsonl data/compare-500.json [--n 500] [--seed 7] [--recheck]

--recheck re-scans every disagreeing domain live with today's analyzers, so a DNS hiccup on scan
day (or a bug fixed since) isn't counted as a disagreement. Both before and after are kept.

Uses eval_reference.py's reference (checkdmarc for SPF/DMARC/MX, a _domainkey probe for DKIM)
and compares fact by fact with what the bulk scan recorded. Writes every disagreement for review.
Like bulk_scan.py, it blanks REDIS_URL and DATABASE_URL first, so it never touches live services.
"""

import os
import sys

os.environ["REDIS_URL"] = ""
os.environ.pop("DATABASE_URL", None)

import argparse  # noqa: E402
import json  # noqa: E402
import logging  # noqa: E402
import random  # noqa: E402
from concurrent.futures import ThreadPoolExecutor, as_completed  # noqa: E402
from pathlib import Path  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
logging.disable(logging.WARNING)

from eval_reference import QUALIFIER, reference  # noqa: E402
from scripts.bulk_scan import summarize  # noqa: E402

FACTS = ["spf", "spf_valid", "spf_lookups", "spf_all", "dmarc", "dmarc_policy", "mx_count", "dkim"]


def ours(row: dict) -> dict:
    spf, dkim, dmarc, mx = row["spf"], row["dkim"], row["dmarc"], row["mx"]
    return {
        "spf": spf["exists"],
        "spf_valid": spf["exists"] and not spf.get("permerror"),
        "spf_lookups": spf.get("lookups") if spf["exists"] else None,
        "spf_all": QUALIFIER.get(spf.get("all"), spf.get("all")) if spf["exists"] else None,
        "dmarc": dmarc["exists"],
        "dmarc_policy": dmarc.get("p") if dmarc["exists"] else None,
        "mx_count": mx.get("servers") or 0,
        # keys published, verified or not (selectors can't be enumerated)
        "dkim": dkim["exists"] or dkim.get("zone") == "present",
    }


def compare(row: dict, recheck: bool = False) -> dict:
    try:
        ref = reference(row["domain"])
    except Exception as e:
        return {"domain": row["domain"], "error": f"reference failed: {str(e)[:100]}"}
    mine = ours(row)
    # Where the reference has no value the fact isn't comparable (e.g. no SPF -> no lookup count)
    if not ref.get("spf"):
        ref["spf_lookups"] = ref["spf_all"] = None
    if not ref.get("dmarc"):
        ref["dmarc_policy"] = None
    diff = {f: {"ours": mine[f], "reference": ref[f]} for f in FACTS if ref.get(f) is not None and mine[f] != ref[f]}
    out = {"domain": row["domain"], "ours": mine, "reference": ref, "diff": diff, "scan_diff": diff}
    if diff and recheck:
        fresh = summarize(row["domain"])
        if fresh.get("ok"):
            mine = ours(fresh)
            out.update(ours=mine, rechecked=True, dkim_zone=fresh["dkim"].get("zone"), dkim_verified=fresh["dkim"]["exists"],
                       diff={f: {"ours": mine[f], "reference": ref[f]} for f in FACTS if ref.get(f) is not None and mine[f] != ref[f]})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("scan")
    ap.add_argument("out")
    ap.add_argument("--n", type=int, default=500)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--recheck", action="store_true")
    args = ap.parse_args()

    rows = [json.loads(line) for line in Path(args.scan).read_text().splitlines()]
    rows = [r for r in rows if r.get("ok")]
    sample = random.Random(args.seed).sample(rows, min(args.n, len(rows)))
    print(f"comparing {len(sample)} of {len(rows)} scanned domains against checkdmarc", flush=True)

    results = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        for i, fut in enumerate(as_completed([pool.submit(compare, r, args.recheck) for r in sample]), 1):
            results.append(fut.result())
            if i % 50 == 0:
                print(f"{i}/{len(sample)}", flush=True)

    done = [r for r in results if "error" not in r]
    agreement = {}
    for f in FACTS:
        comparable = [r for r in done if r["reference"].get(f) is not None]
        agreeing = [r for r in comparable if f not in r["diff"]]
        on_scan_day = [r for r in comparable if f not in r["scan_diff"]]
        agreement[f] = {"agree": len(agreeing), "of": len(comparable), "pct": round(100 * len(agreeing) / max(len(comparable), 1), 1),
                        "pct_scan_day": round(100 * len(on_scan_day) / max(len(comparable), 1), 1)}
    out = {"n": len(sample), "compared": len(done), "reference_errors": len(results) - len(done), "agreement": agreement,
           "disagreements": [r for r in done if r["diff"]]}
    Path(args.out).write_text(json.dumps(out, indent=2))
    print(json.dumps(agreement, indent=1))
    print(f"{len(out['disagreements'])} domains with at least one disagreement -> {args.out}")


if __name__ == "__main__":
    main()
