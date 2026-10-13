"""
turnstile.py — Cloudflare Turnstile verification for the abuse-prone POST endpoints.

On only when TURNSTILE_SECRET is set. Tokens are single-use, so every token is
sent to Cloudflare exactly once and nothing is cached: a replayed token fails
there ("timeout-or-duplicate"). Tokens and the secret are never logged.
"""

import json
import logging
import os

import certifi
import urllib3

logger = logging.getLogger(__name__)

SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
MAX_TOKEN_LEN = 2048  # Cloudflare's documented maximum

_http = urllib3.PoolManager(cert_reqs="CERT_REQUIRED", ca_certs=certifi.where(), timeout=urllib3.Timeout(total=5), retries=False)


def secret() -> str:
    return os.getenv("TURNSTILE_SECRET", "").strip()


def enabled() -> bool:
    return bool(secret())


def verify(token: str, remote_ip: str) -> bool:
    """True only if Cloudflare confirms the token. Fails closed on any error or timeout."""
    if not token or len(token) > MAX_TOKEN_LEN:
        return False
    fields = {"secret": secret(), "response": token}
    if remote_ip and remote_ip != "unknown":
        fields["remoteip"] = remote_ip
    try:
        resp = _http.request("POST", SITEVERIFY_URL, fields=fields, encode_multipart=False)
        body = json.loads(resp.data or b"{}")
    except Exception as e:  # network error, timeout, bad JSON
        logger.warning(f"Turnstile siteverify unavailable: {type(e).__name__}")
        return False
    if body.get("success") is True:
        return True
    logger.info(f"Turnstile token rejected: {body.get('error-codes', [])}")
    return False
