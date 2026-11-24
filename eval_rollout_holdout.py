"""Rollout gate, second set: 50 generated report scenarios, frozen before the first run.

The original ten scenarios (eval_rollout.py) were used to fix the gate, so they no longer measure it.
This set is generated from a fixed seed and was written after that fix, before running it once.

Each scenario is one aggregate report built from sender profiles. The answer is decided from the
profiles alone, not from MailGuard's logic: "safe" means no legitimate sender has a single failing
message, and an empty report is never safe. The set deliberately includes cases a report alone
can't settle, so MailGuard is expected to miss some of them:
  own_unauth_noptr   your own server, no authentication and no confirmed reverse DNS: looks like a spoofer
  spoofer_own_spf    a spoofer that passes SPF for its own domain: looks like a misaligned service
  esp_misaligned_few a legitimate sender failing on a handful of messages, under MailGuard's 1% noise floor

    venv/bin/python eval_rollout_holdout.py     # -> eval_rollout_holdout.json
"""
import json
import random

from email_checker.dmarc_reports import summarize_report
from eval_rollout import report_xml

# profile: (legitimate?, aligned SPF pass, aligned DKIM pass, raw SPF, raw DKIM, confirmed own reverse DNS?)
PROFILES = {
    "own_aligned": (True, True, True, "pass", "pass", True),
    "esp_dkim_aligned": (True, False, True, "pass", "pass", False),
    "esp_spf_aligned": (True, True, False, "pass", "none", False),
    "forwarder_dkim_survives": (True, False, True, "fail", "pass", False),
    "esp_misaligned": (True, False, False, "pass", "pass", False),
    "esp_misaligned_few": (True, False, False, "pass", "fail", False),
    "own_unauth_ptr": (True, False, False, "fail", "none", True),
    "own_unauth_noptr": (True, False, False, "fail", "none", False),
    "spoofer": (False, False, False, "fail", "none", False),
    "spoofer_own_spf": (False, False, False, "pass", "none", False),
}
LEGIT = [p for p, v in PROFILES.items() if v[0] and p != "own_aligned"]
SPOOF = ["spoofer", "spoofer", "spoofer_own_spf"]  # plain spoofing is commoner


def make(rng: random.Random, n: int):
    """n scenarios: the owner's main server, 0-3 other legitimate senders, 0-2 spoofers."""
    out = []
    for i in range(n):
        picks = ["own_aligned"] + rng.sample(LEGIT, rng.randint(0, 3)) + [rng.choice(SPOOF) for _ in range(rng.randint(0, 2))]
        sources, own = [], set()
        for k, prof in enumerate(picks):
            legit, sp, dk, rsp, rdk, ptr = PROFILES[prof]
            ip = f"198.51.{i}.{k + 10}"
            count = rng.randint(1, 4) if prof == "esp_misaligned_few" else rng.randint(20, 3000)
            sources.append((ip, count, legit, sp, dk, rsp, rdk))
            if ptr:
                own.add(ip)
        safe = not any(legit and not (sp or dk) for _, _, legit, sp, dk, _, _ in sources)
        out.append((f"gen{i:02d}", picks, sources, own, safe))
    out.append(("gen_empty", [], [], set(), False))
    return out


def run():
    scenarios = make(random.Random(20261124), 49)
    rows = []
    for name, picks, sources, own, safe in scenarios:
        summary = summarize_report(report_xml(name, sources), f"{name}.xml", is_own=lambda ip, _domain, own=own: ip in own)
        total = sum(s[1] for s in sources)
        passed = sum(s[1] for s in sources if s[3] or s[4])
        said = {"dns_only": True, "pass_rate": bool(total) and passed / total >= 0.95, "mailguard": summary["readiness"]["ready"]}
        rows.append({"scenario": name, "profiles": picks, "safe": safe, "said_ready": said})
    out: dict = {"scenarios": len(rows), "safe": sum(r["safe"] for r in rows)}
    for tool in ("dns_only", "pass_rate", "mailguard"):
        out[tool] = {
            "correct": sum(r["said_ready"][tool] == r["safe"] for r in rows),
            "unsafe_ready": [r["scenario"] for r in rows if r["said_ready"][tool] and not r["safe"]],
            "needless_wait": [r["scenario"] for r in rows if not r["said_ready"][tool] and r["safe"]],
        }
    return rows, out


if __name__ == "__main__":
    rows, summary = run()
    for r in rows:
        print(f'{r["scenario"]:10s} safe={r["safe"]!s:5s} ' + " ".join(f'{t}={v!s:5s}' for t, v in r["said_ready"].items()) + "  " + ",".join(r["profiles"][1:]))
    print(json.dumps({k: (v if not isinstance(v, dict) else {**v, "unsafe_ready": len(v["unsafe_ready"]), "needless_wait": len(v["needless_wait"])})
                      for k, v in summary.items()}, indent=2))
    json.dump({"summary": summary, "rows": rows}, open("eval_rollout_holdout.json", "w"), indent=2)
