"""
spam_analyzer.py — Checks DNS-based spam prevention signals.

These checks help determine if a domain's email is LIKELY to be
treated as spam or genuine by receiving servers.
"""

import logging

import dns.resolver
from email_checker.dns_collecter import safe_dns_query

logger = logging.getLogger(__name__)


def analyze_spam_signals(domain: str) -> dict:
    """
    Check spam-related DNS signals for a domain.

    Returns:
        Result dict with spam analysis
    """
    result = {
        "exists": False,
        "raw_record": "",
        "analysis": {},
        "issues": [],
        "score": 0,
        "max_score": 15,
    }

    signals = {}

    # 1. Check if domain has MX (required for receiving email)
    mx_records = safe_dns_query(domain, "MX")
    if mx_records:
        signals["has_mx"] = True
        signals["mx_count"] = len(mx_records)
        result["score"] += 3
    else:
        signals["has_mx"] = False
        result["issues"].append(
            {
                "type": "no_mx_for_receiving",
                "severity": "high",
                "description": "Domain cannot receive email (no MX records). This is unusual for legitimate domains.",
            }
        )

    # 2. Check for PTR (reverse DNS) on MX servers
    if mx_records:
        ptr_ok = True
        for record in mx_records[:3]:  # Check first 3
            parts = record.split()
            if len(parts) >= 2:
                server = parts[1].rstrip(".")
                try:
                    # Try to resolve PTR for the server
                    ptr_records = safe_dns_query(server, "PTR")
                    if not ptr_records:
                        ptr_ok = False
                        break
                except Exception:
                    ptr_ok = False
                    break

        signals["mx_has_ptr"] = ptr_ok
        if ptr_ok:
            result["score"] += 3
        else:
            result["issues"].append(
                {
                    "type": "missing_ptr",
                    "severity": "medium",
                    "description": "Some MX servers lack reverse DNS (PTR). This increases spam score.",
                }
            )

    # 3. Check for common spam-related TXT records
    # (Some domains publish anti-spam policies in TXT)
    txt_records = safe_dns_query(domain, "TXT")
    if txt_records:
        signals["has_txt"] = True
        result["score"] += 2

    # 4. Check if SPF exists (critical for email delivery)
    spf_records = [r for r in txt_records if r.startswith("v=spf1")]
    if spf_records:
        signals["has_spf"] = True
        result["score"] += 4
    else:
        signals["has_spf"] = False
        result["issues"].append(
            {
                "type": "no_spf_for_delivery",
                "severity": "critical",
                "description": "No SPF record. Email from this domain will likely be marked as spam or rejected.",
            }
        )

    # 5. Check if DKIM exists (any selector)
    dkim_found = False
    for selector in ["default", "google", "selector1", "mail"]:
        dkim_records = safe_dns_query(f"{selector}._domainkey.{domain}", "TXT")
        dkim_valid = [r for r in dkim_records if r.startswith("v=DKIM1")]
        if dkim_valid:
            dkim_found = True
            break

    signals["has_dkim"] = dkim_found
    if dkim_found:
        result["score"] += 3

    result["analysis"] = signals
    result["exists"] = True

    return result
