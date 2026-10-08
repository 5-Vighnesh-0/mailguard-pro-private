"""
history.py — Score history per domain, one row per complete scan.

Feeds trend charts on the web and in the mobile app. Partial scans (a check
failed twice) are skipped: their score rests on fewer checks.
"""

import json
import time

from email_checker.db import connect
from email_checker.monitor import snapshot
from email_checker.scoring import ACTIVE_CHECKS

KEEP_PER_DOMAIN = 200  # ponytail: row-count cap; move to time-based retention if storage matters


def record(report: dict, now: int | None = None) -> None:
    overall = report["overall"]
    if overall.get("incomplete"):
        return
    domain = report["domain"]
    summary = {
        **snapshot(report),
        "components": {k: v.get("percentage") for k, v in overall.get("components", {}).items()},
    }
    with connect() as conn:
        conn.execute(
            "INSERT INTO scans (domain, scanned_at, score, grade, summary) VALUES (?, ?, ?, ?, ?)",
            (domain, int(time.time()) if now is None else now, overall["overall_score"], overall["grade"], json.dumps(summary)),
        )
        conn.execute(
            "DELETE FROM scans WHERE domain = ? AND id NOT IN "
            "(SELECT id FROM scans WHERE domain = ? ORDER BY scanned_at DESC, id DESC LIMIT ?)",
            (domain, domain, KEEP_PER_DOMAIN),
        )


def recent(domain: str, limit: int = 90) -> list:
    with connect() as conn:
        rows = conn.execute(
            "SELECT scanned_at, score, grade, summary FROM scans WHERE domain = ? ORDER BY scanned_at DESC, id DESC LIMIT ?",
            (domain, limit),
        ).fetchall()
    return [
        {"scanned_at": r["scanned_at"], "score": r["score"], "grade": r["grade"],
         # Rows from before the checks were narrowed carry extra components
         "components": {k: v for k, v in json.loads(r["summary"]).get("components", {}).items() if k in ACTIVE_CHECKS}}
        for r in rows
    ]
