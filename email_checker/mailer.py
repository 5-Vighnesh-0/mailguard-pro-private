"""
mailer.py — Outbound email for monitoring confirmations and alerts.

MAIL_BACKEND=console (default) logs messages instead of sending, which is
what you want in development. MAIL_BACKEND=smtp sends through SMTP_HOST.
MAIL_BACKEND=brevo sends through Brevo's HTTPS API (BREVO_API_KEY), and
MAIL_BACKEND=resend through Resend's (RESEND_API_KEY; no phone verification, but the
sender must be on a domain verified in Resend). Use an HTTPS backend where outbound
SMTP ports are blocked, e.g. Render's free plan.
"""

import hashlib
import logging
import os
import json
import smtplib
import ssl
import time
from email.message import EmailMessage
from email.utils import parseaddr

import certifi
import urllib3

logger = logging.getLogger(__name__)

# Messages "sent" by the console backend, newest last (handy in tests)
outbox: list = []


def _clean_header(value: str) -> str:
    # Header injection guard: nothing user-derived may add header lines
    return value.replace("\r", " ").replace("\n", " ")


# Budgets (audit M2): without them anyone could burn the provider's daily quota through
# signup and monitor forms, and password-reset codes would stop going out.
PER_RECIPIENT_HOUR = 3
PER_RECIPIENT_DAY = 10
# Alerts go only to addresses that confirmed a watch, so they skip the per-recipient cap
CONFIRMED_PURPOSES = {"alert"}


def daily_budget() -> int:
    """All outbound mail per rolling 24 h; keep it under the provider's quota (Brevo free: 300)."""
    return int(os.getenv("MAIL_DAILY_BUDGET", "250"))


def reset_reserve() -> int:
    """The last part of the daily budget only password-reset codes may use."""
    return int(os.getenv("MAIL_RESET_RESERVE", "50"))


def _recipient_hash(to: str) -> str:
    return hashlib.sha256(to.strip().lower().encode()).hexdigest()


def _within_budget(to: str, purpose: str) -> bool:
    """Check the budgets and, if allowed, record the send. Shared across workers via the DB."""
    from .db import connect  # lazy: tests swap the database per test

    now = int(time.time())
    rh = _recipient_hash(to)
    # shortcut: check-then-insert isn't atomic, so concurrent workers can overshoot by a message or two; use a counter row with UPDATE ... RETURNING if that ever matters
    with connect() as conn:
        conn.execute("DELETE FROM mail_log WHERE at < ?", (now - 86400,))
        if purpose not in CONFIRMED_PURPOSES:
            hour = conn.execute("SELECT COUNT(*) AS n FROM mail_log WHERE recipient_hash = ? AND at >= ?", (rh, now - 3600)).fetchone()["n"]
            day = conn.execute("SELECT COUNT(*) AS n FROM mail_log WHERE recipient_hash = ?", (rh,)).fetchone()["n"]
            if hour >= PER_RECIPIENT_HOUR or day >= PER_RECIPIENT_DAY:
                logger.warning("Mail refused: per-recipient budget (%s, recipient %s)", purpose, rh[:10])
                return False
        total = conn.execute("SELECT COUNT(*) AS n FROM mail_log").fetchone()["n"]
        limit = daily_budget() if purpose == "reset" else daily_budget() - reset_reserve()
        if total >= limit:
            logger.error("Mail refused: daily budget used (%s/%s, %s)", total, daily_budget(), purpose)
            return False
        conn.execute("INSERT INTO mail_log (recipient_hash, purpose, at) VALUES (?, ?, ?)", (rh, purpose, now))
    return True


def send_mail(to: str, subject: str, body: str, purpose: str = "other") -> bool:
    """Send one email if the budgets allow it. `purpose`: verify, reset, confirm, alert or other."""
    if not _within_budget(to, purpose):
        return False
    msg = EmailMessage()
    msg["From"] = os.getenv("SMTP_FROM", "MailGuard Pro <no-reply@localhost>")
    msg["To"] = _clean_header(to)
    msg["Subject"] = _clean_header(subject)
    msg.set_content(body)

    backend = os.getenv("MAIL_BACKEND", "console").lower()
    if backend == "brevo":
        return _send_brevo(msg, body)
    if backend == "resend":
        return _send_resend(msg, body)
    if backend != "smtp":
        outbox.append(msg)
        del outbox[:-50]
        logger.info("[console mail] To: %s | %s\n%s", msg["To"], msg["Subject"], body)
        return True

    host = os.getenv("SMTP_HOST", "")
    port = int(os.getenv("SMTP_PORT", "587"))
    try:
        with smtplib.SMTP(host, port, timeout=15) as smtp:
            if os.getenv("SMTP_STARTTLS", "true").lower() == "true":
                smtp.starttls(context=ssl.create_default_context())
            user = os.getenv("SMTP_USER")
            if user:
                smtp.login(user, os.getenv("SMTP_PASSWORD", ""))
            smtp.send_message(msg)
        return True
    except Exception as e:
        logger.error(f"Sending mail to {to} failed: {e}")
        return False


_http = urllib3.PoolManager(cert_reqs="CERT_REQUIRED", ca_certs=certifi.where(), timeout=urllib3.Timeout(total=15), retries=False)


def _send_brevo(msg: EmailMessage, body: str) -> bool:
    """POST to Brevo's transactional email API (HTTPS, so it works where SMTP ports are blocked)."""
    name, sender = parseaddr(msg["From"])
    payload = {
        "sender": {"email": sender, **({"name": name} if name else {})},
        "to": [{"email": msg["To"]}],
        "subject": msg["Subject"],
        "textContent": body,
    }
    try:
        r = _http.request(
            "POST",
            "https://api.brevo.com/v3/smtp/email",
            body=json.dumps(payload).encode(),
            headers={"api-key": os.getenv("BREVO_API_KEY", ""), "Content-Type": "application/json", "Accept": "application/json"},
        )
    except Exception as e:
        logger.error(f"Sending mail to {msg['To']} via Brevo failed: {e.__class__.__name__}")
        return False
    if r.status >= 300:
        # Brevo's error body names the problem (e.g. unverified sender); it never echoes the key
        logger.error(f"Brevo refused mail to {msg['To']}: HTTP {r.status} {r.data[:300]!r}")
        return False
    return True


def _send_resend(msg: EmailMessage, body: str) -> bool:
    """POST to Resend's email API (HTTPS). SMTP_FROM must be on a domain verified in Resend."""
    payload = {"from": msg["From"], "to": [msg["To"]], "subject": msg["Subject"], "text": body}
    try:
        r = _http.request(
            "POST",
            "https://api.resend.com/emails",
            body=json.dumps(payload).encode(),
            headers={"Authorization": f"Bearer {os.getenv('RESEND_API_KEY', '')}", "Content-Type": "application/json"},
        )
    except Exception as e:
        logger.error(f"Sending mail to {msg['To']} via Resend failed: {e.__class__.__name__}")
        return False
    if r.status >= 300:
        # Resend's error names the problem (e.g. domain not verified); it never echoes the key
        logger.error(f"Resend refused mail to {msg['To']}: HTTP {r.status} {r.data[:300]!r}")
        return False
    return True
