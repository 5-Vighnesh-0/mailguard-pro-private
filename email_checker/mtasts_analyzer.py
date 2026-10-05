"""
mtasts_analyzer.py — MTA-STS (RFC 8461) discovery and policy validation.

Checks the _mta-sts TXT record, fetches the HTTPS policy file and verifies
that every MX host is covered by the policy's mx: patterns.

The policy URL is derived from user input, so the fetch is SSRF-hardened:
the host is resolved once, private/reserved addresses are refused, and the
connection is pinned to that vetted IP (TLS still verifies the hostname), so
a second DNS answer can't redirect it. Redirects are never followed
(RFC 8461 §3.3) and the body is capped.
"""

import ipaddress
import logging
import socket
import time

import certifi
import urllib3
from email_checker.dns_collecter import safe_dns_query

logger = logging.getLogger(__name__)

MAX_POLICY_BYTES = 64 * 1024
FETCH_TIMEOUT = 5.0


def read_capped(resp, limit: int, seconds: float) -> bytes:
    """Read up to limit+1 bytes within `seconds` in total. urllib3's read timeout
    is per socket read, so a host dribbling a byte at a time would otherwise
    hold the thread for hours."""
    deadline = time.monotonic() + seconds
    buf = bytearray()
    while chunk := resp.read1(8192, decode_content=True):  # read1 returns what's there, no blocking to fill 8192
        buf += chunk
        if len(buf) > limit:
            break
        if time.monotonic() > deadline:
            raise TimeoutError(f"body not received within {seconds:g}s")
    return bytes(buf)
POLICY_PATH = "/.well-known/mta-sts.txt"


# ---------------------------------------------------------------- parsing


def parse_sts_txt(record: str) -> dict:
    """Parse 'v=STSv1; id=20240101T000000;' into tags."""
    tags = {}
    for chunk in record.split(";"):
        if "=" in chunk:
            k, v = chunk.split("=", 1)
            tags[k.strip().lower()] = v.strip()
    return tags


def parse_policy(text: str) -> dict:
    """Parse the key: value policy file. mx may repeat."""
    policy: dict = {"mx": []}
    for line in text.replace("\r\n", "\n").split("\n"):
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        key, value = key.strip().lower(), value.strip()
        if key == "mx":
            policy["mx"].append(value.lower().rstrip("."))
        elif key == "max_age":
            policy["max_age"] = int(value) if value.isdigit() else None
        else:
            policy[key] = value
    return policy


def mx_matches(pattern: str, host: str) -> bool:
    """RFC 8461 §4.1: exact match, or '*.' matching exactly one leftmost label."""
    pattern, host = pattern.lower().rstrip("."), host.lower().rstrip(".")
    if pattern.startswith("*."):
        suffix = pattern[1:]  # ".example.com"
        return host.endswith(suffix) and "." not in host[: -len(suffix)]
    return pattern == host


# ---------------------------------------------------------------- fetching


def _is_public(ip: str) -> bool:
    addr = ipaddress.ip_address(ip)
    return not (
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
    )


def resolve_public_ip(host: str):
    """Return one public IP for host, or None if it doesn't resolve / isn't public."""
    try:
        infos = socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        return None
    ips = [str(info[4][0]) for info in infos]
    # Refuse outright if *any* answer is internal: a mixed answer is a rebinding smell
    if not ips or not all(_is_public(ip) for ip in ips):
        return None
    return ips[0]


def fetch_policy(domain: str):
    """
    Fetch the policy file. Returns (text, error_type, error_message).
    """
    host = f"mta-sts.{domain}"
    ip = resolve_public_ip(host)
    if ip is None:
        return None, "policy_host_unresolvable", f"{host} doesn't resolve to a public address."

    pool = urllib3.HTTPSConnectionPool(
        host=ip,
        port=443,
        server_hostname=host,  # SNI
        assert_hostname=host,  # certificate must be valid for the policy host
        cert_reqs="CERT_REQUIRED",
        ca_certs=certifi.where(),
        timeout=urllib3.Timeout(connect=FETCH_TIMEOUT, read=FETCH_TIMEOUT),
        retries=False,
    )
    try:
        resp = pool.urlopen(
            "GET",
            POLICY_PATH,
            headers={"Host": host, "User-Agent": "MailGuard-MTA-STS-Checker/1.0"},
            redirect=False,
            preload_content=False,
        )
    except urllib3.exceptions.SSLError as e:
        return None, "policy_tls_invalid", f"TLS certificate for {host} is not valid: {e.__class__.__name__}"
    except Exception as e:
        return None, "policy_fetch_failed", f"Couldn't fetch https://{host}{POLICY_PATH}: {e.__class__.__name__}"

    try:
        if resp.status != 200:
            return None, "policy_fetch_failed", f"https://{host}{POLICY_PATH} returned HTTP {resp.status}."
        ctype = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        try:
            body = read_capped(resp, MAX_POLICY_BYTES, FETCH_TIMEOUT * 2)
        except Exception as e:
            return None, "policy_fetch_failed", f"Couldn't fetch https://{host}{POLICY_PATH}: {e}"
        if len(body) > MAX_POLICY_BYTES:
            return None, "policy_too_large", "Policy file is larger than 64 KB."
        if ctype != "text/plain":
            # RFC 8461 §3.2: the policy MUST be served as text/plain
            return body.decode("utf-8", "replace"), "policy_bad_content_type", f"Policy is served as '{ctype or 'unknown'}', not text/plain; senders may reject it."
        return body.decode("utf-8", "replace"), None, None
    finally:
        resp.release_conn()
        pool.close()


