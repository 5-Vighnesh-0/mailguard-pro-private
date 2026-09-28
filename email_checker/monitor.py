"""
monitor.py — Watch domains and email the owner when their setup changes.

Storage is the shared database in db.py (SQLite by default, Postgres via DATABASE_URL). Each watch has
a secret manage token; only its SHA-256 is stored. Watches must be confirmed
from the emailed link before any alert is sent (double opt-in), so the
feature can't be used to spam third parties.

Checks are run by `flask --app wsgi monitor-run` (cron / Cloud Scheduler).
Each due watch is claimed with a conditional UPDATE, so several workers or
overlapping runs never check or alert twice.
"""

import hashlib
import json
import os
import re
import secrets
import threading
import time

from email_checker.db import connect  # noqa: F401 (also used by app.py via monitor.connect)
from email_checker.mailer import send_mail

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]{1,64}@[A-Za-z0-9.\-]{1,253}\.[A-Za-z]{2,}$")
MAX_WATCHES_PER_EMAIL = 3
MAX_WATCHES_TOTAL = int(os.getenv("MONITOR_MAX_WATCHES", "1000"))
UNCONFIRMED_TTL = 24 * 3600

_lock = threading.Lock()


class MonitorError(Exception):
    """User-facing monitoring error."""


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _base_url() -> str:
    return os.getenv("PUBLIC_BASE_URL", "http://127.0.0.1:5002").rstrip("/")


# ---------------------------------------------------------------- snapshots


def snapshot(report: dict) -> dict:
    """The facts worth alerting on, in a stable, comparable form."""
    r = report["results"]
    dmarc_a = r["dmarc"].get("analysis", {})
    return {
        "score": report["overall"]["overall_score"],
        "grade": report["overall"]["grade"],
        "spf": r["spf"].get("raw_record") or None,
        "spf_lookups": r["spf"].get("analysis", {}).get("lookup_count"),
        "dmarc": r["dmarc"].get("raw_record") or None,
        "dmarc_policy": dmarc_a.get("policy") if r["dmarc"].get("exists") else None,
        "dkim_selectors": sorted(r["dkim"].get("analysis", {}).get("selectors_found", []) or []),
        "dkim_bits": r["dkim"].get("analysis", {}).get("best_key_length"),
        "mx": sorted(s["server"] for s in r["mx"].get("analysis", {}).get("mx_servers", []) or []),
        "dnssec": bool(r["dnssec"].get("exists")),
        "mtasts_mode": r.get("mtasts", {}).get("analysis", {}).get("mode"),
        "dnssec_validation": r["dnssec"].get("analysis", {}).get("validation"),
        "dane": bool(r.get("dane", {}).get("exists")),
        "tlsrpt": r["tlsrpt"].get("raw_record") or None,
        "bimi": r["bimi"].get("raw_record") or None,
        "blacklisted": sorted(f"{b['ip']}@{b['blacklist']}" for b in r["blacklist"].get("analysis", {}).get("blacklisted", []) or []),
    }


POLICY_RANK = {None: 0, "none": 1, "quarantine": 2, "reject": 3}
LABELS = {
    "spf": "SPF record",
    "spf_lookups": "SPF DNS lookups",
    "dmarc": "DMARC record",
    "dmarc_policy": "DMARC policy",
    "dkim_selectors": "DKIM selectors",
    "dkim_bits": "DKIM key size",
    "mx": "MX hosts",
    "dnssec": "DNSSEC",
    "mtasts_mode": "MTA-STS mode",
    "dnssec_validation": "DNSSEC validation",
    "dane": "DANE (TLSA)",
    "tlsrpt": "TLS-RPT record",
    "bimi": "BIMI record",
    "blacklisted": "Blocklist listings",
    "grade": "Grade",
}


