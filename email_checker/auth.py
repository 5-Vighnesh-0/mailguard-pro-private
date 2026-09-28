import hashlib
import hmac
import os
from functools import wraps

from flask import jsonify, request

# Comma-separated "key:secret" or "key:sha256:<hex>" pairs. Unset = keyed API disabled.
API_KEYS = os.getenv("API_KEYS", "")


def verify_api_key(api_key: str, api_secret: str) -> bool:
    """
    Verify API credentials in constant time.

    API_KEYS entries are "key:secret" or, preferably, "key:sha256:<hex>" so
    the real secret never sits in the environment:
        python -c "import hashlib; print(hashlib.sha256(b'my-secret').hexdigest())"
    """
    if not api_key or not api_secret:
        return False
    supplied_hash = hashlib.sha256(api_secret.encode()).hexdigest()
    ok = False
    for pair in API_KEYS.split(","):
        if ":" not in pair:
            continue
        valid_key, stored = pair.strip().split(":", 1)
        if stored.startswith("sha256:"):
            match = hmac.compare_digest(supplied_hash, stored[len("sha256:"):].lower())
        else:
            match = hmac.compare_digest(api_secret, stored)
        # No early exit: timing doesn't reveal which key matched
        ok |= hmac.compare_digest(api_key, valid_key) and match
    return ok


def require_api_key(func):
    """Decorator to require API key on routes."""

    @wraps(func)
    def wrapper(*args, **kwargs):
        api_key = request.headers.get("X-API-Key", "")
        api_secret = request.headers.get("X-API-Secret", "")

        if not verify_api_key(api_key, api_secret):
            return jsonify({"error": "Invalid or missing API credentials"}), 401

        return func(*args, **kwargs)

    return wrapper
