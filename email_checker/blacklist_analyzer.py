"""
blacklist_analyzer.py — Checks if domain's mail servers are on spam blacklists.

Uses DNS-based blacklists (DNSBL) to check server reputation.
"""

import logging

import dns.resolver
from email_checker.dns_collecter import safe_dns_query
from email_checker.resolvers import dnsbl_resolver

logger = logging.getLogger(__name__)

# Public DNS blocklists (SORBS shut down in 2024, so it's no longer queried)
BLACKLISTS = [
    "zen.spamhaus.org",
    "bl.spamcop.net",
    "b.barracudacentral.org",
    "psbl.surriel.com",
]


def check_blacklist(ip: str, blacklist: str) -> str:
    """
    Query one DNSBL. Returns "listed", "clean" or "error".

    Only 127.0.0.2-127.0.0.255 answers mean listed. 127.255.255.x answers are
    refusals (e.g. Spamhaus blocks queries relayed through public resolvers
    such as 8.8.8.8), so they must not be read as a listing.
    """
    try:
        reversed_ip = ".".join(reversed(ip.split(".")))
        answers = dnsbl_resolver().resolve(f"{reversed_ip}.{blacklist}", "A", lifetime=3)
        codes = [a.to_text() for a in answers]
        if any(c.startswith("127.255.255.") for c in codes):
            return "error"
        # Spamhaus PBL (127.0.0.10/11) marks address space that shouldn't send
        # directly to MX, e.g. inbound-only or ISP ranges. It is policy, not a
        # spam listing, and says nothing about an inbound MX server.
        if blacklist == "zen.spamhaus.org":
            codes = [c for c in codes if c not in ("127.0.0.10", "127.0.0.11")]
        if any(c.startswith("127.0.0.") and c != "127.0.0.1" for c in codes):
            return "listed"
        return "clean"
    except dns.resolver.NXDOMAIN:
        return "clean"
    except Exception:
        return "error"


def analyze_blacklists(domain: str) -> dict:
    """
    Check if domain's MX servers are on spam blacklists.

    Returns:
        Result dict with blacklist analysis
    """
    result = {
        "exists": True,
        "raw_record": "",
        "analysis": {},
        "issues": [],
        "score": 0,
        "max_score": 10,
    }

    # Get MX servers
    mx_records = safe_dns_query(domain, "MX")

    if not mx_records:
        result["analysis"]["checked"] = False
        result["issues"].append(
            {
                "type": "no_mx_to_check",
                "severity": "low",
                "description": "No MX records to check against blacklists.",
            }
        )
        return result

    # Extract server hostnames
    servers = []
    for record in mx_records:
        parts = record.split()
        if len(parts) >= 2:
            servers.append(parts[1].rstrip("."))

    # Resolve each server to IP
    blacklisted_servers = []
    unavailable = set()
    checked_count = 0

    for server in servers[:3]:  # Check first 3 servers
        try:
            # Get A record for the server
            a_records = safe_dns_query(server, "A")

            for a_record in a_records:
                ip = a_record.strip('"')

                # Check against each blacklist
                for blacklist in BLACKLISTS:
                    status = check_blacklist(ip, blacklist)
                    if status == "error":
                        unavailable.add(blacklist)
                    elif status == "listed":
                        blacklisted_servers.append(
                            {
                                "server": server,
                                "ip": ip,
                                "blacklist": blacklist,
                            }
                        )
                        break

                checked_count += 1

        except Exception as e:
            logger.debug(f"Could not resolve {server}: {e}")

    result["analysis"] = {
        "servers_checked": servers[:3],
        "ips_checked": checked_count,
        "blacklisted": blacklisted_servers,
        "clean": len(blacklisted_servers) == 0,
        "lists_checked": [b for b in BLACKLISTS if b not in unavailable],
        "lists_unavailable": sorted(unavailable),
    }

    if unavailable and checked_count:
        result["issues"].append(
            {
                "type": "blocklist_unavailable",
                "severity": "low",
                "description": f"Couldn't query {', '.join(sorted(unavailable))} (refused or timed out), so those results are unknown.",
            }
        )

    if blacklisted_servers:
        for entry in blacklisted_servers:
            result["issues"].append(
                {
                    "type": "blacklisted",
                    "severity": "critical",
                    "description": f"{entry['server']} ({entry['ip']}) is on {entry['blacklist']}. Email will likely be marked as spam.",
                }
            )
        result["score"] = 0
    else:
        result["score"] = 10

    return result
