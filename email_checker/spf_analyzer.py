"""
spf_analyzer.py — Comprehensive SPF analysis with recursive lookup counting.
"""

import ipaddress
import logging

import dns.resolver
from email_checker.dns_collecter import safe_dns_query

logger = logging.getLogger(__name__)

# RFC 7208 §4.6.4: Maximum DNS lookups allowed
MAX_DNS_LOOKUPS = 10

# Mechanisms that cause DNS lookups
LOOKUP_MECHANISMS = {"include", "a", "mx", "ptr", "exists", "redirect"}


def parse_spf_record(record: str) -> list:
    """Parse SPF record into mechanisms."""
    parts = record.split()

    if not parts or parts[0] != "v=spf1":
        return []

    return parts[1:]


def parse_mechanism(mechanism: str) -> dict:
    """Parse a single SPF mechanism."""
    original = mechanism

    qualifier = "+"
    if mechanism and mechanism[0] in "+-~?":
        qualifier = mechanism[0]
        mechanism = mechanism[1:]

    if ":" in mechanism:
        mech_type, value = mechanism.split(":", 1)
    else:
        mech_type = mechanism
        value = ""

    return {
        "qualifier": qualifier,
        "type": mech_type,
        "value": value,
        "raw": original,
    }


def count_dns_lookups(
    mechanisms: list, domain: str, depth: int = 0, visited_domains: set = None
) -> int:
    """
    Recursively count DNS lookups per RFC 7208.

    This is the KEY improvement — it follows includes recursively.
    """
    if visited_domains is None:
        visited_domains = set()

    if depth > 5:  # Prevent infinite recursion
        return 0

    count = 0

    for mech in mechanisms:
        mech_type = mech["type"]

        if mech_type == "include":
            count += 1  # The include itself
            include_domain = mech.get("value", "")

            if include_domain and include_domain not in visited_domains:
                visited_domains.add(include_domain)
                # Recursively check the included domain's SPF
                try:
                    include_records = safe_dns_query(include_domain, "TXT")
                    for record in include_records:
                        if record.startswith("v=spf1"):
                            sub_mechanisms = parse_spf_record(record)
                            sub_parsed = [parse_mechanism(m) for m in sub_mechanisms]
                            count += count_dns_lookups(
                                sub_parsed, include_domain, depth + 1, visited_domains
                            )
                except Exception as e:
                    logger.debug(f"Could not resolve include {include_domain}: {e}")

        elif mech_type == "a":
            count += 1

        elif mech_type == "mx":
            count += 1
            # MX also causes additional A record lookups
            try:
                mx_records = safe_dns_query(domain, "MX")
                count += len(mx_records)
            except Exception:
                pass

        elif mech_type == "ptr":
            count += 1  # PTR causes lookups (deprecated)

        elif mech_type == "exists":
            count += 1

        elif mech_type == "redirect":
            count += 1
            redirect_domain = mech.get("value", "")
            if redirect_domain and redirect_domain not in visited_domains:
                visited_domains.add(redirect_domain)
                try:
                    redirect_records = safe_dns_query(redirect_domain, "TXT")
                    for record in redirect_records:
                        if record.startswith("v=spf1"):
                            sub_mechanisms = parse_spf_record(record)
                            sub_parsed = [parse_mechanism(m) for m in sub_mechanisms]
                            count += count_dns_lookups(
                                sub_parsed, redirect_domain, depth + 1, visited_domains
                            )
                except Exception as e:
                    logger.debug(f"Could not resolve redirect {redirect_domain}: {e}")

    return count


