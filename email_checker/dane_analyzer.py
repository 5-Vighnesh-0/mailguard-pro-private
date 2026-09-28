"""
dane_analyzer.py — DANE for SMTP (RFC 7672): TLSA records on MX hosts.

DANE pins each MX host's TLS certificate in DNS at _25._tcp.<mx>, protected
by DNSSEC. It is the DNSSEC-based alternative to MTA-STS, so a domain using
either earns the transport-security credit. TLSA records only count when
they validate: without DNSSEC anyone on the path could forge them.
"""

import logging
from concurrent.futures import ThreadPoolExecutor

from email_checker.dns_collecter import safe_dns_query
from email_checker.resolvers import validating_query

logger = logging.getLogger(__name__)

MAX_HOSTS = 4


def analyze_dane(domain: str, validate=validating_query) -> dict:
    """Score (max 5): every MX host has validated TLSA 5 · some 3 · unvalidated TLSA 1."""
    result = {"exists": False, "raw_record": "", "analysis": {"hosts": []}, "issues": [], "score": 0, "max_score": 5}

    hosts = []
    for record in safe_dns_query(domain, "MX"):
        parts = record.split()
        if len(parts) >= 2 and parts[1] not in (".", ""):
            hosts.append(parts[1].rstrip(".").lower())
    hosts = list(dict.fromkeys(hosts))[:MAX_HOSTS]
    if not hosts:
        return result

    def check(host):
        r = validate(f"_25._tcp.{host}", "TLSA")
        return {"host": host, "tlsa": r["answers"][:4], "validated": r["status"] == "secure" and bool(r["answers"]), "status": r["status"]}

    # MX hosts are independent: check them in parallel
    with ThreadPoolExecutor(max_workers=len(hosts)) as pool:
        checked = list(pool.map(check, hosts))
    result["analysis"]["hosts"] = checked

    with_tlsa = [h for h in checked if h["tlsa"]]
    validated = [h for h in with_tlsa if h["validated"]]
    if not with_tlsa:
        return result

    result["exists"] = True
    result["raw_record"] = f"_25._tcp.{with_tlsa[0]['host']} TLSA {with_tlsa[0]['tlsa'][0]}"
    if validated and len(validated) == len(checked):
        result["score"] = 5
    elif validated:
        result["score"] = 3
        missing = [h["host"] for h in checked if not h["validated"]]
        result["issues"].append({"type": "dane_partial", "severity": "medium", "description": f"DANE covers only some MX hosts; missing or unvalidated on: {', '.join(missing)}."})
    else:
        result["score"] = 1
        result["issues"].append({"type": "dane_unsigned", "severity": "high", "description": "TLSA records exist but don't validate with DNSSEC, so senders ignore them (DANE requires a signed zone)."})
    if any(h["status"] == "bogus" for h in checked):
        result["issues"].append({"type": "dane_bogus", "severity": "critical", "description": "A TLSA record fails DNSSEC validation. DANE-enabled senders will refuse to deliver to that MX host."})
        result["score"] = 0
    return result
