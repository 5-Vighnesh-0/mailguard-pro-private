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

            tags = {}
            for chunk in bimi_records[0].split(";"):
                if "=" in chunk:
                    k, v = chunk.split("=", 1)
                    tags[k.strip().lower()] = v.strip()
            logo, authority = tags.get("l", ""), tags.get("a", "")
            result["analysis"]["logo_url"] = logo or None
            result["analysis"]["vmc_url"] = authority or None

            # Record 1 · valid logo URL 1 · VMC 1 · DMARC enforcement 2 (added
            # later by apply_dmarc_requirement, which knows the DMARC result)
            score = 1
            if logo.lower().startswith("https://") and logo.lower().split("?")[0].endswith(".svg"):
                score += 1
            elif logo:
                result["issues"].append({"type": "bimi_bad_logo", "severity": "medium", "description": "BIMI l= must be an https:// URL to an SVG (Tiny PS) file."})
            else:
                result["issues"].append({"type": "bimi_no_logo", "severity": "medium", "description": "BIMI record has no l= logo URL, so there is nothing to display."})
            if authority.lower().startswith("https://"):
                score += 1
            else:
                result["issues"].append({"type": "bimi_no_vmc", "severity": "low", "description": "No VMC/CMC certificate (a=). Gmail and Apple Mail won't show the logo without one."})
            result["score"] = score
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
        result["analysis"]["error"] = f"BIMI lookup failed: {e.__class__.__name__}"  # unknown, not absent

    return result


def apply_dmarc_requirement(bimi: dict, dmarc: dict) -> dict:
    """
    BIMI is only honoured when DMARC is enforced at 100% (p=quarantine or
    reject, pct=100). Adds the last 2 points, or flags the record as inert.
    """
    if not bimi.get("exists"):
        return bimi
    a = dmarc.get("analysis", {}) if dmarc else {}
    enforced = dmarc.get("exists") and a.get("policy") in ("quarantine", "reject") and a.get("percentage", 100) == 100
    bimi["analysis"]["dmarc_enforced"] = bool(enforced)
    if enforced:
        bimi["score"] = min(bimi["score"] + 2, 5)
    else:
        bimi["issues"].append(
            {
                "type": "bimi_dmarc_not_enforced",
                "severity": "high",
                "description": "BIMI is published but DMARC isn't enforced (needs p=quarantine or p=reject at pct=100), so no mailbox will show the logo.",
            }
        )
        bimi["score"] = min(bimi["score"], 1)
    return bimi
