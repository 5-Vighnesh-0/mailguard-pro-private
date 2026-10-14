"""
accounts.py — Accounts for the mobile app: email + password, or a provider
login (Apple, Google or GitHub; see oauth.py).

Passwords are hashed with werkzeug's scrypt. Sign-in returns a random bearer
token; only its SHA-256 is stored, as with monitor tokens. A signed-in user's
scan history is kept in saved_scans so it follows them across devices.

Email addresses are proven with an emailed 6-digit code (sign-up sends one)
or by a provider login. Provider logins link to an existing account with the
same (provider-verified) email; if that account never proved its address,
linking clears its password and sessions, otherwise someone could pre-register
a victim's email and keep a way in after the victim signs in with Google.

Password reset is by emailed code too; requests look identical whether or not
the email has an account.
"""

import hashlib
import hmac
import json
import re
import secrets
import time

from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from email_checker.db import connect
from email_checker.mailer import send_mail

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]{1,64}@[A-Za-z0-9.\-]{1,253}\.[A-Za-z]{2,}$")
SESSION_TTL = 90 * 24 * 3600
CODE_TTL = 15 * 60
CODE_RESEND = 60  # seconds before a new code may be sent
CODE_ATTEMPTS = 5  # wrong guesses per source (IP) at one code
CODE_ATTEMPTS_TOTAL = 10  # wrong guesses from everyone before the code burns
MAX_SAVED = 200
# Compared against when the email is unknown, so a miss takes as long as a wrong password
_DUMMY_HASH = generate_password_hash("not-a-real-password")


class AccountError(Exception):
    """User-facing account error."""


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _clean_email(email: str) -> str:
    email = email.strip().lower()
    if not EMAIL_RE.match(email):
        raise AccountError("Enter a valid email address.")
    return email


def _check_password(password: str) -> str:
    if not 8 <= len(password) <= 128:
        raise AccountError("Use a password of 8 to 128 characters.")
    return password


def _user(conn, user_id: int) -> dict:
    """What the app shows about an account: never the id or any secret."""
    row = conn.execute("SELECT email, password_hash, created_at FROM users WHERE id = ?", (user_id,)).fetchone()
    verified = conn.execute("SELECT 1 FROM verified_users WHERE user_id = ?", (user_id,)).fetchone() is not None
    profile = conn.execute("SELECT display_name FROM profiles WHERE user_id = ?", (user_id,)).fetchone()
    providers = [r["provider"] for r in conn.execute("SELECT provider FROM identities WHERE user_id = ? ORDER BY provider", (user_id,)).fetchall()]
    scans = conn.execute("SELECT COUNT(*) AS n FROM saved_scans WHERE user_id = ?", (user_id,)).fetchone()["n"]
    return {
        "email": row["email"],
        "verified": verified,
        "name": profile["display_name"] if profile else None,
        "created_at": row["created_at"],
        "methods": (["password"] if row["password_hash"] else []) + providers,
        "scans": scans,
    }


def _mark_verified(conn, user_id: int) -> None:
    try:
        conn.execute("INSERT INTO verified_users (user_id, verified_at) VALUES (?, ?)", (user_id, int(time.time())))
    except IntegrityError:
        pass  # already verified


def _new_session(conn, user_id: int, now: int) -> str:
    token = secrets.token_urlsafe(32)
    conn.execute("DELETE FROM sessions WHERE user_id = ? AND expires_at < ?", (user_id, now))
    conn.execute("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)", (_hash(token), user_id, now + SESSION_TTL))
    return token


def sign_up(email: str, password: str) -> dict:
    email, password = _clean_email(email), _check_password(password)
    now = int(time.time())
    with connect() as conn:
        if conn.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
            raise AccountError("An account with this email already exists. Sign in instead.")
        conn.execute("INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, ?)", (email, generate_password_hash(password), now))
        user = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        session = {"token": _new_session(conn, user["id"], now), "user": _user(conn, user["id"])}
    send_code(email, "verify")
    return session


LOGIN_FREE_FAILURES = 5  # wrong passwords per email before backoff starts
LOGIN_MAX_WAIT = 3600


def _login_wait(count: int) -> int:
    """Seconds to wait after `count` wrong passwords: 1, 2, 4... minutes, capped at an hour."""
    return 0 if count < LOGIN_FREE_FAILURES else min(LOGIN_MAX_WAIT, 60 * 2 ** (count - LOGIN_FREE_FAILURES))


