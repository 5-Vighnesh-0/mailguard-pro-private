"""
db.py — The one database: monitoring watches/events and scan history.

DATABASE_URL picks the engine:
    unset                      SQLite at MONITOR_DB (default instance/monitor.db)
    postgresql+psycopg://...   Postgres (Cloud SQL, Neon, Supabase, ...)

Callers write plain SQL with ? placeholders, as before on sqlite3; the
wrapper binds them portably and returns rows readable by column name.
Tables are created on first use; there are no migrations yet.
"""

import os
import re
from contextlib import contextmanager

from sqlalchemy import (BigInteger, Column, ForeignKey, Index, Integer, MetaData, Table, Text,
                        UniqueConstraint, create_engine, event, text)

metadata = MetaData()

Table(
    "watches", metadata,
    Column("id", Integer, primary_key=True),
    Column("domain", Text, nullable=False),
    Column("email", Text, nullable=False),
    Column("token_hash", Text, nullable=False, unique=True),
    Column("confirmed", Integer, nullable=False, server_default="0"),
    Column("created_at", BigInteger, nullable=False),
    Column("last_checked", BigInteger, nullable=False, server_default="0"),
    Column("last_score", Integer),
    Column("last_grade", Text),
    Column("snapshot", Text),
    UniqueConstraint("domain", "email"),
)

Table(
    "watch_tokens", metadata,  # extra manage links for a confirmed watch (re-subscribing adds one; audit L2)
    Column("token_hash", Text, primary_key=True),
    Column("watch_id", Integer, ForeignKey("watches.id", ondelete="CASCADE"), nullable=False),
    Column("created_at", BigInteger, nullable=False),
    Index("watch_tokens_watch", "watch_id", "created_at"),
)

Table(
    "events", metadata,
    Column("id", Integer, primary_key=True),
    Column("watch_id", Integer, ForeignKey("watches.id", ondelete="CASCADE"), nullable=False),
    Column("at", BigInteger, nullable=False),
    Column("kind", Text, nullable=False),
    Column("summary", Text, nullable=False),
    Column("changes", Text),
    Index("events_watch", "watch_id", "at"),
)

Table(
    "scans", metadata,
    Column("id", Integer, primary_key=True),
    Column("domain", Text, nullable=False),
    Column("scanned_at", BigInteger, nullable=False),
    Column("score", Integer, nullable=False),
    Column("grade", Text, nullable=False),
    Column("summary", Text, nullable=False),  # JSON: monitor.snapshot() + component percentages
    Index("scans_domain", "domain", "scanned_at"),
)

Table(
    "users", metadata,
    Column("id", Integer, primary_key=True),
    Column("email", Text, nullable=False, unique=True),  # lowercased
    Column("password_hash", Text, nullable=False),
    Column("created_at", BigInteger, nullable=False),
)

