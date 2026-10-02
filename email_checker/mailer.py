"""
mailer.py — Outbound email for monitoring confirmations and alerts.

MAIL_BACKEND=console (default) logs messages instead of sending, which is
what you want in development. MAIL_BACKEND=smtp sends through SMTP_HOST.
MAIL_BACKEND=brevo sends through Brevo's HTTPS API (BREVO_API_KEY): use it
where outbound SMTP ports are blocked, e.g. Render's free plan.
"""

import logging
import os
import json
import smtplib
import ssl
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


def send_mail(to: str, subject: str, body: str) -> bool:
    msg = EmailMessage()
    msg["From"] = os.getenv("SMTP_FROM", "MailGuard Pro <no-reply@localhost>")
    msg["To"] = _clean_header(to)
    msg["Subject"] = _clean_header(subject)
    msg.set_content(body)

    backend = os.getenv("MAIL_BACKEND", "console").lower()
    if backend == "brevo":
        return _send_brevo(msg, body)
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