def sign_in(email: str, password: str) -> dict:
    email = email.strip().lower()
    now = int(time.time())
    with connect() as conn:
        # Per-email throttle, shared by every worker and IP (audit L6: per-IP limits alone don't
        # slow credential stuffing). Counted for unknown emails too, so it reveals nothing.
        # A day without failures starts the count afresh (and keeps the table small)
        conn.execute("DELETE FROM login_failures WHERE last_at < ?", (now - 86400,))
        fail = conn.execute("SELECT count, last_at FROM login_failures WHERE email = ?", (email,)).fetchone()
        wait = _login_wait(fail["count"]) - (now - fail["last_at"]) if fail else 0
        if wait > 0:
            raise AccountError(f"Too many wrong passwords. Try again in {max(1, round(wait / 60))} min, or reset your password.")
        user = conn.execute("SELECT id, email, password_hash FROM users WHERE email = ?", (email,)).fetchone()
        # Provider-only accounts have no password ("")
        ok = check_password_hash(user["password_hash"] if user and user["password_hash"] else _DUMMY_HASH, password)
        if not user or not ok:
            n = (fail["count"] if fail else 0) + 1
            conn.execute("DELETE FROM login_failures WHERE email = ?", (email,))
            conn.execute("INSERT INTO login_failures (email, count, last_at) VALUES (?, ?, ?)", (email, n, now))
            raise AccountError("Email or password is incorrect.")
        conn.execute("DELETE FROM login_failures WHERE email = ?", (email,))
        return {"token": _new_session(conn, user["id"], now), "user": _user(conn, user["id"])}


def user_for(token: str) -> dict | None:
    if not token:
        return None
    with connect() as conn:
        row = conn.execute(
            "SELECT u.id FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
            (_hash(token), int(time.time())),
        ).fetchone()
        return {"id": row["id"], **_user(conn, row["id"])} if row else None


def set_name(user_id: int, name: str) -> dict:
    """Display name: 1-40 visible characters, whitespace collapsed; empty clears it."""
    name = " ".join(str(name).split())
    if len(name) > 40 or any(ord(ch) < 32 for ch in name):
        raise AccountError("Use a name of up to 40 characters.")
    with connect() as conn:
        conn.execute("DELETE FROM profiles WHERE user_id = ?", (user_id,))
        if name:
            conn.execute("INSERT INTO profiles (user_id, display_name) VALUES (?, ?)", (user_id, name))
        return _user(conn, user_id)


def change_password(user_id: int, token: str, current: str, new: str) -> dict:
    """Change (or, for Google/GitHub/Apple-only accounts, set) the password; other devices are signed out."""
    new = _check_password(new)
    with connect() as conn:
        row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user_id,)).fetchone()
        if row["password_hash"] and not check_password_hash(row["password_hash"], current):
            raise AccountError("Your current password is incorrect.")
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (generate_password_hash(new), user_id))
        conn.execute("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", (user_id, _hash(token)))
        return _user(conn, user_id)


def sign_out(token: str) -> None:
    with connect() as conn:
        conn.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash(token),))


def delete_account(user_id: int) -> None:
    with connect() as conn:
        # Explicit deletes: SQLite only cascades when foreign_keys is on for this connection
        conn.execute("DELETE FROM saved_scans WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM identities WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM verified_users WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM profiles WHERE user_id = ?", (user_id,))
        email = conn.execute("SELECT email FROM users WHERE id = ?", (user_id,)).fetchone()
        if email:
            for table in ("email_codes", "code_attempts", "login_failures"):
                conn.execute(f"DELETE FROM {table} WHERE email = ?", (email["email"],))
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM users WHERE id = ?", (user_id,))


def saved(user_id: int) -> list:
    with connect() as conn:
        rows = conn.execute(
            "SELECT domain, score, grade, scanned_at FROM saved_scans WHERE user_id = ? ORDER BY scanned_at DESC LIMIT ?",
            (user_id, MAX_SAVED),
        ).fetchall()
    return [{"domain": r["domain"], "score": r["score"], "grade": r["grade"], "scanned_at": r["scanned_at"]} for r in rows]


