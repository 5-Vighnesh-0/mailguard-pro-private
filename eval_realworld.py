"""Real-world check: MailGuard vs checkdmarc on 300 real domains (live DNS).

The sample (data/realworld-sample.txt) was frozen before this script first ran: 150 Tranco
top-10k domains that either tool had flagged for invalid SPF in an earlier comparison, so real
faults are well represented, and 150 random others. Real domains have no ground-truth labels,
so this reports where the two tools agree and disagree, and checkdmarc's own reason for every
SPF disagreement, so each one can be checked by hand.

    venv/bin/python eval_realworld.py                       # 300-domain sample -> eval_realworld.json
    venv/bin/python eval_realworld.py data/realworld-random-700.txt eval_realworld_random.json
"""
import os
import tempfile

os.environ["REDIS_URL"] = ""
os.environ.pop("DATABASE_URL", None)
os.environ["MONITOR_DB"] = os.path.join(tempfile.mkdtemp(), "eval.db")  # scan history goes nowhere

import json  # noqa: E402
import time  # noqa: E402
from concurrent.futures import ThreadPoolExecutor  # noqa: E402

import checkdmarc  # noqa: E402
from app import _assess  # noqa: E402
from eval_reference import ours, reference  # noqa: E402

FACTS = ("spf_valid", "dmarc")


def check(domain: str) -> dict:
    try:
        report = _assess(domain)
        mine, ref = ours(report), reference(domain)
    except Exception as e:  # noqa: BLE001 - a domain that can't be scanned is recorded, not fatal
        return {"domain": domain, "error": f"{type(e).__name__}: {e}"}
    timed_out = {k for k in ("spf", "dmarc") if report["results"][k].get("analysis", {}).get("error")}
    why = None
    if mine["spf_valid"] != ref["spf_valid"]:
        why = (checkdmarc.check_domains([domain]).get("spf") or {}).get("error")
    return {"domain": domain, "ours": mine, "reference": ref, "timed_out": sorted(timed_out),
            "spf_issues": [i["type"] for i in report["results"]["spf"].get("issues", [])], "checkdmarc_spf_error": why}


def table(rows, fact, bad):
    """Both / MailGuard only / checkdmarc only / neither flag the fault."""
    usable = [r for r in rows if "error" not in r and fact.split("_")[0] not in r["timed_out"]
              and (fact != "spf_valid" or r["ours"]["spf"] or r["reference"]["spf"])]
    t = {"both": 0, "mailguard_only": 0, "checkdmarc_only": 0, "neither": 0}
    for r in usable:
        a, b = r["ours"][fact] == bad, r["reference"][fact] == bad
        t["both" if a and b else "mailguard_only" if a else "checkdmarc_only" if b else "neither"] += 1
    return {"compared": len(usable), **t}


if __name__ == "__main__":
    import sys
    sample, out = (sys.argv[1:3] + ["data/realworld-sample.txt", "eval_realworld.json"][len(sys.argv[1:3]):])
    domains = [line.strip() for line in open(sample) if line.strip() and not line.startswith("#")]
    with ThreadPoolExecutor(8) as pool:  # gentle on public resolvers from one address
        rows = list(pool.map(check, domains))
    summary = {
        "n": len(rows),
        "errors": sum("error" in r for r in rows),
        "invalid_spf": table(rows, "spf_valid", False),
        "missing_dmarc": table(rows, "dmarc", False),
        "spf_disagreements": [{k: r[k] for k in ("domain", "spf_issues", "checkdmarc_spf_error")} | {"mailguard_valid": r["ours"]["spf_valid"]}
                              for r in rows if "error" not in r and r["ours"]["spf_valid"] != r["reference"]["spf_valid"]],
    }
    print(json.dumps({k: v for k, v in summary.items() if k != "spf_disagreements"}, indent=2))
    json.dump({"generated_at": int(time.time()), "summary": summary, "rows": rows}, open(out, "w"), indent=2)
