"""
test_app.py — Tests for the Flask application.
"""

import time

import pytest
from email_checker.cache import TTLCache
from email_checker.errors import DomainValidationError
from email_checker.validators import validate_domain


class TestDomainValidation:
    """Test domain validation."""

    def test_valid_domain(self):
        assert validate_domain("example.com") == "example.com"
        assert validate_domain("sub.example.co.uk") == "sub.example.co.uk"
        assert validate_domain("EXAMPLE.com") == "example.com"

    def test_invalid_domains(self):
        with pytest.raises(DomainValidationError):
            validate_domain("")
        with pytest.raises(DomainValidationError):
            validate_domain("not a domain")
        with pytest.raises(DomainValidationError):
            validate_domain("a")
        with pytest.raises(DomainValidationError):
            validate_domain("example")

    def test_trailing_dot(self):
        assert validate_domain("example.com.") == "example.com"


class TestTTLCache:
    """Test TTL cache."""

    def test_set_get(self):
        cache = TTLCache(capacity=10, ttl=60)
        cache.set("key1", "value1")
        assert cache.get("key1") == "value1"

    def test_expiration(self):
        cache = TTLCache(capacity=10, ttl=0)
        cache.set("key1", "value1")
        time.sleep(0.1)
        assert cache.get("key1") is None

    def test_capacity_eviction(self):
        cache = TTLCache(capacity=2, ttl=60)
        cache.set("key1", "value1")
        cache.set("key2", "value2")
        cache.set("key3", "value3")
        assert cache.get("key1") is None  # Evicted
        assert cache.get("key2") == "value2"
        assert cache.get("key3") == "value3"

    def test_lru_order(self):
        cache = TTLCache(capacity=2, ttl=60)
        cache.set("key1", "value1")
        cache.set("key2", "value2")
        cache.get("key1")  # Access key1, making it most recent
        cache.set("key3", "value3")  # Evicts key2
        assert cache.get("key1") == "value1"
        assert cache.get("key2") is None
        assert cache.get("key3") == "value3"
