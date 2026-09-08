"""
rate_limiter.py — Rate limiting configuration for MailGuard Pro.
"""

import logging

from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

logger = logging.getLogger(__name__)

# Create limiter instance
limiter = Limiter(
    key_func=get_remote_address,
    default_limits=["30 per minute", "500 per day"],
    storage_uri="memory://",  # Use Redis in production
    strategy="fixed-window",
)


def get_client_ip() -> str:
    """
    Get the real client IP address.

    Handles reverse proxy headers (X-Forwarded-For).
    """
    from flask import request

    if request.headers.get("X-Forwarded-For"):
        # First IP in the chain is the original client
        return request.headers.get("X-Forwarded-For").split(",")[0].strip()

    return request.remote_addr or "unknown"


def log_rate_limit_exceeded() -> None:
    """Log when a client exceeds rate limits."""
    from flask import request

    ip = get_client_ip()
    logger.warning(f"Rate limit exceeded by {ip} on {request.path}")
