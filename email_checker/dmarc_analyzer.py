"""
dmarc_analyzer.py — Comprehensive DMARC analysis with URI validation.
"""

import logging

from email_checker.dns_collecter import safe_dns_query
from email_checker.domains import is_public_suffix, registrable_domain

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
    elif policy == "":
        issues.append(
            {
                "type": "missing_policy",
                "severity": "high",
                "description": "DMARC record has no p= tag, which is required. Receivers may ignore it.",
            }
        )
    elif policy != "reject":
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

    fo = tags.get("fo")
    if fo is not None and not all(v.strip() in ("0", "1", "d", "s") for v in fo.split(":")):
        issues.append(
            {
                "type": "invalid_fo",
                "severity": "medium",
                "description": f"Invalid fo value: {fo} (allowed: 0, 1, d, s, joined with ':')",
            }
        )

    # RFC 9989 (DMARCbis, replacing RFC 7489) removed these tags; receivers following it ignore them
    removed = [t for t in ("pct", "ri", "rf") if t in tags]
    if removed:
        issues.append(
            {
                "type": "obsolete_tags",
                "severity": "low",
                "description": f"RFC 9989 removed the {', '.join(removed)} tag{'s' if len(removed) > 1 else ''}; receivers that follow it ignore "
                + ("them" if len(removed) > 1 else "it") + ". For a trial run use p=none (or t=y) instead of pct.",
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
                "severity": "medium",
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


def _dmarc_records_at(name: str) -> list:
    records = safe_dns_query(f"_dmarc.{name}", "TXT")
    return [r for r in records if r.replace(" ", "").upper().startswith("V=DMARC1")]


def find_dmarc_records(domain: str) -> tuple:
    """
    Records for the domain, falling back to its organizational domain.

    Receivers apply the organizational domain's policy to subdomains without
    their own record (RFC 7489 §6.6.3). The organizational domain comes from
    the Public Suffix List, so mail.example.co.uk falls back to
    example.co.uk. Only after that comes the public suffix itself: registries
    such as .gov and gov.uk publish a policy for every domain under them
    (RFC 9091, PSD DMARC).
    """
    records = _dmarc_records_at(domain)
    if records:
        return records, domain
    org = registrable_domain(domain)
    if org != domain:
        records = _dmarc_records_at(org)
        if records:
            return records, org
    suffix = org.partition(".")[2]  # the public suffix of a registrable domain is all but its first label
    if suffix and org != suffix:
        records = _dmarc_records_at(suffix)
        if records:
            return records, suffix
    return [], domain


def check_external_reporting(policy_domain: str, uris: list) -> tuple:
    """
    RFC 7489 §7.1: a rua address outside the policy domain's organization only
    receives reports if that domain publishes
    <policy_domain>._report._dmarc.<report domain> TXT "v=DMARC1".
    Without it receivers silently drop the reports.
    Returns (issues, [{uri, domain, authorized: True | False | None}]).
    """
    org = registrable_domain(policy_domain)
    found, issues = [], []
    for uri in uris:
        uri = uri.strip()
        if not uri.lower().startswith("mailto:") or "@" not in uri:
            continue
        host = uri.split("@", 1)[1].split("!", 1)[0].strip().rstrip(".").lower()
        if not host or registrable_domain(host) == org:
            continue
        try:
            records = safe_dns_query(f"{policy_domain}._report._dmarc.{host}", "TXT")
            authorized = any(r.strip().lower().startswith("v=dmarc1") for r in records)
        except Exception:
            authorized = None  # lookup failed: unknown, not unauthorized
        found.append({"uri": uri, "domain": host, "authorized": authorized})
        if authorized is False:
            issues.append({
                "type": "unauthorized_external_rua",
                "severity": "medium",
                "description": f"Reports to {host} are dropped: it doesn't publish {policy_domain}._report._dmarc.{host} TXT \"v=DMARC1\" to accept them (RFC 7489 §7.1). Ask the report provider to add it.",
            })
    return issues, found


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

    dmarc_records, policy_domain = find_dmarc_records(domain)
    inherited = policy_domain != domain
    psd = inherited and is_public_suffix(policy_domain)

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

    effective_policy = tags.get("p", "none").lower()
    if inherited:
        # Subdomains get sp= when set, otherwise the parent's p=
        effective_policy = tags.get("sp", tags.get("p", "none")).lower()
        if psd:
            result["issues"].append(
                {
                    "type": "psd_policy_only",
                    "severity": "high" if effective_policy == "none" else "medium",
                    "description": f"No DMARC record of your own: only the .{policy_domain} registry's public-suffix policy covers {domain} "
                    f"(p={effective_policy}), and only at receivers that support RFC 9091. Its reports go to the registry, not to you.",
                }
            )
        else:
            result["issues"].append(
                {
                    "type": "inherited_policy",
                    "severity": "low",
                    "description": f"No DMARC record at {domain}; the policy from {policy_domain} applies (p={effective_policy}).",
                }
            )

    if len(dmarc_records) > 1:
        effective_policy = "none"  # RFC 7489 §6.6.3: receivers then apply no policy

    result["analysis"] = {
        "policy": effective_policy,
        "policy_domain": policy_domain,
        "inherited": inherited,
        "psd": psd,
        "subdomain_policy": tags.get("sp", "").lower() if "sp" in tags else None,
        "percentage": (
            int(tags.get("pct", 100)) if tags.get("pct", "").isdigit() else 100
        ),
        "adkim": tags.get("adkim", "r").lower(),
        "aspf": tags.get("aspf", "r").lower(),
        "has_reporting": "rua" in tags and not psd,  # a registry's rua reports never reach the owner
        "rua": tags.get("rua", "").split(",") if "rua" in tags else [],
        "ruf": tags.get("ruf", "").split(",") if "ruf" in tags else [],
        "tags": tags,
    }

    external_issues, external = ([], []) if psd else check_external_reporting(policy_domain, result["analysis"]["rua"])
    result["analysis"]["external_reporting"] = external
    result["issues"].extend(external_issues)

    # Score (max 30). The policy carries the weight: a p=none record is
    # monitoring only and stops no spoofed mail, so it earns just the
    # "published" points.
    score = 5
    policy = result["analysis"]["policy"]
    enforcing = policy in ("reject", "quarantine")
    if policy == "reject":
        score += 15
    elif policy == "quarantine":
        score += 8

    if enforcing and result["analysis"]["percentage"] == 100:
        score += 5

    if result["analysis"]["has_reporting"]:
        score += 5

    result["score"] = min(score, 30)

    return result
