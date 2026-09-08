"""
dns_collector.py — DNS record collection with caching.
"""

import logging

import dns.exception
import dns.resolver
from email_checker.cache import dns_cache
from email_checker.errors import DNSLookupError, DNSTimeoutError

logger = logging.getLogger(__name__)


def safe_dns_query(domain: str, record_type: str, use_cache: bool = True) -> list:
    """
    Query DNS with caching, timeout, and retry logic.

    Args:
        domain: Domain to query
        record_type: DNS record type (TXT, MX, etc.)
        use_cache: Whether to use cache (default True)

    Returns:
        List of record strings

    Raises:
        DNSTimeoutError: On timeout
        DNSLookupError: On infrastructure failure
    """
    cache_key = f"{record_type}:{domain}"

    # Check cache
    if use_cache:
        cached = dns_cache.get(cache_key)
        if cached is not None:
            logger.debug(f"Cache hit for {cache_key}")
            return cached

    try:
        answers = dns.resolver.resolve(
            domain, record_type, lifetime=5.0, raise_on_no_answer=False
        )
    except dns.resolver.NXDOMAIN:
        result = []
        _cache_result(cache_key, result, use_cache)
        return result
    except dns.exception.Timeout:
        raise DNSTimeoutError(f"DNS timeout resolving {domain}") from None
    except dns.resolver.NoNameservers:
        raise DNSLookupError(f"No nameservers available for {domain}") from None
    except Exception as e:
        raise DNSLookupError(f"DNS error for {domain}: {e}") from None

    records = []
    for rdata in answers:
        records.append(rdata.to_text().strip('"'))

    _cache_result(cache_key, records, use_cache)
    return records


def _cache_result(key: str, value: list, use_cache: bool) -> None:
    """Store result in cache if enabled."""
    if use_cache:
        dns_cache.set(key, value)


def query_spf(domain: str) -> list:
    """Fetch SPF records for a domain."""
    spf_records = []

    txt_records = safe_dns_query(domain, "TXT")
    for record in txt_records:
        if record.startswith("v=spf1"):
            spf_records.append(record)

    try:
        spf_type_records = safe_dns_query(domain, "SPF")
        spf_records.extend(spf_type_records)
    except Exception:
        pass

    return spf_records


def query_dmarc(domain: str) -> list:
    """Fetch DMARC records."""
    lookup_name = f"_dmarc.{domain}"
    records = safe_dns_query(lookup_name, "TXT")
    return [r for r in records if r.startswith("v=DMARC1")]


def query_dkim(domain: str, selector: str) -> list:
    """Fetch DKIM records for a selector."""
    lookup_name = f"{selector}._domainkey.{domain}"
    records = safe_dns_query(lookup_name, "TXT")
    return [r for r in records if r.startswith("v=DKIM1")]


def query_mtasts(domain: str) -> list:
    """Fetch MTA-STS records."""
    lookup_name = f"_mta-sts.{domain}"
    records = safe_dns_query(lookup_name, "TXT")
    return [r for r in records if r.startswith("v=STSv1")]
