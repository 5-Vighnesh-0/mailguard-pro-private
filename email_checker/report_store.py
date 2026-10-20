"""
report_store.py — Hosted DMARC reports: an inbox per domain, and the aggregate reports it receives.

Each inbox gets its own reporting address (<tag>@REPORTS_DOMAIN). A report only lands in an inbox
when the domain's DMARC record sends it there, and only someone who can edit that record can make
that happen, so the address doubles as proof of ownership. The owner reads the reports through a
private link (a token, stored hashed, like monitor.py's watch links).

Reports are parsed by dmarc_reports.summarize_report and stored per sending IP, so a verdict can be
computed over any time window without keeping the raw XML.
"""

import email
import email.policy
import hashlib
import json
import os
import secrets
import time

from sqlalchemy.exc import IntegrityError

from email_checker.db import connect
from email_checker.dmarc_reports import ReportError, summarize_report
from email_checker.mailer import send_mail
from email_checker.monitor import EMAIL_RE, _base_url
from email_checker.validators import validate_domain

REPORTS_DOMAIN = os.getenv("REPORTS_DOMAIN", "mailguardpro.site")
MAX_INBOXES_PER_EMAIL = 5
KEEP_DAYS = 180  # reports older than this are pruned


class InboxError(ValueError):
    pass


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def address(tag: str) -> str:
    return f"{tag}@{REPORTS_DOMAIN}"


def create_inbox(domain: str, email: str) -> dict:
    """A new inbox for a domain. Returns its private token and reporting address; the API only emails the token."""
    domain = validate_domain(domain).lower()
    email = email.strip().lower()
    if len(email) > 254 or not EMAIL_RE.match(email):
        raise InboxError("Enter a valid email address.")
    token, tag = secrets.token_urlsafe(32), "r" + secrets.token_hex(6)  # 48 random bits: not guessable
    with connect() as conn:
        if conn.execute("SELECT COUNT(*) AS n FROM report_inboxes WHERE email = ?", (email,)).fetchone()["n"] >= MAX_INBOXES_PER_EMAIL:
            raise InboxError(f"An address can have at most {MAX_INBOXES_PER_EMAIL} report inboxes.")
        conn.execute(
            "INSERT INTO report_inboxes (domain, email, token_hash, tag, created_at) VALUES (?, ?, ?, ?, ?)",
            (domain, email, _hash(token), tag, int(time.time())),
        )
        inbox_id = conn.execute("SELECT id FROM report_inboxes WHERE tag = ?", (tag,)).fetchone()["id"]
    return {"id": inbox_id, "domain": domain, "token": token, "address": address(tag)}


def sign_up(domain: str, email: str) -> None:
    """Create an inbox and email its private link: only the address's owner can open the dashboard."""
    inbox = create_inbox(domain, email)
    send_mail(
        email.strip().lower(),
        f"Your DMARC report inbox for {inbox['domain']}",
        f"Someone (hopefully you) asked MailGuard Pro to collect the DMARC reports for {inbox['domain']}.\n\n"
        f"Open your report inbox here (keep this link private, it is the only way in):\n{_base_url()}/reports/inbox/{inbox['token']}\n\n"
        f"It shows the reporting address to put in your DMARC record and what the reports say.\n"
        "If this wasn't you, ignore this message. Nothing is collected until the domain's DMARC record points there.",
        purpose="confirm",
    )


def confirm(inbox) -> None:
    with connect() as conn:
        conn.execute("UPDATE report_inboxes SET confirmed = 1 WHERE id = ?", (inbox["id"],))


def delete_inbox(inbox) -> None:
    """Remove the inbox and every report in it."""
    with connect() as conn:
        conn.execute("DELETE FROM report_inboxes WHERE id = ?", (inbox["id"],))


def inbox_for_token(token: str):
    if not token:
        return None
    with connect() as conn:
        return conn.execute("SELECT * FROM report_inboxes WHERE token_hash = ?", (_hash(token),)).fetchone()


def inbox_for_address(addr: str):
    """The inbox a reporting address belongs to, or None (wrong domain or unknown tag)."""
    local, _, host = addr.strip().lower().partition("@")
    if host != REPORTS_DOMAIN.lower() or not local:
        return None
    with connect() as conn:
        return conn.execute("SELECT * FROM report_inboxes WHERE tag = ?", (local,)).fetchone()


def suggested_record(current: str | None, addr: str) -> str:
    """The DMARC record to publish: the current one with our address added to rua=, or a starter one."""
    if not current:
        return f"v=DMARC1; p=none; rua=mailto:{addr}"
    if addr.lower() in current.lower():
        return current
    tags = [t.strip() for t in current.strip().rstrip(";").split(";") if t.strip()]
    for i, t in enumerate(tags):
        if t.lower().startswith("rua="):
            tags[i] = f"{t},mailto:{addr}"
            return "; ".join(tags)
    return "; ".join(tags + [f"rua=mailto:{addr}"])


