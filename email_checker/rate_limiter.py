"""
rate_limiter.py — Rate limiting configuration for MailGuard Pro.
"""

import logging

from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

from email_checker.store import redis_url

logger = logging.getLogger(__name__)

# Create limiter instance
# Shared counters across workers when REDIS_URL is set. If Redis goes away,
# flask-limiter falls back to per-process memory instead of failing requests.
limiter = Limiter(
    key_func=get_remote_address,
    default_limits=["30 per minute", "500 per day"],
    storage_uri=redis_url() or "memory://",
    in_memory_fallback_enabled=bool(redis_url()),
    strategy="fixed-window",
)


def get_client_ip() -> str:
    """
    The client's IP. X-Forwarded-For is only honoured through ProxyFix
    (TRUSTED_PROXY_COUNT in app.py), because anyone can forge that header.
    """
    from flask import request

    return request.remote_addr or "unknown"


def log_rate_limit_exceeded() -> None:
    """Log when a client exceeds rate limits."""
    from flask import request

    ip = get_client_ip()
    logger.warning(f"Rate limit exceeded by {ip} on {request.path}")
