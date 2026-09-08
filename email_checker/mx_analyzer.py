"""
mx_analyzer.py — Checks MX records for mail server configuration.
"""

import logging

import dns.resolver
from email_checker.dns_collecter import safe_dns_query

logger = logging.getLogger(__name__)


def analyze_mx(domain: str) -> dict:
    """
    Check MX records for a domain.

    Returns:
        Standard result dict with MX analysis
    """
    result = {
        "exists": False,
        "raw_record": "",
        "analysis": {},
        "issues": [],
        "score": 0,
        "max_score": 10,
    }

    try:
        # Use dns.resolver directly to get full MX objects
        answers = dns.resolver.resolve(domain, "MX", lifetime=5)

        mx_servers = []
        for rdata in answers:
            mx_servers.append(
                {
                    "priority": rdata.preference,
                    "server": str(rdata.exchange).rstrip("."),
                }
            )

        # Sort by priority
        mx_servers.sort(key=lambda x: x["priority"])

    except dns.resolver.NXDOMAIN:
        result["issues"].append(
            {
                "type": "no_mx_record",
                "severity": "critical",
                "description": f"Domain {domain} does not exist or has no MX records.",
            }
        )
        return result
    except dns.resolver.NoAnswer:
        result["issues"].append(
            {
                "type": "no_mx_record",
                "severity": "critical",
                "description": f"No MX records found for {domain}. Cannot receive email.",
            }
        )
        return result
    except Exception as e:
        logger.debug(f"MX query failed for {domain}: {e}")
        result["issues"].append(
            {
                "type": "mx_query_error",
                "severity": "medium",
                "description": f"Could not query MX records: {e}",
            }
        )
        return result

    if not mx_servers:
        result["issues"].append(
            {
                "type": "no_mx_record",
                "severity": "critical",
                "description": f"No MX records found for {domain}.",
            }
        )
        return result

    result["exists"] = True
    result["raw_record"] = f"{mx_servers[0]['priority']} {mx_servers[0]['server']}"

    # Resolve each MX server to IP
    resolved_servers = []
    for server in mx_servers:
        try:
            a_records = dns.resolver.resolve(server["server"], "A", lifetime=3)
            ips = [str(r) for r in a_records]
            resolved_servers.append(
                {
                    **server,
                    "ips": ips,
                    "reachable": len(ips) > 0,
                }
            )
        except Exception:
            resolved_servers.append(
                {
                    **server,
                    "ips": [],
                    "reachable": False,
                }
            )

    result["analysis"] = {
        "mx_servers": resolved_servers,
        "server_count": len(mx_servers),
        "lowest_priority": mx_servers[0]["priority"],
        "redundant": len(mx_servers) >= 2,
        "all_reachable": all(s["reachable"] for s in resolved_servers),
    }

    # Score
    score = 0

    # 5 points for having MX
    score += 5

    # 3 points for redundancy (2+ servers)
    if len(mx_servers) >= 2:
        score += 3
    else:
        result["issues"].append(
            {
                "type": "single_mx",
                "severity": "medium",
                "description": "Only one MX server. Add a backup for redundancy.",
            }
        )

    # 2 points if all servers are reachable
    if all(s["reachable"] for s in resolved_servers):
        score += 2
    else:
        result["issues"].append(
            {
                "type": "unreachable_mx",
                "severity": "high",
                "description": "Some MX servers cannot be resolved to IP addresses.",
            }
        )

    result["score"] = min(score, 10)

    return result
