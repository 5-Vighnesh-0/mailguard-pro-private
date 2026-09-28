"""
mx_analyzer.py — Checks MX records for mail server configuration.
"""

import logging

import dns.resolver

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

        # Null MX (RFC 7505): "0 ." declares the domain accepts no mail.
        # That's the correct setup for a non-mail domain, not a fault.
        if len(mx_servers) == 1 and mx_servers[0]["server"] in ("", "."):
            result["exists"] = True
            result["raw_record"] = "0 ."
            result["analysis"] = {"null_mx": True, "mx_servers": [], "server_count": 0, "redundant": True, "all_reachable": True}
            result["issues"].append(
                {
                    "type": "null_mx",
                    "severity": "low",
                    "description": "Null MX (RFC 7505): this domain declares it receives no email. Pair it with 'v=spf1 -all' and DMARC p=reject.",
                }
            )
            result["score"] = 10
            return result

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
        result["analysis"]["error"] = f"MX lookup failed: {e.__class__.__name__}"  # unknown, not absent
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
        "redundant": len(mx_servers) >= 2 or len({ip for srv in resolved_servers for ip in srv["ips"]}) >= 2,
        "all_reachable": all(s["reachable"] for s in resolved_servers),
        "null_mx": False,
    }

    # Score
    score = 0

    # 5 points for having MX
    score += 5

    # 3 points for redundancy: 2+ MX hosts, or one host name that resolves to
    # 2+ addresses (hosted providers load-balance behind a single name)
    ip_count = len({ip for srv in resolved_servers for ip in srv.get("ips", [])})
    if len(mx_servers) >= 2 or ip_count >= 2:
        score += 3
    else:
        result["issues"].append(
            {
                "type": "single_mx",
                "severity": "medium",
                "description": "Only one MX host with a single address. Add a backup MX for redundancy.",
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
