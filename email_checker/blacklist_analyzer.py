"""
blacklist_analyzer.py — Checks if domain's mail servers are on spam blacklists.

Uses DNS-based blacklists (DNSBL) to check server reputation.
"""

import logging

import dns.resolver
from email_checker.dns_collecter import safe_dns_query

logger = logging.getLogger(__name__)

# Common public DNS blacklists
BLACKLISTS = [
    "zen.spamhaus.org",
    "bl.spamcop.net",
    "dnsbl.sorbs.net",
    "b.barracudacentral.org",
]


def check_blacklist(ip: str, blacklist: str) -> bool:
    """
    Check if an IP is on a specific blacklist.

    Returns True if listed (bad), False if not listed (good).
    """
    try:
        # Reverse IP for DNSBL query
        parts = ip.split(".")
        reversed_ip = ".".join(reversed(parts))
        query = f"{reversed_ip}.{blacklist}"

        answers = dns.resolver.resolve(query, "A", lifetime=3)

        # If we get an answer, the IP is listed
        return len(answers) > 0

    except dns.resolver.NXDOMAIN:
        # Not listed (good)
        return False
    except Exception:
        # Couldn't check (treat as not listed)
        return False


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
    checked_count = 0

    for server in servers[:3]:  # Check first 3 servers
        try:
            # Get A record for the server
            a_records = safe_dns_query(server, "A")

            for a_record in a_records:
                ip = a_record.strip('"')

                # Check against each blacklist
                for blacklist in BLACKLISTS:
                    if check_blacklist(ip, blacklist):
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
    }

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
