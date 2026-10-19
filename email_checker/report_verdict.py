"""
report_verdict.py — "Is it safe to enforce?" across every saved report in a window (default 14 days).

One report covers one receiver and one day, so readiness is judged on all of them together: each
sending IP is totalled across reports and named (senders.py). A failing source that is probably
yours (misaligned, or a known provider) has to be fixed before enforcing; an unknown source that
fails everything is what enforcement is for. The recommendation walks none -> quarantine -> reject.
"""

import time

from email_checker import report_store, senders
from email_checker.dmarc_reports import FIXES, TRIVIAL_SHARE

WINDOW_DAYS = 14
MIN_DAYS = 7  # receivers report daily; a week shows the regular senders (weekly newsletters etc.)
MIN_REPORTS = 3
NEXT_POLICY = {"none": "quarantine", "quarantine": "reject"}


def verdict(inbox_id: int, now: int | None = None, days: int = WINDOW_DAYS, name=senders.identify_all) -> dict:
    # The window ends at the newest report, so uploaded older reports still give a verdict
    now = now or report_store.latest_end(inbox_id) or int(time.time())
    reports = report_store.reports_for(inbox_id, since=now - days * 86400)
    by_ip: dict[str, dict] = {}
    for r in reports:
        for s in r["sources"]:
            t = by_ip.setdefault(s["source_ip"], {"source_ip": s["source_ip"], "count": 0, "dmarc_pass": 0,
                                                  "misaligned": False, "detail": s["detail"], "receivers": set()})
            t["count"] += s["count"]
            t["dmarc_pass"] += s["dmarc_pass"]
            t["misaligned"] |= s["classification"] == "misaligned"
            t["receivers"].add(r["org_name"])

    names = name(list(by_ip.values())) if by_ip else {}
    total = sum(t["count"] for t in by_ip.values())
    yours_failing, spoofing, ok = [], [], []
    for t in sorted(by_ip.values(), key=lambda t: -t["count"]):
        t["fail"] = t["count"] - t["dmarc_pass"]
        t["sender"] = names.get(t["source_ip"], {"name": None, "host": None, "how": None})
        t["receivers"] = sorted(t["receivers"])
        if not t["fail"]:
            ok.append(t)
        elif t["fail"] >= total * TRIVIAL_SHARE:
            if t["misaligned"] or t["sender"]["name"]:
                t["fix"] = FIXES["misaligned"][1]
                yours_failing.append(t)
            else:
                spoofing.append(t)
        else:
            ok.append(t)  # a trickle of failures: forwarding, a one-off; not worth blocking enforcement

    first = min((r["begin_at"] for r in reports), default=0)
    covered_days = round((now - first) / 86400) if reports else 0
    policy = (reports[0]["policy"] or "none").lower() if reports else None  # newest report's p=
    passed = sum(t["dmarc_pass"] for t in by_ip.values())
    legit_total = passed + sum(t["fail"] for t in yours_failing)

    if not reports:
        step, message = "wait", "No reports yet. Receivers send their first ones within about a day of your DMARC record pointing here."
    elif covered_days < MIN_DAYS or len(reports) < MIN_REPORTS:
        step, message = "wait", (f"{len(reports)} report{'s' if len(reports) != 1 else ''} over {covered_days} day{'s' if covered_days != 1 else ''} so far. "
                                 f"Give it at least {MIN_DAYS} days so every regular sender shows up.")
    elif yours_failing:
        step, message = "fix", (f"{len(yours_failing)} of your sending sources fail DMARC. Fix them first, or "
                                f"{'quarantine' if policy == 'none' else 'enforcement'} would send their mail to spam.")
    elif policy in NEXT_POLICY:
        step, message = NEXT_POLICY[policy], (f"Every sender you use passes DMARC. Safe to move from p={policy} to p={NEXT_POLICY[policy]}"
                                              + (f"; it will stop {len(spoofing)} unknown source{'s' if len(spoofing) != 1 else ''} sending as you." if spoofing else "."))
    else:
        step, message = "done", "Fully enforced (p=reject) and every sender you use passes. Keep watching for new services."

    # Messages per day (by the day each report covers), oldest first, for the timeline chart
    daily: dict[str, list] = {}
    for r in reports:
        day = time.strftime("%Y-%m-%d", time.gmtime(r["begin_at"]))
        d = daily.setdefault(day, [0, 0])
        d[0] += r["passed"]
        d[1] += r["total"] - r["passed"]
    timeline = [{"date": k, "passed": v[0], "failed": v[1]} for k, v in sorted(daily.items())]

    return {
        "timeline": timeline,
        "as_of": now,
        "window_days": days, "covered_days": covered_days, "reports": len(reports),
        "receivers": sorted({r["org_name"] for r in reports}),
        "total": total, "passed": passed,
        "pass_rate": round(100 * passed / total, 1) if total else None,
        "legit_pass_rate": round(100 * passed / legit_total, 1) if legit_total else None,
        "policy": policy, "step": step, "message": message,
        "yours_failing": yours_failing, "spoofing": spoofing, "passing": ok,
    }