def save(user_id: int, domain: str, score: int, grade: str, scanned_at: int) -> None:
    with connect() as conn:
        # Portable upsert (SQLite and Postgres): keep the newest scan per domain
        conn.execute("DELETE FROM saved_scans WHERE user_id = ? AND domain = ? AND scanned_at <= ?", (user_id, domain, scanned_at))
        if not conn.execute("SELECT 1 FROM saved_scans WHERE user_id = ? AND domain = ?", (user_id, domain)).fetchone():
            try:
                conn.execute(
                    "INSERT INTO saved_scans (user_id, domain, score, grade, scanned_at) VALUES (?, ?, ?, ?, ?)",
                    (user_id, domain, score, grade, scanned_at),
                )
            except IntegrityError:
                pass  # another device saved the same domain at the same moment


def forget(user_id: int, domain: str) -> None:
    with connect() as conn:
        conn.execute("DELETE FROM saved_scans WHERE user_id = ? AND domain = ?", (user_id, domain))


def sign_in_with(provider: str, subject: str, email: str | None) -> dict:
    """Sign in with a provider identity; email must already be verified by the provider."""
    return start_session(user_for_identity(provider, subject, email))


def start_session(user_id: int) -> dict:
    with connect() as conn:
        return {"token": _new_session(conn, user_id, int(time.time())), "user": _user(conn, user_id)}


def user_for_identity(provider: str, subject: str, email: str | None) -> int:
    """The account a provider identity belongs to, creating or linking it as needed."""
    now = int(time.time())
    with connect() as conn:
        row = conn.execute("SELECT user_id FROM identities WHERE provider = ? AND subject = ?", (provider, subject)).fetchone()
        if row:
            user_id = row["user_id"]
        else:
            if not email:
                raise AccountError(f"Your {provider.title()} account didn't share an email address. Try another sign-in option.")
            email = _clean_email(email)
            user = conn.execute("SELECT id, password_hash FROM users WHERE email = ?", (email,)).fetchone()
            if user:
                user_id = user["id"]
                proven = conn.execute("SELECT 1 FROM verified_users WHERE user_id = ?", (user_id,)).fetchone()
                if user["password_hash"] and not proven:
                    conn.execute("UPDATE users SET password_hash = '' WHERE id = ?", (user_id,))
                    conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
            else:
                try:
                    conn.execute("INSERT INTO users (email, password_hash, created_at) VALUES (?, '', ?)", (email, now))
                except IntegrityError:
                    pass  # created by a concurrent sign-in a moment ago
                user_id = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()["id"]
            try:
                conn.execute("INSERT INTO identities (provider, subject, user_id) VALUES (?, ?, ?)", (provider, subject, user_id))
            except IntegrityError:
                user_id = conn.execute("SELECT user_id FROM identities WHERE provider = ? AND subject = ?", (provider, subject)).fetchone()["user_id"]
            # The provider vouched for this address
            _mark_verified(conn, user_id)
        return user_id


# ---------------------------------------------------------------- emailed codes

_SUBJECTS = {
    "verify": ("Confirm your MailGuard email", "Your MailGuard verification code is {code}.\n\nEnter it in the app to confirm this address. It expires in 15 minutes."),
    "reset": ("Reset your MailGuard password", "Your MailGuard password reset code is {code}.\n\nEnter it in the app to choose a new password. It expires in 15 minutes.\n\nIf you didn't ask for this, ignore this email; your password stays the same."),
}


def _code_hash(email: str, purpose: str, code: str) -> str:
    return hashlib.sha256(f"{purpose}:{email}:{code}".encode()).hexdigest()


def send_code(email: str, purpose: str) -> None:
    """Email a fresh 6-digit code, at most once a minute per address and purpose.

    No day-long lockout (audit L1: an attacker could keep the owner out of reset): every code
    starts fresh, guesses are counted per source in _take_code, and the mail budget
    (mailer.PER_RECIPIENT_DAY) bounds how many codes, so guesses, a day can exist.
    """
    now = int(time.time())
    code = f"{secrets.randbelow(10**6):06d}"
    with connect() as conn:
        row = conn.execute("SELECT created_at FROM email_codes WHERE email = ? AND purpose = ?", (email, purpose)).fetchone()
        if row and now - row["created_at"] < CODE_RESEND:
            return
    subject, body = _SUBJECTS[purpose]
    # Store only a code that was actually sent: otherwise, once the address's mail budget is
    # used up, every request would silently replace the code the owner already has
    if not send_mail(email, subject, body.format(code=code), purpose=purpose):
        return
    with connect() as conn:
        conn.execute("DELETE FROM email_codes WHERE email = ? AND purpose = ?", (email, purpose))
        conn.execute("DELETE FROM code_attempts WHERE email = ? AND purpose = ?", (email, purpose))
        conn.execute("DELETE FROM code_attempts WHERE code_created_at < ?", (now - 86400,))  # codes long expired
        conn.execute(
            "INSERT INTO email_codes (email, purpose, code_hash, created_at, expires_at, attempts) VALUES (?, ?, ?, ?, ?, 0)",
            (email, purpose, _code_hash(email, purpose, code), now, now + CODE_TTL),
        )


