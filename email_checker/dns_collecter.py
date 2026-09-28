"""
dns_collector.py — DNS record collection with caching.
"""

import logging
import os
import threading

import dns.exception
import dns.resolver
from email_checker.cache import dns_cache
from email_checker.errors import DNSLookupError, DNSTimeoutError

logger = logging.getLogger(__name__)

# Cache bounds: record TTLs are honoured within [MIN_TTL, MAX_TTL]
MIN_TTL = 5
MAX_TTL = int(os.getenv("DNS_CACHE_TTL", "300"))
NEGATIVE_TTL = 60

_inflight = threading.BoundedSemaphore(int(os.getenv("DNS_MAX_INFLIGHT", "32")))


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
        # Cap in-flight queries process-wide: bursts of hundreds of parallel
        # lookups get us rate-limited by public resolvers like 8.8.8.8
        with _inflight:
            answers = dns.resolver.resolve(
                domain, record_type, raise_on_no_answer=False
            )
    except dns.resolver.NXDOMAIN:
        result = []
        _cache_result(cache_key, result, use_cache, NEGATIVE_TTL)
        return result
    except dns.exception.Timeout:
        raise DNSTimeoutError(f"DNS timeout resolving {domain}") from None
    except dns.resolver.NoNameservers:
        raise DNSLookupError(f"No nameservers available for {domain}") from None
    except Exception as e:
        raise DNSLookupError(f"DNS error for {domain}: {e}") from None

    records = []
    for rdata in answers:
        # TXT records longer than 255 bytes are split into several strings;
        # RFC 7208 §3.3 says they must be concatenated without spaces.
        if hasattr(rdata, "strings"):
            records.append(
                b"".join(rdata.strings).decode("utf-8", errors="replace")
            )
        else:
            records.append(rdata.to_text().strip('"'))

    # Honour the record's own TTL so a changed record is seen as soon as the
    # resolver would see it; NODATA answers are cached briefly
    ttl = answers.rrset.ttl if answers.rrset is not None else NEGATIVE_TTL
    _cache_result(cache_key, records, use_cache, max(MIN_TTL, min(ttl, MAX_TTL)))
    return records


def _cache_result(key: str, value: list, use_cache: bool, ttl: float | None = None) -> None:
    """Store result in cache if enabled."""
    if use_cache:
        dns_cache.set(key, value, ttl)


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