def diff(old: dict, new: dict) -> list:
    """Changes between two snapshots, each with a severity."""
    changes = []
    for key, label in LABELS.items():
        before, after = old.get(key), new.get(key)
        if before == after:
            continue
        severity = "medium"
        if key == "dmarc_policy":
            severity = "high" if POLICY_RANK.get(after, 0) < POLICY_RANK.get(before, 0) else "low"
        elif key == "blacklisted":
            severity = "critical" if len(after or []) > len(before or []) else "low"
        elif key == "spf_lookups":
            severity = "high" if (after or 0) > 10 else "low"
        elif key in ("dnssec", "dane"):
            severity = "high" if before and not after else "low"
        elif key == "dnssec_validation":
            severity = "critical" if after == "bogus" else ("high" if before == "secure" else "low")
        elif key == "mtasts_mode":
            severity = "high" if before == "enforce" else "low"
        elif key == "grade":
            severity = "medium" if (new.get("score") or 0) < (old.get("score") or 0) else "low"
        elif key in ("spf", "dmarc", "mx"):
            severity = "high" if old.get(key) and not new.get(key) else "medium"
        changes.append({"field": key, "label": label, "before": before, "after": after, "severity": severity})
    return changes


# ---------------------------------------------------------------- watches


def _validate_email(email: str) -> str:
    email = (email or "").strip()
    if len(email) > 254 or not EMAIL_RE.match(email):
        raise MonitorError("Enter a valid email address.")
    return email.lower()


def subscribe(domain: str, email: str) -> None:
    """Create (or re-send) an unconfirmed watch and email the confirmation link."""
    email = _validate_email(email)
    now = int(time.time())
    token = secrets.token_urlsafe(32)
    with _lock, connect() as conn:
        conn.execute("DELETE FROM watches WHERE confirmed = 0 AND created_at < ?", (now - UNCONFIRMED_TTL,))
        existing = conn.execute("SELECT id, confirmed FROM watches WHERE domain = ? AND email = ?", (domain, email)).fetchone()
        if existing and existing["confirmed"]:
            # Don't reveal subscription state; resend a manage link instead
            conn.execute("UPDATE watches SET token_hash = ? WHERE id = ?", (_hash(token), existing["id"]))
        elif existing:
            conn.execute("UPDATE watches SET token_hash = ?, created_at = ? WHERE id = ?", (_hash(token), now, existing["id"]))
        else:
            count = conn.execute("SELECT COUNT(*) AS n FROM watches WHERE email = ?", (email,)).fetchone()["n"]
            if count >= MAX_WATCHES_PER_EMAIL:
                raise MonitorError(f"An address can monitor at most {MAX_WATCHES_PER_EMAIL} domains.")
            if conn.execute("SELECT COUNT(*) AS n FROM watches").fetchone()["n"] >= MAX_WATCHES_TOTAL:
                raise MonitorError("Monitoring is at capacity right now. Please try again later.")
            conn.execute(
                "INSERT INTO watches (domain, email, token_hash, created_at) VALUES (?, ?, ?, ?)",
                (domain, email, _hash(token), now),
            )

    link = f"{_base_url()}/monitor/{token}?confirm=1"
    send_mail(
        email,
        f"Confirm monitoring for {domain}",
        f"Someone (hopefully you) asked MailGuard Pro to watch {domain} and email this address when its SPF, DKIM, DMARC, MX, MTA-STS or blocklist status changes.\n\n"
        f"Confirm here:\n{link}\n\n"
        "The same link lets you see the change history or stop monitoring at any time.\n"
        "If this wasn't you, ignore this message. Nothing will be sent without confirmation.",
    )


def _row(conn, token: str):
    row = conn.execute("SELECT * FROM watches WHERE token_hash = ?", (_hash(token),)).fetchone()
    if row is None:
        raise MonitorError("This monitoring link is invalid or has been removed.")
    return row


def confirm(token: str) -> dict:
    with connect() as conn:
        row = _row(conn, token)
        if not row["confirmed"]:
            conn.execute("UPDATE watches SET confirmed = 1 WHERE id = ?", (row["id"],))
    return status(token)


def unsubscribe(token: str) -> None:
    with connect() as conn:
        row = _row(conn, token)
        conn.execute("DELETE FROM events WHERE watch_id = ?", (row["id"],))
        conn.execute("DELETE FROM watches WHERE id = ?", (row["id"],))


def status(token: str) -> dict:
    with connect() as conn:
        row = _row(conn, token)
        events = conn.execute(
            "SELECT at, kind, summary, changes FROM events WHERE watch_id = ? ORDER BY at DESC, id DESC LIMIT 30", (row["id"],)
        ).fetchall()
    email = row["email"]
    masked = email[0] + "***" + email[email.index("@") :]
    return {
        "domain": row["domain"],
        "email": masked,
        "confirmed": bool(row["confirmed"]),
        "created_at": row["created_at"],
        "last_checked": row["last_checked"] or None,
        "last_score": row["last_score"],
        "last_grade": row["last_grade"],
        "interval_hours": interval_hours(),
        "events": [
            {"at": e["at"], "kind": e["kind"], "summary": e["summary"], "changes": json.loads(e["changes"]) if e["changes"] else []}
            for e in events
        ],
    }


