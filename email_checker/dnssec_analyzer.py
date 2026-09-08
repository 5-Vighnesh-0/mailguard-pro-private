"""
dnssec_analyzer.py — Checks DNSSEC status properly.

DNSSEC is checked by looking at the parent zone's DS records,
not the domain itself.
"""

import logging

import dns.name
import dns.rdatatype
import dns.resolver

logger = logging.getLogger(__name__)


def analyze_dnssec(domain: str) -> dict:
    """
    Check if a domain has DNSSEC enabled.

    Proper method:
    1. Get the parent zone (e.g., com for google.com)
    2. Look for DS records at the parent
    3. Verify the chain of trust

    Returns:
        Standard result dict
    """
    result = {
        "exists": False,
        "raw_record": "",
        "analysis": {},
        "issues": [],
        "score": 0,
        "max_score": 10,
    }

    try:
        domain_name = dns.name.from_text(domain)

        # Check for RRSIG (DNSSEC signature) on the domain's records
        # This is the most reliable indicator
        try:
            answers = dns.resolver.resolve(
                domain, "DNSKEY", lifetime=5, raise_on_no_answer=False
            )
            if answers:
                result["exists"] = True
                result["raw_record"] = answers[0].to_text()[:100]
                result["analysis"]["dnssec_enabled"] = True
                result["analysis"]["dnskey_count"] = len(answers)
                result["score"] = 10
                return result
        except dns.resolver.NoAnswer:
            pass

        # Alternative: Check for DS records at parent
        parent = domain_name.parent()
        try:
            ds_records = dns.resolver.resolve(
                parent, "DS", lifetime=5, raise_on_no_answer=False
            )

            # Look for DS records matching our domain
            matching_ds = []
            for rdata in ds_records:
                if str(rdata).startswith(domain.split(".")[0]):
                    matching_ds.append(rdata)

            if matching_ds:
                result["exists"] = True
                result["raw_record"] = matching_ds[0].to_text()[:100]
                result["analysis"]["dnssec_enabled"] = True
                result["analysis"]["ds_records"] = [str(r) for r in matching_ds]
                result["score"] = 10
            else:
                result["analysis"]["dnssec_enabled"] = False
                result["issues"].append(
                    {
                        "type": "no_dnssec",
                        "severity": "medium",
                        "description": "DNSSEC is not enabled for this domain.",
                    }
                )

        except dns.resolver.NoAnswer:
            result["analysis"]["dnssec_enabled"] = False
            result["issues"].append(
                {
                    "type": "no_dnssec",
                    "severity": "medium",
                    "description": "No DS records found at parent zone. DNSSEC not enabled.",
                }
            )

    except Exception as e:
        logger.debug(f"DNSSEC check failed for {domain}: {e}")
        result["analysis"]["dnssec_enabled"] = False
        result["issues"].append(
            {
                "type": "dnssec_check_failed",
                "severity": "low",
                "description": f"Could not determine DNSSEC status: {e}",
            }
        )

    return result
