"""
dkim_analyzer.py — Comprehensive DKIM analysis with smart selector discovery.
"""

import base64
import binascii
import datetime
import logging

from email_checker.dns_collecter import safe_dns_query

logger = logging.getLogger(__name__)

# Common selectors used by major providers
COMMON_SELECTORS = [
    "default",
    "google",
    "selector1",
    "selector2",
    "k1",
    "s1",
    "smtp",
    "mail",
    "dkim",
    "dkim1",
    "dkim2",
    "key1",
    "key2",
    "s1024",
    "s2048",
    "zoho",
    "protonmail",
    "mimecast",
    "proofpoint",
    "everlytickey1",
    "everlytickey2",
]


def generate_date_selectors() -> list:
    """
    Generate date-based selectors used by Gmail and others.

    Gmail uses selectors like YYYYMMDD (e.g., 20230601).
    """
    selectors = []
    current_date = datetime.datetime.now()

    # Check current year and previous year
    for year_offset in range(3):  # Current year + 2 previous
        year = current_date.year - year_offset

        # Monthly selectors (first of each month)
        for month in range(1, 13):
            selectors.append(f"{year}{month:02d}01")

        # Quarterly selectors
        for quarter in range(4):
            selectors.append(f"{year}{(quarter * 3 + 1):02d}01")

    return selectors


def generate_provider_selectors() -> list:
    """
    Generate provider-specific selectors.
    """
    selectors = []

    # Common patterns
    for prefix in ["s", "k", "key", "dkim", "selector", "google", "default"]:
        for i in range(1, 10):
            selectors.append(f"{prefix}{i}")
            selectors.append(f"{prefix}0{i}")

    # Date patterns (common with Gmail)
    for year in [2022, 2023, 2024, 2025, 2026]:
        for month in range(1, 13):
            selectors.append(f"{year}{month:02d}01")

    return selectors


def parse_dkim_record(record: str) -> dict:
    """Parse DKIM record into tags."""
    tags = {}

    for chunk in record.split(";"):
        chunk = chunk.strip()
        if "=" not in chunk:
            continue
        name, value = chunk.split("=", 1)
        tags[name.strip().lower()] = value.strip()

    return tags


def extract_key_length(public_key: str) -> int:
    """Extract RSA key length from DKIM public key."""
    if not public_key:
        return 0

    try:
        public_key = "".join(public_key.split())
        decoded = base64.b64decode(public_key)

        if len(decoded) >= 270:
            return 2048
        elif len(decoded) >= 150:
            return 1024
        elif len(decoded) >= 100:
            return 512
        else:
            return len(decoded) * 8

    except (binascii.Error, ValueError) as e:
        logger.debug(f"Invalid base64 key: {e}")
        return 0


def detect_dkim_issues(tags: dict, key_length: int, selector: str) -> list:
    """Detect DKIM misconfigurations."""
    issues = []

    if tags.get("v") != "DKIM1":
        issues.append(
            {
                "type": "invalid_dkim_version",
                "severity": "high",
                "description": f"Invalid DKIM version for {selector}: {tags.get('v')}",
            }
        )

    if key_length == 0:
        issues.append(
            {
                "type": "invalid_key",
                "severity": "high",
                "description": f"Cannot determine key length for {selector}.",
            }
        )
    elif key_length < 1024:
        issues.append(
            {
                "type": "weak_key_critical",
                "severity": "critical",
                "description": f"DKIM key for {selector} is {key_length} bits — critically weak.",
            }
        )
    elif key_length < 2048:
        issues.append(
            {
                "type": "weak_key",
                "severity": "medium",
                "description": f"DKIM key for {selector} is {key_length} bits — recommend 2048+.",
            }
        )

    if "y" in tags.get("t", ""):
        issues.append(
            {
                "type": "testing_mode",
                "severity": "medium",
                "description": f"DKIM selector {selector} is in testing mode (t=y).",
            }
        )

    hash_algs = tags.get("h", "sha256")
    if "sha1" in hash_algs and "sha256" not in hash_algs:
        issues.append(
            {
                "type": "weak_hash",
                "severity": "high",
                "description": f"DKIM selector {selector} only supports SHA-1.",
            }
        )

    return issues


def analyze_dkim(domain: str, selectors: list = None, max_queries: int = 100) -> dict:
    """
    Main DKIM analysis function.

    Args:
        domain: Domain to analyze
        selectors: Custom selector list (or None for smart discovery)
        max_queries: Maximum DNS queries to make (rate limiting)
    """
    result = {
        "exists": False,
        "raw_record": "",
        "analysis": {},
        "issues": [],
        "score": 0,
        "max_score": 30,
    }

    # Build selector list
    if selectors is None:
        selectors = []
        selectors.extend(COMMON_SELECTORS)
        selectors.extend(generate_provider_selectors())
        # Remove duplicates while preserving order
        selectors = list(dict.fromkeys(selectors))

    # Limit queries
    selectors = selectors[:max_queries]

    found_records = []
    best_key_length = 0
    queries_made = 0

    for selector in selectors:
        try:
            queries_made += 1
            records = safe_dns_query(f"{selector}._domainkey.{domain}", "TXT")
            dkim_records = [r for r in records if "v=DKIM1" in r or "p=" in r]

            for record in dkim_records:
                tags = parse_dkim_record(record)
                key_length = extract_key_length(tags.get("p", ""))

                found_records.append(
                    {
                        "selector": selector,
                        "record": record,
                        "key_length": key_length,
                        "testing_mode": "y" in tags.get("t", ""),
                        "tags": tags,
                    }
                )

                best_key_length = max(best_key_length, key_length)

                # If we found a strong key, we can stop searching
                if key_length >= 2048:
                    logger.info(f"Found strong DKIM key for selector {selector}")
                    break

        except Exception as e:
            logger.debug(f"Error checking selector {selector}: {e}")

        # Stop if we found a good record
        if found_records and best_key_length >= 2048:
            break

    if not found_records:
        result["issues"].append(
            {
                "type": "no_dkim_record",
                "severity": "high",
                "description": f"No DKIM record found for any of {queries_made} selectors checked.",
            }
        )
        result["analysis"]["selectors_checked"] = queries_made
        return result

    result["exists"] = True
    result["raw_record"] = found_records[0]["record"]

    # Use the strongest record for issues
    best_record = max(found_records, key=lambda r: r["key_length"])
    issues = detect_dkim_issues(
        best_record["tags"], best_record["key_length"], best_record["selector"]
    )
    result["issues"].extend(issues)

    result["analysis"] = {
        "selectors_found": [r["selector"] for r in found_records],
        "selectors_checked": queries_made,
        "total_records": len(found_records),
        "best_key_length": best_key_length,
        "any_testing_mode": any(r["testing_mode"] for r in found_records),
        "strongest_selector": best_record["selector"],
        "key_type": best_record["tags"].get("k", "rsa"),
        "hash_algorithms": best_record["tags"].get("h", "sha256"),
    }

    # Score
    score = 0
    if result["exists"]:
        score += 10
    if best_key_length >= 2048:
        score += 10
    elif best_key_length >= 1024:
        score += 5
    if not any(r["testing_mode"] for r in found_records):
        score += 5
    if "sha256" in best_record["tags"].get("h", "sha256"):
        score += 5

    result["score"] = min(score, 30)

    return result
