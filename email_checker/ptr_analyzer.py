"""
ptr_analyzer.py — Reverse DNS (PTR) and forward-confirmed reverse DNS for mail servers.

Receivers commonly reject or junk mail from IPs whose PTR is missing or
doesn't resolve back to the same IP (FCrDNS). Only MX hosts are visible in
DNS, so this checks them; it matters most when they also send mail.
"""

import ipaddress
import logging

from email_checker.dns_collecter import safe_dns_query
from email_checker.errors import DNSLookupError

logger = logging.getLogger(__name__)

MAX_HOSTS = 3
MAX_IPS_PER_HOST = 2


def _check_ip(ip: str) -> dict:
    reverse = ipaddress.ip_address(ip).reverse_pointer
    names = [n.rstrip(".").lower() for n in safe_dns_query(reverse, "PTR")]
    if not names:
        return {"ip": ip, "ptr": None, "status": "missing"}
    for name in names:
        if ip in safe_dns_query(name, "A"):
            return {"ip": ip, "ptr": name, "status": "match"}
    return {"ip": ip, "ptr": names[0], "status": "mismatch"}


def analyze_ptr(domain: str) -> dict:
    """Check PTR and FCrDNS for each MX host's IPv4 addresses."""
    result = {
        "exists": False,
        "raw_record": "",
        "analysis": {"hosts": []},
        "issues": [],
        "score": 0,
        "max_score": 0,
    }

    try:
        mx = sorted(
            (int(p), h.rstrip(".").lower())
            for p, h in (r.split() for r in safe_dns_query(domain, "MX") if len(r.split()) == 2)
        )
        hosts = [h for _, h in mx if h][:MAX_HOSTS]  # null MX ("0 .") has no host
        checked = []
        for host in hosts:
            for ip in safe_dns_query(host, "A")[:MAX_IPS_PER_HOST]:
                checked.append({"host": host, **_check_ip(ip)})
    except DNSLookupError as e:
        logger.debug(f"PTR check failed for {domain}: {e}")
        result["analysis"]["error"] = f"PTR lookup failed: {e.__class__.__name__}"  # unknown, not absent
        return result

    result["analysis"]["hosts"] = checked
    if not checked:
        return result

    result["exists"] = True
    result["score"] = sum(c["status"] == "match" for c in checked)
    result["max_score"] = len(checked)
    result["raw_record"] = next((c["ptr"] for c in checked if c["ptr"]), "")

    for c in checked:
        if c["status"] == "missing":
            result["issues"].append({
                "type": "no_ptr",
                "severity": "medium",
                "description": f"{c['host']} ({c['ip']}) has no reverse DNS (PTR). If it also sends mail, many receivers will reject or junk it. Ask the IP's owner to set a PTR.",
            })
        elif c["status"] == "mismatch":
            result["issues"].append({
                "type": "ptr_mismatch",
                "severity": "low",
                "description": f"{c['host']} ({c['ip']}) reverse-resolves to {c['ptr']}, which doesn't resolve back to {c['ip']} (no forward-confirmed reverse DNS).",
            })
    return result
