"""
cache.py — Simple in-memory cache for DNS results.
"""

import threading
import time
from collections import OrderedDict
from typing import Any, Optional, Tuple


class TTLCache:
    """
    Thread-safe TTL cache with LRU eviction.

    Stores results for a specified time-to-live period.
    Automatically evicts oldest entries when capacity is reached.
    """

    def __init__(self, capacity: int = 100, ttl: int = 300):
        """
        Args:
            capacity: Maximum number of entries
            ttl: Time-to-live in seconds
        """
        self.capacity = capacity
        self.ttl = ttl
        self._cache: OrderedDict[str, Tuple[float, Any]] = OrderedDict()
        self._lock = threading.Lock()

    def get(self, key: str) -> Optional[Any]:
        """Get a value if it exists and hasn't expired."""
        with self._lock:
            if key not in self._cache:
                return None

            timestamp, value = self._cache[key]

            # Check if expired
            if time.time() - timestamp > self.ttl:
                del self._cache[key]
                return None

            # Move to end (most recently used)
            self._cache.move_to_end(key)
            return value

    def set(self, key: str, value: Any) -> None:
        """Store a value."""
        with self._lock:
            # Evict oldest if at capacity
            if len(self._cache) >= self.capacity:
                self._cache.popitem(last=False)

            self._cache[key] = (time.time(), value)
            self._cache.move_to_end(key)

    def clear(self) -> None:
        """Clear all cached entries."""
        with self._lock:
            self._cache.clear()

    def __len__(self) -> int:
        """Number of cached entries."""
        return len(self._cache)

    def stats(self) -> dict:
        """Cache statistics."""
        with self._lock:
            return {
                "size": len(self._cache),
                "capacity": self.capacity,
                "ttl_seconds": self.ttl,
            }


# Global DNS cache instance
dns_cache = TTLCache(capacity=200, ttl=300)
