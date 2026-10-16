"""
usage.py — First-party, anonymous usage counts: how many scans, sign-ups, page views a day.

Only a counter per (UTC day, event) is stored: no IP address, user, domain, cookie or
per-visit row, so nothing here can identify anyone. Events are a fixed allowlist, so
clients can't invent new names; counting never fails a request.
"""

import logging
import time

from .db import connect

logger = logging.getLogger(__name__)

# Server-side: a successful call to these endpoints counts as the event
ENDPOINT_EVENTS = {
    "api_scan": "scan",
    "api_check": "api_scan",  # API-key scans
    "api_analyze_email": "message_check",
    "api_dmarc_report": "dmarc_report",
    "api_propagation": "propagation_check",
    "api_monitor_subscribe": "watch_requested",
    "api_monitor_confirm": "watch_confirmed",
    "api_signup": "signup",
    "api_login": "signin",
    "api_oauth_finish": "signin_provider",
    "api_auth_apple": "signin_provider",
}

# Client-side: page types (route templates, never the domain in them) and a few actions
PAGES = {"/", "/results/:domain", "/message", "/message/verdict", "/reports", "/benchmark", "/compare",
         "/learn", "/learn/:protocol", "/docs", "/monitor/:token", "/privacy", "/terms", "/security", "404"}
ACTIONS = {"record_copied", "report_shared", "fix_handoff", "sample_tried"}  # result_feedback is counted server-side
CLIENT_EVENTS = {f"view:{p}" for p in PAGES} | {f"view_app:{p}" for p in ("scan", "results", "history", "compare", "message", "learn")} | ACTIONS
RETENTION_DAYS = 400


def count(event: str) -> None:
    day = time.strftime("%Y-%m-%d", time.gmtime())
    try:
        with connect() as conn:
            # Upsert works on both SQLite (3.24+) and Postgres
            conn.execute(
                "INSERT INTO usage_daily (day, event, count) VALUES (?, ?, 1) "
                "ON CONFLICT (day, event) DO UPDATE SET count = usage_daily.count + 1",
                (day, event),
            )
    except Exception as e:
        logger.warning(f"Usage count failed for {event}: {e.__class__.__name__}")


def summary(days: int = 30) -> dict:
    """{"days": [...], "totals": {event: n}, "by_day": {day: {event: n}}} for the last `days`."""
    days = max(1, min(days, RETENTION_DAYS))
    since = time.strftime("%Y-%m-%d", time.gmtime(time.time() - (days - 1) * 86400))
    by_day: dict = {}
    totals: dict = {}
    with connect() as conn:
        # trim history beyond the retention window while we're here
        conn.execute("DELETE FROM usage_daily WHERE day < ?", (time.strftime("%Y-%m-%d", time.gmtime(time.time() - RETENTION_DAYS * 86400)),))
        for r in conn.execute("SELECT day, event, count FROM usage_daily WHERE day >= ? ORDER BY day", (since,)).fetchall():
            by_day.setdefault(r["day"], {})[r["event"]] = r["count"]
            totals[r["event"]] = totals.get(r["event"], 0) + r["count"]
    return {"since": since, "totals": dict(sorted(totals.items(), key=lambda kv: -kv[1])), "by_day": by_day}
