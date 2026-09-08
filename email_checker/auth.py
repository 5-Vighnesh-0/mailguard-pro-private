import hashlib
import hmac
import os
from functools import wraps

from flask import jsonify, request

API_KEYS = os.getenv("API_KEYS", "dev-key:dev-secret")


def verify_api_key(api_key: str, api_secret: str) -> bool:
    """Verify API credentials using constant time comparison."""

    for pair in API_KEYS.split(","):
        if ":" in pair:
            valid_key, valid_secret = pair.strip().split(":")
            if (hmac.compare_digest(api_key, valid_key)) and (
                hmac.compare_digest(api_secret, valid_secret)
            ):
                return True
    return False


def require_api_key(func):
    """DEcoator to require API key on routes."""

    @wraps(func)
    def wrapper(*args, **kwargs):
        api_key = request.headers.get("X-API-Key", "")
        api_secret = request.headers.get("X-API-Secret", "")

        if not verify_api_key(api_key, api_secret):
            return jsonify({"error": "Invlid or missing API credentials"}), 401

        return func(*args, **kwards)

    return wrapper