def interval_hours() -> float:
    return float(os.getenv("MONITOR_INTERVAL_HOURS", "24"))


# ---------------------------------------------------------------- checking


def _claim(conn, row, now: int) -> bool:
    """Atomically mark a watch as being checked; False if another worker won."""
    cur = conn.execute(
        "UPDATE watches SET last_checked = ? WHERE id = ? AND last_checked = ?", (now, row["id"], row["last_checked"])
    )
    return cur.rowcount == 1


def check_watch(conn, row, assess, now: int) -> dict:
    """Scan one watch, store the snapshot and email on changes."""
    try:
        report = assess(row["domain"])
    except Exception as e:
        conn.execute(
            "INSERT INTO events (watch_id, at, kind, summary) VALUES (?, ?, 'error', ?)",
            (row["id"], now, f"Scan failed: {e.__class__.__name__}"),
        )
        return {"domain": row["domain"], "status": "error"}

    incomplete = [k for k, r in report["results"].items() if r.get("analysis", {}).get("error")]
    if incomplete:
        # A timeout looks exactly like "record removed"; never diff a partial scan
        conn.execute(
            "INSERT INTO events (watch_id, at, kind, summary) VALUES (?, ?, 'error', ?)",
            (row["id"], now, f"Scan incomplete ({', '.join(incomplete)} unavailable); kept the previous snapshot."),
        )
        return {"domain": row["domain"], "status": "incomplete"}

    snap = snapshot(report)
    old = json.loads(row["snapshot"]) if row["snapshot"] else None
    conn.execute(
        "UPDATE watches SET snapshot = ?, last_score = ?, last_grade = ? WHERE id = ?",
        (json.dumps(snap), snap["score"], snap["grade"], row["id"]),
    )

    if old is None:
        conn.execute(
            "INSERT INTO events (watch_id, at, kind, summary) VALUES (?, ?, 'baseline', ?)",
            (row["id"], now, f"Monitoring started at {snap['score']}/100 (grade {snap['grade']})."),
        )
        return {"domain": row["domain"], "status": "baseline"}

    changes = diff(old, snap)
    if not changes:
        return {"domain": row["domain"], "status": "unchanged"}

    worst = min(changes, key=lambda c: ["critical", "high", "medium", "low"].index(c["severity"]))
    summary = f"{len(changes)} change(s); score {old['score']} → {snap['score']}"
    conn.execute(
        "INSERT INTO events (watch_id, at, kind, summary, changes) VALUES (?, ?, 'change', ?, ?)",
        (row["id"], now, summary, json.dumps(changes)),
    )

    def fmt(v):
        if isinstance(v, list):
            return ", ".join(v) or "none"
        return "none" if v in (None, "") else str(v)

    lines = [f"- [{c['severity'].upper()}] {c['label']}: {fmt(c['before'])} -> {fmt(c['after'])}" for c in changes]
    send_mail(
        row["email"],
        f"[MailGuard] {row['domain']}: {worst['label']} changed ({worst['severity']})",
        f"MailGuard noticed changes to {row['domain']}:\n\n" + "\n".join(lines)
        + f"\n\nScore: {old['score']} -> {snap['score']} (grade {snap['grade']})\n"
        f"Full report: {_base_url()}/results/{row['domain']}\n"
        f"Manage or stop these alerts with the link from your confirmation email.",
    )
    return {"domain": row["domain"], "status": "changed", "changes": len(changes)}


def run_due(assess, now: int | None = None) -> list:
    """Check every confirmed watch whose interval has elapsed."""
    now = now or int(time.time())
    due_before = now - int(interval_hours() * 3600)
    results = []
    with connect() as conn:
        rows = conn.execute(
            "SELECT * FROM watches WHERE confirmed = 1 AND last_checked <= ? ORDER BY last_checked", (due_before,)
        ).fetchall()
        for row in rows:
            if _claim(conn, row, now):
                results.append(check_watch(conn, row, assess, now))
    return results