def _take_code(conn, email: str, purpose: str, code: str, source: str = "") -> bool:
    """Consume the code if it matches. Wrong guesses count per source (5) and in total (10, then
    the code burns), so one attacker's guesses can't lock the owner out of their own code."""
    row = conn.execute("SELECT code_hash, created_at, expires_at, attempts FROM email_codes WHERE email = ? AND purpose = ?", (email, purpose)).fetchone()
    if not row or row["expires_at"] < int(time.time()) or row["attempts"] >= CODE_ATTEMPTS_TOTAL:
        return False
    src = hashlib.sha256(source.encode()).hexdigest()
    mine = conn.execute("SELECT code_created_at, count FROM code_attempts WHERE email = ? AND purpose = ? AND source = ?", (email, purpose, src)).fetchone()
    mine_n = mine["count"] if mine and mine["code_created_at"] == row["created_at"] else 0
    if mine_n >= CODE_ATTEMPTS:
        return False
    if hmac.compare_digest(row["code_hash"], _code_hash(email, purpose, code.strip())):
        # Conditional delete: two concurrent correct submissions can't both succeed
        if conn.execute("DELETE FROM email_codes WHERE email = ? AND purpose = ? AND code_hash = ?", (email, purpose, row["code_hash"])).rowcount != 1:
            return False
        conn.execute("DELETE FROM code_attempts WHERE email = ? AND purpose = ?", (email, purpose))
        return True
    conn.execute("UPDATE email_codes SET attempts = attempts + 1 WHERE email = ? AND purpose = ?", (email, purpose))
    conn.execute("DELETE FROM code_attempts WHERE email = ? AND purpose = ? AND source = ?", (email, purpose, src))
    conn.execute("INSERT INTO code_attempts (email, purpose, source, code_created_at, count) VALUES (?, ?, ?, ?, ?)", (email, purpose, src, row["created_at"], mine_n + 1))
    return False


def request_reset(email: str) -> None:
    email = email.strip().lower()
    with connect() as conn:
        known = conn.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone()
    if known:
        send_code(email, "reset")


def reset_password(email: str, code: str, password: str, source: str = "") -> dict:
    email, password = email.strip().lower(), _check_password(password)
    with connect() as conn:
        user = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if not user or not _take_code(conn, email, "reset", code, source):
            raise AccountError("That code is wrong or has expired. Request a new one.")
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (generate_password_hash(password), user["id"]))
        conn.execute("DELETE FROM login_failures WHERE email = ?", (email,))  # the owner proved themselves
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))  # sign out every other device
        _mark_verified(conn, user["id"])  # the code proved the address
        return {"token": _new_session(conn, user["id"], int(time.time())), "user": _user(conn, user["id"])}


def verify_email(user: dict, code: str) -> dict:
    with connect() as conn:
        if not user["verified"]:
            if not _take_code(conn, user["email"], "verify", code):
                raise AccountError("That code is wrong or has expired. Request a new one.")
            _mark_verified(conn, user["id"])
        return _user(conn, user["id"])


# ---------------------------------------------------------------- single-use values


def put_pending(key: str, data: dict, ttl: int) -> None:
    now = int(time.time())
    with connect() as conn:
        conn.execute("DELETE FROM oauth_pending WHERE expires_at < ?", (now,))
        conn.execute("INSERT INTO oauth_pending (key_hash, data, expires_at) VALUES (?, ?, ?)", (_hash(key), json.dumps(data), now + ttl))


def take_pending(key: str) -> dict | None:
    """Return and delete the value; a second take (or a replay) gets None."""
    if not key:
        return None
    with connect() as conn:
        row = conn.execute("SELECT data, expires_at FROM oauth_pending WHERE key_hash = ?", (_hash(key),)).fetchone()
        if not row or conn.execute("DELETE FROM oauth_pending WHERE key_hash = ?", (_hash(key),)).rowcount != 1:
            return None
    return json.loads(row["data"]) if row["expires_at"] >= int(time.time()) else None
