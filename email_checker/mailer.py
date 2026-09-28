"""
mailer.py — Outbound email for monitoring confirmations and alerts.

MAIL_BACKEND=console (default) logs messages instead of sending, which is
what you want in development. MAIL_BACKEND=smtp sends through SMTP_HOST.
"""

import logging
import os
import smtplib
import ssl
from email.message import EmailMessage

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
