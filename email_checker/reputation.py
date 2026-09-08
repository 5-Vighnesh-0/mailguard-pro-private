"""
reputation.py — Checks domain reputation using public DNS blacklists.
"""

import logging

import dns.resolver
from email_checker.dns_collector import safe_dns_query

logger = logging.getLogger(__name__)

# Major public DNS blacklists
BLACKLISTS = {
    "spamhaus": "zen.spamhaus.org",
    "spamcop": "bl.spamcop.net",
    "barracuda": "b.barracudacentral.org",
    "sorbs": "dnsbl.sorbs.net",
    "spamrats": "all.spamrats.com",
}


def check_blacklist(ip: str, blacklist_domain: str) -> bool:
    """
    Check if an IP is on a specific blacklist.
    """
    try:
        # Reverse IP
        parts = ip.split(".")
        reversed_ip = ".".join(reversed(parts))
        query = f"{reversed_ip}.{blacklist_domain}"

        answers = dns.resolver.resolve(query, "A", lifetime=3)
        return len(answers) > 0
    except Exception:
        return False


def get_domain_reputation(domain: str) -> dict:
    """
    Get domain reputation by checking MX servers against blacklists.

    Returns:
        Reputation report
    """

    # Get MX servers
    try:
        mx_records = safe_dns_query(domain, "MX")
    except Exception:
        return {
            "domain": domain,
            "checked": False,
            "reason": "No MX records found",
        }

    if not mx_records:
        return {
            "domain": domain,
            "checked": False,
            "reason": "No MX records found",
        }

    # Extract server hostnames
    servers = []
    for record in mx_records:
        parts = record.split()
        if len(parts) >= 2:
            servers.append(parts[1].rstrip("."))

    # Resolve servers to IPs and check blacklists
    findings = []
    total_checks = 0

    for server in servers[:3]:
        try:
            a_records = safe_dns_query(server, "A")

            for a_record in a_records:
                ip = a_record.strip('"')
                total_checks += 1

                for bl_name, bl_domain in BLACKLISTS.items():
                    if check_blacklist(ip, bl_domain):
                        findings.append(
                            {
                                "server": server,
                                "ip": ip,
                                "blacklist": bl_name,
                                "status": "listed",
                            }
                        )
                        break
                else:
                    findings.append(
                        {
                            "server": server,
                            "ip": ip,
                            "blacklist": "all",
                            "status": "clean",
                        }
                    )

        except Exception as e:
            logger.debug(f"Could not check {server}: {e}")

    clean_count = sum(1 for f in findings if f["status"] == "clean")
    listed_count = sum(1 for f in findings if f["status"] == "listed")

    return {
        "domain": domain,
        "checked": True,
        "servers_checked": servers[:3],
        "total_checks": total_checks,
        "clean": clean_count,
        "listed": listed_count,
        "findings": findings,
        "reputation_score": round((clean_count / max(total_checks, 1)) * 100, 1),
    }