# ---------------------------------------------------------------- analysis


def _mx_hosts(domain: str) -> list:
    hosts = []
    for record in safe_dns_query(domain, "MX"):
        parts = record.split()
        if len(parts) >= 2 and parts[1] != ".":
            hosts.append(parts[1].rstrip(".").lower())
    return hosts


def analyze_mtasts(domain: str, fetch=fetch_policy) -> dict:
    """
    Score (max 5): TXT record 1 · valid policy 1 · mode enforce 2 (testing 1)
    · every MX covered by the policy 1.
    """
    result = {
        "exists": False,
        "raw_record": "",
        "analysis": {"mtasts_enabled": False},
        "issues": [],
        "score": 0,
        "max_score": 5,
    }

    txt = [r for r in safe_dns_query(f"_mta-sts.{domain}", "TXT") if r.replace(" ", "").lower().startswith("v=stsv1")]
    if not txt:
        result["issues"].append(
            {
                "type": "no_mtasts",
                "severity": "low",
                "description": "MTA-STS is not configured, so senders can be downgraded to unencrypted SMTP.",
            }
        )
        return result

    result["exists"] = True
    result["raw_record"] = txt[0]
    tags = parse_sts_txt(txt[0])
    result["analysis"]["policy_id"] = tags.get("id")
    score = 0

    if len(txt) > 1:
        result["issues"].append({"type": "multiple_mtasts_records", "severity": "medium", "description": "More than one _mta-sts TXT record; senders will treat MTA-STS as absent."})
    elif not tags.get("id"):
        result["issues"].append({"type": "mtasts_missing_id", "severity": "medium", "description": "The _mta-sts record has no id=, so senders can't detect policy changes."})
    else:
        score += 1

    text, err_type, err_msg = fetch(domain)
    if text is None:
        result["issues"].append({"type": err_type, "severity": "high", "description": err_msg})
        result["score"] = score
        return result
    if err_type:
        result["issues"].append({"type": err_type, "severity": "high", "description": err_msg})

    policy = parse_policy(text)
    mode = policy.get("mode", "").lower()
    result["analysis"].update(
        {
            "mtasts_enabled": mode in ("enforce", "testing"),
            "mode": mode or None,
            "mx_patterns": policy["mx"],
            "max_age": policy.get("max_age"),
            "policy_version": policy.get("version"),
            "policy": text[:2000],
        }
    )

    valid = policy.get("version") == "STSv1" and mode in ("enforce", "testing", "none") and policy.get("max_age") is not None and (policy["mx"] or mode == "none")
    if not valid:
        result["issues"].append({"type": "invalid_mtasts_policy", "severity": "high", "description": "The policy file is missing version: STSv1, a valid mode, max_age or mx lines."})
    elif not err_type:
        score += 1

    if mode == "enforce":
        score += 2
    elif mode == "testing":
        score += 1
        result["issues"].append({"type": "mtasts_testing", "severity": "low", "description": "MTA-STS is in testing mode: failures are only reported, not blocked."})
    elif mode == "none":
        result["issues"].append({"type": "mtasts_disabled", "severity": "medium", "description": "MTA-STS policy mode is 'none', which switches protection off."})

    max_age = policy.get("max_age")
    if max_age is not None and max_age < 86400:
        result["issues"].append({"type": "mtasts_short_max_age", "severity": "low", "description": f"max_age is {max_age}s; RFC 8461 suggests weeks (e.g. 604800+)."})

    mx_hosts = _mx_hosts(domain)
    uncovered = [h for h in mx_hosts if not any(mx_matches(p, h) for p in policy["mx"])]
    result["analysis"]["mx_hosts"] = mx_hosts
    result["analysis"]["mx_uncovered"] = uncovered
    if mode != "none" and policy["mx"]:
        if uncovered:
            result["issues"].append(
                {
                    "type": "mtasts_mx_mismatch",
                    "severity": "high" if mode == "enforce" else "medium",
                    "description": f"MX host(s) not covered by the policy: {', '.join(uncovered)}."
                    + (" In enforce mode senders will refuse to deliver to them." if mode == "enforce" else ""),
                }
            )
        elif mx_hosts:
            score += 1

    result["score"] = min(score, 5)
    return result
