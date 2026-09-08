"""
bimi_analyzer.py — Checks BIMI (Brand Indicators for Message Identification).
"""

import logging

from email_checker.dns_collecter import safe_dns_query

logger = logging.getLogger(__name__)


def analyze_bimi(domain: str) -> dict:
    """
    Check if domain has BIMI enabled.

    BIMI allows brands to display their logo in email clients.
    Requires strong DMARC (p=quarantine or reject).

    Returns:
        Standard result dict
    """
    result = {
        "exists": False,
        "raw_record": "",
        "analysis": {},
        "issues": [],
        "score": 0,
        "max_score": 5,
    }

    lookup_name = f"default._bimi.{domain}"

    try:
        records = safe_dns_query(lookup_name, "TXT")

        bimi_records = [r for r in records if r.startswith("v=BIMI1")]

        if bimi_records:
            result["exists"] = True
            result["raw_record"] = bimi_records[0]
            result["analysis"]["bimi_enabled"] = True
            result["score"] = 5

            # Parse for logo URL
            record = bimi_records[0]
            if "l=" in record:
                parts = record.split("l=", 1)
                if len(parts) > 1:
                    logo_part = parts[1].split(";")[0].strip()
                    result["analysis"]["logo_url"] = logo_part
        else:
            result["analysis"]["bimi_enabled"] = False
            result["issues"].append(
                {
                    "type": "no_bimi",
                    "severity": "low",
                    "description": "BIMI is not enabled. Brand logo won't display in email clients.",
                }
            )
            result["score"] = 0

    except Exception as e:
        logger.debug(f"BIMI check failed for {domain}: {e}")
        result["analysis"]["bimi_enabled"] = False

    return result