def store_report(inbox, data: bytes, filename: str) -> dict:
    """Parse and save one aggregate report. A report already saved (same sender and id) is skipped."""
    summary = summarize_report(data, filename)
    meta, policy = summary["metadata"], summary["policy"]
    for_domain = (policy.get("domain") or "").lower().rstrip(".")
    if for_domain != inbox["domain"] and not for_domain.endswith("." + inbox["domain"]):
        raise ReportError(f"This report is for {for_domain or 'an unnamed domain'}, not {inbox['domain']}.")
    org, rid = meta.get("org_name") or "unknown", meta.get("report_id") or ""
    if not rid:
        raise ReportError("The report has no report_id, so it can't be told apart from others.")
    with connect() as conn:
        try:
            conn.execute(
                "INSERT INTO dmarc_reports (inbox_id, org_name, report_id, begin_at, end_at, policy, total, passed, received_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (inbox["id"], org, rid, meta.get("begin") or 0, meta.get("end") or 0, policy.get("p"),
                 summary["total_messages"], summary["dmarc_pass"], int(time.time())),
            )
        except IntegrityError:
            return {"stored": False, "duplicate": True, "summary": summary}
        row_id = conn.execute(
            "SELECT id FROM dmarc_reports WHERE inbox_id = ? AND org_name = ? AND report_id = ?", (inbox["id"], org, rid)
        ).fetchone()["id"]
        for s in summary["sources"]:
            detail = {k: s[k] for k in ("header_from", "envelope_from", "auth_results")}
            conn.execute(
                "INSERT INTO dmarc_report_sources (report_id, source_ip, count, dmarc_pass, spf_aligned_pass, dkim_aligned_pass, classification, detail) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (row_id, s["source_ip"], s["count"], s["dmarc_pass"], s["spf_aligned_pass"], s["dkim_aligned_pass"],
                 s["classification"], json.dumps(detail)),
            )
    return {"stored": True, "duplicate": False, "summary": summary}


def reports_for(inbox_id: int, since: int = 0) -> list:
    """Saved reports whose period ends after `since`, newest first, each with its sources."""
    with connect() as conn:
        reports = conn.execute(
            "SELECT * FROM dmarc_reports WHERE inbox_id = ? AND end_at >= ? ORDER BY end_at DESC", (inbox_id, since)
        ).fetchall()
        for r in reports:
            r["sources"] = [
                {**s, "detail": json.loads(s["detail"])}
                for s in conn.execute("SELECT * FROM dmarc_report_sources WHERE report_id = ? ORDER BY count DESC", (r["id"],)).fetchall()
            ]
    return reports


REPORT_TYPES = ("application/gzip", "application/x-gzip", "application/zip", "application/x-zip-compressed",
                "text/xml", "application/xml", "application/octet-stream")


def report_attachments(raw: bytes) -> list[tuple[str, bytes]]:
    """(filename, bytes) for each report-looking attachment in an emailed report (RFC 7489 §7.2.1.1)."""
    msg = email.message_from_bytes(raw, policy=email.policy.default)
    found = []
    for part in msg.walk():
        if part.is_multipart():
            continue
        name = part.get_filename() or ""
        if name.lower().endswith((".xml", ".gz", ".zip")) or (part.get_content_type() in REPORT_TYPES and name):
            data = part.get_payload(decode=True)
            if data:
                found.append((name or "report.xml", data))
    return found


def receive_email(recipient: str, raw: bytes) -> dict:
    """An emailed report arriving at an inbox's address: save every report attached. Never raises for bad mail."""
    inbox = inbox_for_address(recipient)
    if inbox is None:
        return {"inbox": False, "stored": 0, "duplicates": 0, "rejected": 0}
    stored = duplicates = rejected = 0
    for name, data in report_attachments(raw):
        try:
            r = store_report(inbox, data, name)
            stored += r["stored"]
            duplicates += r["duplicate"]
            if r["stored"]:
                from email_checker.report_alerts import after_report  # imported here: report_alerts imports this module
                after_report(inbox, r["summary"])
        except ReportError:
            rejected += 1  # not a report, or about another domain: drop it, the sender can't fix it anyway
    return {"inbox": True, "stored": stored, "duplicates": duplicates, "rejected": rejected}


def latest_end(inbox_id: int) -> int | None:
    with connect() as conn:
        return conn.execute("SELECT MAX(end_at) AS t FROM dmarc_reports WHERE inbox_id = ?", (inbox_id,)).fetchone()["t"]


def prune(now: int | None = None) -> int:
    """Delete reports past KEEP_DAYS (their sources go with them). Returns how many."""
    cutoff = (now or int(time.time())) - KEEP_DAYS * 86400
    with connect() as conn:
        return conn.execute("DELETE FROM dmarc_reports WHERE end_at < ?", (cutoff,)).rowcount
