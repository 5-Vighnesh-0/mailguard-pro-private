"""
dnssec_analyzer.py — Checks DNSSEC status properly.

DNSSEC is checked by looking at the parent zone's DS records,
not the domain itself.
"""

import logging

import dns.resolver

from email_checker.resolvers import validating_query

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

    def _rrset(qtype: str) -> list:
        try:
            answers = dns.resolver.resolve(
                domain, qtype, lifetime=5, raise_on_no_answer=False
            )
            return list(answers) if answers.rrset else []
        except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer, dns.resolver.NoNameservers):
            # NoNameservers = SERVFAIL, which validating resolvers return for
            # bogus zones; the validation step below reports that case
            return []

    try:
        # A DS record for the domain (served by the parent zone) is what links
        # it into the chain of trust. DNSKEY alone means signed but unanchored.
        validation = validating_query(domain, "SOA")
        ds_records = _rrset("DS")
        dnskeys = _rrset("DNSKEY")

        result["analysis"]["dnskey_count"] = len(dnskeys)
        result["analysis"]["ds_records"] = [r.to_text() for r in ds_records]

        result["analysis"]["validation"] = validation["status"]
        result["analysis"]["validator"] = validation["validator"]

        if validation["status"] == "bogus":
            result["exists"] = True
            result["analysis"]["dnssec_enabled"] = True
            result["issues"].append(
                {
                    "type": "dnssec_bogus",
                    "severity": "critical",
                    "description": "DNSSEC validation FAILS for this domain (bogus signatures or DS mismatch). Validating resolvers such as Google and Cloudflare return SERVFAIL, so mail and web can't reach it for many users.",
                }
            )
            result["score"] = 0
        elif ds_records:
            result["exists"] = True
            result["raw_record"] = ds_records[0].to_text()[:100]
            result["analysis"]["dnssec_enabled"] = True
            if validation["status"] == "secure":
                result["score"] = 10
            else:
                result["score"] = 8
                result["issues"].append(
                    {
                        "type": "dnssec_unconfirmed",
                        "severity": "low",
                        "description": "DS records exist, but a validating resolver didn't confirm the chain (couldn't reach one, or the zone isn't signed yet).",
                    }
                )
        elif dnskeys:
            result["analysis"]["dnssec_enabled"] = False
            result["issues"].append(
                {
                    "type": "dnssec_no_ds",
                    "severity": "medium",
                    "description": "The zone is signed (DNSKEY present) but no DS record is published at the registrar, so resolvers can't validate it.",
                }
            )
            result["score"] = 3
        else:
            result["analysis"]["dnssec_enabled"] = False
            result["issues"].append(
                {
                    "type": "no_dnssec",
                    "severity": "medium",
                    "description": "DNSSEC is not enabled for this domain.",
                }
            )
    except Exception as e:
        logger.debug(f"DNSSEC check failed for {domain}: {e}")
        result["analysis"]["dnssec_enabled"] = False
        result["analysis"]["error"] = f"DNSSEC lookup failed: {e.__class__.__name__}"  # unknown, not absent
        result["issues"].append(
            {
                "type": "dnssec_check_failed",
                "severity": "low",
                "description": f"Could not determine DNSSEC status: {e}",
            }
        )

    return result
