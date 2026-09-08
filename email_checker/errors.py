"""
errors.py — Custom exception hierarchy for MailGuard Pro.
"""


class MailGuardError(Exception):
    """Base exception for all MailGuard errors."""

    status_code = 500


class DomainValidationError(MailGuardError):
    """Raised when a domain is invalid."""

    status_code = 400


class DNSLookupError(MailGuardError):
    """Raised when DNS lookup fails."""

    status_code = 502


class DNSTimeoutError(DNSLookupError):
    """Raised when DNS query times out."""

    status_code = 504


class DNSNoAnswerError(DNSLookupError):
    """Raised when DNS returns no answer."""

    status_code = 404


class ParseError(MailGuardError):
    """Raised when a record cannot be parsed."""

    status_code = 422


class RateLimitError(MailGuardError):
    """Raised when rate limit is exceeded."""

    status_code = 429
