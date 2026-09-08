"""
domain_limiter.py — Per-domain rate limiting to prevent target probing.
"""

import threading
import time
from collections import defaultdict


class DomainRateLimiter:
    """Limits how often each domain can be analyzed."""

    def __init__(self, max_per_domain: int = 5, window_seconds: int = 300):
        self.max_per_domain = max_per_domain
        self.window_seconds = window_seconds
        self._queries = defaultdict(list)
        self._lock = threading.Lock()

    def allow(self, domain: str) -> bool:
        """Check if domain is within rate limit."""
        with self._lock:
            now = time.time()
            self._queries[domain] = [
                t for t in self._queries[domain] if now - t < self.window_seconds
            ]

            if len(self._queries[domain]) >= self.max_per_domain:
                return False

            self._queries[domain].append(now)
            return True

    def get_remaining(self, domain: str) -> int:
        """Get remaining queries for a domain."""
        with self._lock:
            now = time.time()
            recent = [t for t in self._queries[domain] if now - t < self.window_seconds]
            return max(0, self.max_per_domain - len(recent))


# Global instance
domain_limiter = DomainRateLimiter()
