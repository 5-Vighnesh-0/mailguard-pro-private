"""
dmarc_analyzer.py — Comprehensive DMARC analysis with URI validation.
"""

import logging
import re

from email_checker.dns_collecter import safe_dns_query

logger = logging.getLogger(__name__)

# Valid URI schemes for DMARC reporting
VALID_SCHEMES = {"mailto", "https"}


def parse_dmarc_record(record: str) -> dict:
    """Parse DMARC record into tags."""
    tags = {}

    for chunk in record.split(";"):
        chunk = chunk.strip()
        if "=" not in chunk:
            continue
        name, value = chunk.split("=", 1)
        tags[name.strip().lower()] = value.strip()

    return tags


def validate_uri(uri: str) -> bool:
    """Validate a DMARC reporting URI."""
    if not uri:
        return False

    # Check scheme
    if ":" in uri:
        scheme = uri.split(":", 1)[0].lower()
        return scheme in VALID_SCHEMES

    return False


def detect_dmarc_issues(tags: dict) -> list:
    """Detect DMARC misconfigurations."""
    issues = []

    # Check version
    if tags.get("v") != "DMARC1":
        issues.append(
            {
                "type": "invalid_dmarc_version",
                "severity": "high",
                "description": f"Invalid DMARC version: {tags.get('v')}",
            }
        )

    # Check policy
    policy = tags.get("p", "").lower()
    if policy == "none":
        issues.append(
            {
                "type": "monitoring_only",
                "severity": "high",
                "description": "DMARC policy is 'none' — email spoofing is still possible.",
            }
        )
    elif policy == "quarantine":
        issues.append(
            {
                "type": "weak_policy",
                "severity": "medium",
                "description": "DMARC policy is 'quarantine' — consider 'reject'.",
            }
        )
    elif policy not in ("reject", ""):
        issues.append(
            {
                "type": "invalid_policy",
                "severity": "high",
                "description": f"Invalid DMARC policy: {policy}",
            }
        )

    # Check subdomain policy
    if "sp" in tags:
        sp = tags["sp"].lower()
        if sp not in ("none", "quarantine", "reject"):
            issues.append(
                {
                    "type": "invalid_subdomain_policy",
                    "severity": "high",
                    "description": f"Invalid sp= value: {sp}",
                }
            )
        elif sp == "none" and policy == "reject":
            issues.append(
                {
                    "type": "weak_subdomain_policy",
                    "severity": "medium",
                    "description": "Main policy is reject but subdomain policy is none.",
                }
            )

    # Check alignment
    adkim = tags.get("adkim", "r").lower()
    aspf = tags.get("aspf", "r").lower()

    if adkim not in ("r", "s"):
        issues.append(
            {
                "type": "invalid_adkim",
                "severity": "medium",
                "description": f"Invalid adkim value: {adkim}",
            }
        )

    if aspf not in ("r", "s"):
        issues.append(
            {
                "type": "invalid_aspf",
                "severity": "medium",
                "description": f"Invalid aspf value: {aspf}",
            }
        )

    # Validate reporting URIs
    if "rua" in tags:
        for uri in tags["rua"].split(","):
            uri = uri.strip()
            if not validate_uri(uri):
                issues.append(
                    {
                        "type": "invalid_rua",
                        "severity": "medium",
                        "description": f"Invalid rua URI: {uri}",
                    }
                )
    else:
        issues.append(
            {
                "type": "no_reporting",
                "severity": "low",
                "description": "No rua= tag — DMARC reports not configured.",
            }
        )

    if "ruf" in tags:
        for uri in tags["ruf"].split(","):
            uri = uri.strip()
            if not validate_uri(uri):
                issues.append(
                    {
                        "type": "invalid_ruf",
                        "severity": "medium",
                        "description": f"Invalid ruf URI: {uri}",
                    }
                )

    # Check percentage
    if "pct" in tags:
        try:
            pct = int(tags["pct"])
            if pct < 0 or pct > 100:
                issues.append(
                    {
                        "type": "invalid_pct",
                        "severity": "high",
                        "description": f"Invalid pct value: {pct} (must be 0-100)",
                    }
                )
            elif pct < 100:
                issues.append(
                    {
                        "type": "partial_enforcement",
                        "severity": "medium",
                        "description": f"DMARC enforcement at {pct}% — not full protection.",
                    }
                )
        except ValueError:
            issues.append(
                {
                    "type": "invalid_pct",
                    "severity": "high",
                    "description": f"Invalid pct value: {tags['pct']}",
                }
            )

    return issues


def analyze_dmarc(domain: str) -> dict:
    """Main DMARC analysis function."""
    result = {
        "exists": False,
        "raw_record": "",
        "analysis": {},
        "issues": [],
        "score": 0,
        "max_score": 30,
    }

    lookup_name = f"_dmarc.{domain}"
    records = safe_dns_query(lookup_name, "TXT")
    dmarc_records = [r for r in records if r.startswith("v=DMARC1")]

    if not dmarc_records:
        result["issues"].append(
            {
                "type": "no_dmarc_record",
                "severity": "critical",
                "description": f"No DMARC record found for {domain}. Email spoofing is possible.",
            }
        )
        return result

    result["exists"] = True
    result["raw_record"] = dmarc_records[0]

    if len(dmarc_records) > 1:
        result["issues"].append(
            {
                "type": "multiple_dmarc_records",
                "severity": "critical",
                "description": f"Found {len(dmarc_records)} DMARC records. RFC 7489 allows only one.",
            }
        )

    tags = parse_dmarc_record(dmarc_records[0])
    issues = detect_dmarc_issues(tags)
    result["issues"].extend(issues)

    result["analysis"] = {
        "policy": tags.get("p", "none").lower(),
        "subdomain_policy": tags.get("sp", "").lower() if "sp" in tags else None,
        "percentage": (
            int(tags.get("pct", 100)) if tags.get("pct", "").isdigit() else 100
        ),
        "adkim": tags.get("adkim", "r").lower(),
        "aspf": tags.get("aspf", "r").lower(),
        "has_reporting": "rua" in tags,
        "rua": tags.get("rua", "").split(",") if "rua" in tags else [],
        "ruf": tags.get("ruf", "").split(",") if "ruf" in tags else [],
        "tags": tags,
    }

    # Score
    score = 0
    if result["exists"]:
        score += 10

    policy = result["analysis"]["policy"]
    if policy == "reject":
        score += 10
    elif policy == "quarantine":
        score += 5

    if result["analysis"]["percentage"] == 100:
        score += 5

    if result["analysis"]["has_reporting"]:
        score += 5

    result["score"] = min(score, 30)

    return result
