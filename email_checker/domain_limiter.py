"""
domain_limiter.py — Per-domain rate limiting to prevent target probing.
"""

from email_checker.store import WindowCounter


class DomainRateLimiter:
    """Limits how often each domain can be analyzed (shared across workers via Redis)."""

    def __init__(self, max_per_domain: int = 5, window_seconds: int = 300):
        self.max_per_domain = max_per_domain
        self.window_seconds = window_seconds
        self._counter = WindowCounter("domain-limit", window_seconds)

    def allow(self, domain: str) -> bool:
        """Count this attempt; False once the domain is over its limit."""
        return self._counter.hit(domain) <= self.max_per_domain


# Global instance
domain_limiter = DomainRateLimiter()
