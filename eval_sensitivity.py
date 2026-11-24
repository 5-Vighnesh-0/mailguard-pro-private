"""Score sensitivity: how much do grades depend on the hand-set weights and caps? (live DNS)

Scans each real domain once, keeps the per-check percentages, exclusions and caps, then re-scores the
same evidence under other weightings and cap settings and counts how many letter grades change.
The weights (SPF 30, DMARC 30, DKIM 25, MX 15) and caps are a design choice, not fitted to data, so
the question is whether the grades a user sees are robust to reasonable alternatives.

    venv/bin/python eval_sensitivity.py      # 1,000 real domains -> eval_sensitivity.json
"""
import os
import tempfile

os.environ["REDIS_URL"] = ""
os.environ.pop("DATABASE_URL", None)
os.environ["MONITOR_DB"] = os.path.join(tempfile.mkdtemp(), "eval.db")

import json  # noqa: E402
import time  # noqa: E402
from concurrent.futures import ThreadPoolExecutor  # noqa: E402

from app import _assess  # noqa: E402
from email_checker.scoring import WEIGHTS, get_grade  # noqa: E402

SAMPLES = ("data/realworld-sample.txt", "data/realworld-random-700.txt")

# Alternatives: each weight moved 10 points up or down (the rest rescaled), equal weights, and two
# opinionated profiles. Weights are renormalised over the checks that completed, as the app does.
ALTERNATIVES: dict = {"equal": {"spf": 25, "dkim": 25, "dmarc": 25, "mx": 25},
                "dmarc_heavy": {"spf": 25, "dkim": 20, "dmarc": 45, "mx": 10},
                "no_mx": {"spf": 35, "dkim": 30, "dmarc": 35, "mx": 0}}
for k in WEIGHTS:
    for delta in (-10, 10):
        w = {c: v * 100 for c, v in WEIGHTS.items()}
        w[k] = max(0, w[k] + delta)
        ALTERNATIVES[f"{k}{delta:+d}"] = w


def evidence(domain: str):
    try:
        o = _assess(domain)["overall"]
    except Exception as e:  # noqa: BLE001 - a domain that can't be scanned is recorded, not fatal
        return {"domain": domain, "error": type(e).__name__}
    return {"domain": domain, "pct": {k: v["percentage"] for k, v in o["components"].items()},
            "excluded": o["excluded"], "caps": [c["max"] for c in o["caps"]], "cap_ids": [c["id"] for c in o["caps"]],
            "score": o["overall_score"], "grade": o["grade"], "incomplete": o["incomplete"]}


def rescore(e: dict, weights: dict, caps: bool = True, cap_shift: int = 0) -> int:
    w = {k: (0 if k in e["excluded"] else v) for k, v in weights.items()}
    total = sum(w.values()) or 1
    uncapped = min(round(sum(e["pct"][k] * w[k] / total for k in w)), 100)
    return min([uncapped] + ([c + cap_shift for c in e["caps"]] if caps else []))


def compare(rows, **kw):
    changed = [r for r in rows if get_grade(rescore(r, **kw)) != get_grade(rescore(r, {k: v * 100 for k, v in WEIGHTS.items()}))]
    diffs = [abs(rescore(r, **kw) - rescore(r, {k: v * 100 for k, v in WEIGHTS.items()})) for r in rows]
    return {"grade_changed": len(changed), "of": len(rows), "pct": round(100 * len(changed) / len(rows), 1),
            "mean_abs_score_change": round(sum(diffs) / len(diffs), 2)}


if __name__ == "__main__":
    domains = [line.strip() for s in SAMPLES for line in open(s) if line.strip() and not line.startswith("#")]
    with ThreadPoolExecutor(8) as pool:
        rows = list(pool.map(evidence, domains))
    ok = [r for r in rows if "error" not in r and not r["incomplete"]]
    current = {k: v * 100 for k, v in WEIGHTS.items()}
    summary = {
        "domains": len(rows), "scored": len(ok),
        "capped": sum(bool(r["caps"]) for r in ok),
        "weights": {name: compare(ok, weights=w) for name, w in ALTERNATIVES.items()},
        "caps": {"no_caps": compare(ok, weights=current, caps=False),
                 "caps_minus_10": compare(ok, weights=current, cap_shift=-10),
                 "caps_plus_10": compare(ok, weights=current, cap_shift=10)},
        "dkim_unverified_renormalised": sum("dkim" in r["excluded"] for r in ok),
    }
    print(json.dumps(summary, indent=2))
    json.dump({"generated_at": int(time.time()), "summary": summary, "rows": rows}, open("eval_sensitivity.json", "w"), indent=2)