def detect_spf_issues(record: str, mechanisms: list) -> list:
    """Detect all SPF misconfigurations."""
    issues = []

    if not mechanisms:
        issues.append(
            {
                "type": "empty_spf_record",
                "severity": "high",
                "description": "SPF record exists but has no mechanisms.",
            }
        )
        return issues

    # Check 1: Ends with +all
    last_mech = mechanisms[-1]
    if last_mech["type"] == "all" and last_mech["qualifier"] == "+":
        issues.append(
            {
                "type": "permissive_all",
                "severity": "critical",
                "description": "SPF ends with '+all' — anyone can send email for this domain.",
            }
        )

    # Check 2: Ends with ~all (soft fail)
    if last_mech["type"] == "all" and last_mech["qualifier"] == "~":
        issues.append(
            {
                "type": "softfail_all",
                "severity": "medium",
                "description": "SPF uses ~all (soft fail). Consider -all for stronger protection.",
            }
        )

    # Check 3: No 'all' mechanism
    if last_mech["type"] != "all":
        issues.append(
            {
                "type": "no_all_mechanism",
                "severity": "high",
                "description": "SPF record doesn't end with 'all' — ambiguous handling.",
            }
        )

    # Check 4: Uses deprecated ptr
    if any(m["type"] == "ptr" for m in mechanisms):
        issues.append(
            {
                "type": "deprecated_ptr",
                "severity": "medium",
                "description": "SPF uses deprecated 'ptr' mechanism (RFC 7208 §5.5).",
            }
        )

    # Check 5: Validate IP addresses
    for mech in mechanisms:
        if mech["type"] in ("ip4", "ip6") and mech["value"]:
            try:
                # Check if it's valid CIDR notation
                ipaddress.ip_network(mech["value"], strict=False)
            except ValueError:
                issues.append(
                    {
                        "type": "invalid_ip",
                        "severity": "high",
                        "description": f"Invalid IP address in SPF: {mech['value']}",
                    }
                )

    return issues


def analyze_spf(domain: str) -> dict:
    """Main SPF analysis function."""
    result = {
        "exists": False,
        "raw_record": "",
        "analysis": {},
        "issues": [],
        "score": 0,
        "max_score": 40,
    }

    records = safe_dns_query(domain, "TXT")
    spf_records = [r for r in records if r.startswith("v=spf1")]

    if not spf_records:
        result["issues"].append(
            {
                "type": "no_spf_record",
                "severity": "high",
                "description": f"No SPF record found for {domain}.",
            }
        )
        return result

    result["exists"] = True
    result["raw_record"] = spf_records[0]

    # Check multiple records
    if len(spf_records) > 1:
        result["issues"].append(
            {
                "type": "multiple_spf_records",
                "severity": "medium",
                "description": f"Found {len(spf_records)} SPF records. RFC 7208 allows only one.",
            }
        )

    mechanisms = parse_spf_record(spf_records[0])
    parsed = [parse_mechanism(m) for m in mechanisms]

    # Count lookups recursively
    lookup_count = count_dns_lookups(parsed, domain)

    if lookup_count > MAX_DNS_LOOKUPS:
        result["issues"].append(
            {
                "type": "too_many_lookups",
                "severity": "high",
                "description": f"SPF requires {lookup_count} DNS lookups (limit: {MAX_DNS_LOOKUPS}).",
            }
        )

    # Detect other issues
    issues = detect_spf_issues(spf_records[0], parsed)
    result["issues"].extend(issues)

    result["analysis"] = {
        "record_count": len(spf_records),
        "mechanisms": parsed,
        "lookup_count": lookup_count,
        "lookup_limit": MAX_DNS_LOOKUPS,
        "record_length": len(spf_records[0]),
        "exceeds_lookup_limit": lookup_count > MAX_DNS_LOOKUPS,
    }

    # Score
    score = 0
    if result["exists"]:
        score += 10
    if lookup_count <= MAX_DNS_LOOKUPS:
        score += 10
    if parsed and parsed[-1]["type"] == "all" and parsed[-1]["qualifier"] == "-":
        score += 10
    if not any(m["type"] == "ptr" for m in parsed):
        score += 5
    if len(spf_records[0]) <= 255:
        score += 5

    result["score"] = min(score, 40)

    return result
