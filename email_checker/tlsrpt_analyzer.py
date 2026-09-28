"""
tlsrpt_analyzer.py — Checks TLS-RPT (TLS Reporting) configuration.
"""

import logging

from email_checker.dns_collecter import safe_dns_query

logger = logging.getLogger(__name__)


def analyze_tlsrpt(domain: str) -> dict:
    """
    Check if domain has TLS-RPT enabled and validate the policy.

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

    lookup_name = f"_smtp._tls.{domain}"

    try:
        records = safe_dns_query(lookup_name, "TXT")

        tlsrpt_records = [r for r in records if "v=TLSRPT" in r]

        if not tlsrpt_records:
            result["analysis"]["tlsrpt_enabled"] = False
            result["issues"].append(
                {
                    "type": "no_tlsrpt",
                    "severity": "low",
                    "description": "TLS-RPT is not enabled. Domain won't receive reports about TLS failures.",
                }
            )
            return result

        result["exists"] = True
        result["raw_record"] = tlsrpt_records[0]
        result["analysis"]["tlsrpt_enabled"] = True

        # Parse the record
        record = tlsrpt_records[0]
        parts = record.split(";")

        for part in parts:
            part = part.strip()
            if "=" in part:
                key, value = part.split("=", 1)
                key = key.strip().lower()
                value = value.strip()

                if key == "v":
                    result["analysis"]["version"] = value
                elif key == "rua":
                    result["analysis"]["reporting_address"] = value
                elif key == "ruf":
                    result["analysis"]["failure_reporting"] = value

        # Validate the reporting address
        rua = result["analysis"].get("reporting_address", "")
        if rua.startswith("mailto:"):
            result["analysis"]["reporting_type"] = "email"
            email = rua.replace("mailto:", "")
            result["analysis"]["reporting_email"] = email
            result["score"] = 5
        elif rua.startswith("https:"):
            result["analysis"]["reporting_type"] = "https"
            result["analysis"]["reporting_url"] = rua
            result["score"] = 5
        else:
            result["analysis"]["reporting_type"] = "invalid"
            result["issues"].append(
                {
                    "type": "invalid_tlsrpt_rua",
                    "severity": "medium",
                    "description": f"Invalid TLS-RPT reporting address: {rua}",
                }
            )
            result["score"] = 3

    except Exception as e:
        logger.debug(f"TLS-RPT check failed for {domain}: {e}")
        result["analysis"]["tlsrpt_enabled"] = False
        result["analysis"]["error"] = f"TLS-RPT lookup failed: {e.__class__.__name__}"  # unknown, not absent

    return result
