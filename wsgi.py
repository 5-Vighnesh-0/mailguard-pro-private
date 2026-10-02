"""
wsgi.py — WSGI entry point for production servers.

This file is what gunicorn loads. It imports the Flask app
from app.py and exposes it as 'app', and warns about settings
that work on a laptop but break a real deployment.
"""

import logging
import os

from app import app  # noqa: F401 (the WSGI entry point gunicorn loads)
from email_checker import db


def production_warnings() -> list:
    warnings = []
    if db.is_sqlite():
        warnings.append("DATABASE_URL is not set: using SQLite. Use Postgres when running more than one server or container.")
    if os.getenv("MAIL_BACKEND", "console").lower() not in ("smtp", "brevo"):
        warnings.append("MAIL_BACKEND is not 'smtp' or 'brevo': sign-up codes, password resets and alerts are only printed to the log, never emailed.")
    elif os.getenv("MAIL_BACKEND", "").lower() == "brevo" and not os.getenv("BREVO_API_KEY"):
        warnings.append("MAIL_BACKEND is 'brevo' but BREVO_API_KEY is empty: no email will be sent.")
    if "127.0.0.1" in os.getenv("PUBLIC_BASE_URL", "http://127.0.0.1") or "localhost" in os.getenv("PUBLIC_BASE_URL", ""):
        warnings.append("PUBLIC_BASE_URL points at this machine: links in emails and sign-in callbacks won't work for anyone else.")
    if not os.getenv("SENTRY_DSN"):
        warnings.append("SENTRY_DSN is not set: server errors are only in the logs.")
    return warnings


for w in production_warnings():
    logging.getLogger("mailguard.config").warning(w)

# Usage: gunicorn -w 4 -b 0.0.0.0:5000 wsgi:app
