"""
test_analyzers.py — Comprehensive tests for all analyzers.
"""

import pytest
from email_checker.dkim_analyzer import analyze_dkim
from email_checker.dmarc_analyzer import analyze_dmarc
from email_checker.errors import DomainValidationError
from email_checker.mx_analyzer import analyze_mx
from email_checker.spf_analyzer import analyze_spf
from email_checker.validators import validate_domain, validate_domain_safe

# These tests query live DNS; run them with `pytest -m network`
pytestmark = pytest.mark.network

# ============================================
# DOMAIN VALIDATION TESTS
# ============================================


class TestDomainValidation:
    """Test domain validation."""

    def test_valid_domain(self):
        assert validate_domain("google.com") == "google.com"
        assert validate_domain("sub.example.co.uk") == "sub.example.co.uk"
        assert validate_domain("EXAMPLE.com") == "example.com"

    def test_invalid_empty(self):
        with pytest.raises(DomainValidationError):
            validate_domain("")

    def test_invalid_short(self):
        with pytest.raises(DomainValidationError):
            validate_domain("a")

    def test_invalid_no_dot(self):
        with pytest.raises(DomainValidationError):
            validate_domain("example")

    def test_invalid_spaces(self):
        with pytest.raises(DomainValidationError):
            validate_domain("not a domain")

    def test_trailing_dot(self):
        assert validate_domain("example.com.") == "example.com"

    def test_safe_rejects_ip(self):
        with pytest.raises(DomainValidationError):
            validate_domain_safe("192.168.1.1")


# ============================================
# SPF ANALYZER TESTS
# ============================================


class TestSPFAnalyzer:
    """Test SPF analysis."""

    def test_google_spf_exists(self):
        result = analyze_spf("google.com")
        assert result["exists"] == True
        assert result["raw_record"].startswith("v=spf1")

    def test_spf_score_range(self):
        result = analyze_spf("google.com")
        assert 0 <= result["score"] <= result["max_score"]
        assert result["max_score"] == 40

    def test_spf_has_analysis(self):
        result = analyze_spf("google.com")
        assert "lookup_count" in result["analysis"]
        assert "mechanisms" in result["analysis"]

    def test_nonexistent_domain(self):
        result = analyze_spf("this-domain-does-not-exist-xyz.com")
        assert result["exists"] == False
        assert result["score"] == 0


# ============================================
# DKIM ANALYZER TESTS
# ============================================


class TestDKIMAnalyzer:
    """Test DKIM analysis."""

    def test_dkim_structure(self):
        result = analyze_dkim("google.com")
        assert "exists" in result
        assert "score" in result
        assert "max_score" in result
        assert result["max_score"] == 30

    def test_dkim_score_range(self):
        result = analyze_dkim("google.com")
        assert 0 <= result["score"] <= 30


# ============================================
# DMARC ANALYZER TESTS
# ============================================


class TestDMARCAnalyzer:
    """Test DMARC analysis."""

    def test_google_dmarc(self):
        result = analyze_dmarc("google.com")
        assert result["exists"] == True
        assert result["analysis"]["policy"] == "reject"

    def test_dmarc_structure(self):
        result = analyze_dmarc("google.com")
        assert result["max_score"] == 30
        assert "policy" in result["analysis"]

    def test_nonexistent_domain(self):
        result = analyze_dmarc("this-domain-does-not-exist-xyz.com")
        assert result["exists"] == False


# ============================================
# MX ANALYZER TESTS
# ============================================


class TestMXAnalyzer:
    """Test MX analysis."""

    def test_google_mx(self):
        result = analyze_mx("google.com")
        assert result["exists"] == True
        assert result["analysis"]["server_count"] >= 1


# ============================================
# RUN ALL TESTS
# ============================================

if __name__ == "__main__":
    pytest.main([__file__, "-v"])