Table(
    "sessions", metadata,
    Column("token_hash", Text, primary_key=True),
    Column("user_id", Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
    Column("expires_at", BigInteger, nullable=False),
    Index("sessions_user", "user_id"),
)

Table(
    "saved_scans", metadata,  # a signed-in user's scan history, synced across devices
    Column("user_id", Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("domain", Text, primary_key=True),
    Column("score", Integer, nullable=False),
    Column("grade", Text, nullable=False),
    Column("scanned_at", BigInteger, nullable=False),
)

Table(
    "identities", metadata,  # a user's Apple / Google / GitHub logins
    Column("provider", Text, primary_key=True),
    Column("subject", Text, primary_key=True),  # the provider's stable user id
    Column("user_id", Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
    Index("identities_user", "user_id"),
)

Table(
    "oauth_pending", metadata,  # single-use OAuth state and app hand-off codes, keyed by SHA-256
    Column("key_hash", Text, primary_key=True),
    Column("data", Text, nullable=False),  # JSON
    Column("expires_at", BigInteger, nullable=False),
)

Table(
    "profiles", metadata,  # optional display name (own table so existing databases need no ALTER)
    Column("user_id", Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("display_name", Text, nullable=False),
)

Table(
    "verified_users", metadata,  # accounts whose email address is proven (code, or a provider login)
    Column("user_id", Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("verified_at", BigInteger, nullable=False),
)

Table(
    "email_codes", metadata,  # emailed 6-digit codes for verification and password reset
    Column("email", Text, primary_key=True),
    Column("purpose", Text, primary_key=True),  # "verify" | "reset"
    Column("code_hash", Text, nullable=False),
    Column("created_at", BigInteger, nullable=False),
    Column("expires_at", BigInteger, nullable=False),
    Column("attempts", Integer, nullable=False, server_default="0"),
)

Table(
    "code_attempts", metadata,  # wrong guesses at one emailed code, per source (audit L1)
    Column("email", Text, primary_key=True),
    Column("purpose", Text, primary_key=True),
    Column("source", Text, primary_key=True),  # SHA-256 of the client IP
    Column("code_created_at", BigInteger, nullable=False),  # which code these guesses were at
    Column("count", Integer, nullable=False),
)

Table(
    "login_failures", metadata,  # wrong passwords per email, for backoff across workers and IPs (audit L6)
    Column("email", Text, primary_key=True),
    Column("count", Integer, nullable=False),
    Column("last_at", BigInteger, nullable=False),
)

Table(
    "usage_daily", metadata,  # anonymous usage counts per UTC day: no IPs, users or domains (usage.py)
    Column("day", Text, primary_key=True),  # YYYY-MM-DD
    Column("event", Text, primary_key=True),
    Column("count", Integer, nullable=False),
)

Table(
    "result_feedback", metadata,  # "this result looks wrong" reports: no IP, account or email
    Column("id", Integer, primary_key=True),
    Column("domain", Text, nullable=False),
    Column("check_name", Text, nullable=False),  # spf | dkim | dmarc | mx | score | other
    Column("note", Text, nullable=False),
    Column("score", Integer),  # what the user was shown
    Column("grade", Text),
    Column("source", Text, nullable=False),  # web | app
    Column("created_at", BigInteger, nullable=False),
    Index("result_feedback_at", "created_at"),
)

# Hosted DMARC reports (report_store.py). Each inbox has its own reporting address, so only someone
# who can edit the domain's DMARC record can send reports into it: that is the proof of ownership.
Table(
    "report_inboxes", metadata,
    Column("id", Integer, primary_key=True),
    Column("domain", Text, nullable=False),
    Column("email", Text, nullable=False),  # where the private dashboard link goes
    Column("token_hash", Text, nullable=False, unique=True),  # the dashboard link's token, hashed
    Column("tag", Text, nullable=False, unique=True),  # local part of its reporting address
    Column("confirmed", Integer, nullable=False, server_default="0"),
    Column("created_at", BigInteger, nullable=False),
)

Table(
    "dmarc_reports", metadata,
    Column("id", Integer, primary_key=True),
    Column("inbox_id", Integer, ForeignKey("report_inboxes.id", ondelete="CASCADE"), nullable=False),
    Column("org_name", Text, nullable=False),  # the receiver that sent it: google.com, Outlook.com ...
    Column("report_id", Text, nullable=False),
    Column("begin_at", BigInteger, nullable=False),
    Column("end_at", BigInteger, nullable=False),
    Column("policy", Text),  # p= the receiver saw
    Column("total", Integer, nullable=False),
    Column("passed", Integer, nullable=False),
    Column("received_at", BigInteger, nullable=False),
    UniqueConstraint("inbox_id", "org_name", "report_id", name="dmarc_reports_once"),  # resends are ignored
    Index("dmarc_reports_inbox_end", "inbox_id", "end_at"),
)

Table(
    "inbox_notices", metadata,  # what a report inbox's owner was already emailed about (report_alerts.py)
    Column("inbox_id", Integer, ForeignKey("report_inboxes.id", ondelete="CASCADE"), primary_key=True),
    Column("kind", Text, primary_key=True),  # sender (a new failing source) | digest (the weekly summary)
    Column("key", Text, primary_key=True),  # the source IP, or the ISO week like 2026-W43
    Column("at", BigInteger, nullable=False),
)

Table(
    "dmarc_report_sources", metadata,  # one row per sending IP in a report
    Column("id", Integer, primary_key=True),
    Column("report_id", Integer, ForeignKey("dmarc_reports.id", ondelete="CASCADE"), nullable=False),
    Column("source_ip", Text, nullable=False),
    Column("count", Integer, nullable=False),
    Column("dmarc_pass", Integer, nullable=False),
    Column("spf_aligned_pass", Integer, nullable=False),
    Column("dkim_aligned_pass", Integer, nullable=False),
    Column("classification", Text, nullable=False),  # pass | misaligned | unauthenticated
    Column("detail", Text, nullable=False),  # JSON: header_from, envelope_from, auth_results
    Index("dmarc_report_sources_report", "report_id"),
)

Table(
    "mail_log", metadata,  # every outbound email, for per-recipient and daily budgets (audit M2)
    Column("id", Integer, primary_key=True),
    Column("recipient_hash", Text, nullable=False),  # SHA-256 of the lowercased address
    Column("purpose", Text, nullable=False),
    Column("at", BigInteger, nullable=False),
    Index("mail_log_recipient", "recipient_hash", "at"),
    Index("mail_log_at", "at"),
)

_engines = {}


def database_url() -> str:
    url = os.getenv("DATABASE_URL", "").strip()
    if url:
        # Heroku/Render-style URLs name the old driver; use psycopg 3
        return re.sub(r"^postgres(ql)?://", "postgresql+psycopg://", url)
    path = os.getenv("MONITOR_DB", os.path.join("instance", "monitor.db"))
    if path != ":memory:":
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    return f"sqlite:///{path}"


def is_sqlite() -> bool:
    return database_url().startswith("sqlite")


def engine():
    url = database_url()
    if url not in _engines:
        eng = create_engine(url, pool_pre_ping=True, future=True)
        if url.startswith("sqlite"):
            @event.listens_for(eng, "connect")
            def _sqlite_pragmas(dbapi_conn, _):
                cur = dbapi_conn.cursor()
                cur.execute("PRAGMA journal_mode=WAL")
                cur.execute("PRAGMA foreign_keys=ON")
                cur.execute("PRAGMA busy_timeout=10000")
                cur.close()
        metadata.create_all(eng)
        _engines[url] = eng
    return _engines[url]


class Row(dict):
    """Readable by column name or by position, like sqlite3.Row."""

    def __getitem__(self, key):
        return list(self.values())[key] if isinstance(key, int) else super().__getitem__(key)


class _Result:
    def __init__(self, result):
        self._result = result
        self.rowcount = result.rowcount

    def fetchone(self):
        row = self._result.mappings().fetchone() if self._result.returns_rows else None
        return Row(row) if row is not None else None

    def fetchall(self):
        return [Row(r) for r in self._result.mappings().all()] if self._result.returns_rows else []


class Connection:
    """Autocommit connection taking sqlite3-style ? placeholders."""

    def __init__(self, conn):
        self._conn = conn

    def execute(self, sql: str, params: tuple = ()) -> _Result:
        names = iter(range(len(params)))
        bound = re.sub(r"\?", lambda _: f":p{next(names)}", sql)
        return _Result(self._conn.execute(text(bound), {f"p{i}": v for i, v in enumerate(params)}))


@contextmanager
def connect():
    conn = engine().connect().execution_options(isolation_level="AUTOCOMMIT")
    try:
        yield Connection(conn)
    finally:
        conn.close()
