"""
dkim_analyzer.py — Comprehensive DKIM analysis with smart selector discovery.
"""

import base64
import binascii
import datetime
import logging
from concurrent.futures import ThreadPoolExecutor

from email_checker.dns_collecter import safe_dns_query

logger = logging.getLogger(__name__)

# Selectors seen in the wild for specific providers, probed first
KNOWN_PROVIDER_SELECTORS = [
    # Google (Gmail / Workspace) rotates date-named keys; older ones stay published revoked
    "20251104", "20230601", "20221208", "20210112", "20161025",
    "selector1", "selector2",  # Microsoft 365
    "k1", "k2", "k3",  # Mailchimp / Mandrill
    "s1", "s2", "smtpapi",  # SendGrid
    "pm", "pm-bounces",  # Postmark
    "mandrill", "mailjet", "cm",  # Mandrill, Mailjet, Campaign Monitor
    "fm1", "fm2", "fm3",  # Fastmail
    "sig1",  # Apple iCloud
    "protonmail", "protonmail2", "protonmail3",
    "zendesk1", "zendesk2", "zoho", "zmail",
    "mxvault", "sendinblue", "mail", "email",
    "resend",  # Resend: its SPF sits on send.<domain>, so the domain's own SPF never names it
]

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


# Who sends a domain's mail, read from its SPF includes and MX hosts, and the selectors that
# sender uses. None = the provider picks random selectors per domain, which can't be guessed.
PROVIDERS = [
    ("Google Workspace", ("_spf.google.com", "aspmx.l.google.com", "googlemail.com"), ["google", "20230601", "20221208", "20210112", "20161025"]),
    ("Microsoft 365", ("spf.protection.outlook.com", "mail.protection.outlook.com"), ["selector1", "selector2"]),
    ("SendGrid", ("sendgrid.net",), ["s1", "s2", "smtpapi"]),
    ("Mailchimp", ("servers.mcsv.net", "mandrillapp.com"), ["k1", "k2", "k3", "mandrill"]),
    ("Mailgun", ("mailgun.org",), ["mailo", "smtp", "mg", "k1", "pic"]),
    ("Zendesk", ("mail.zendesk.com",), ["zendesk1", "zendesk2"]),
    ("HubSpot", ("hubspotemail.net",), ["hs1", "hs2"]),
    ("Klaviyo", ("klaviyomail.com",), ["kl", "kl2"]),
    ("Constant Contact", ("constantcontact.com",), ["ctct1", "ctct2"]),
    ("Brevo", ("sendinblue.com", "brevo.com"), ["brevo1", "brevo2", "mail"]),
    ("Zoho", ("zoho.com", "zoho.eu", "zoho.in"), ["zmail", "zoho"]),
    ("Fastmail", ("messagingengine.com",), ["fm1", "fm2", "fm3"]),
    ("Proton", ("protonmail.ch",), ["protonmail", "protonmail2", "protonmail3"]),
    ("Yahoo", ("yahoodns.net", "_spf.mail.yahoo.com"), ["s1024", "s2048"]),
    ("Cloudflare Email Routing", ("_spf.mx.cloudflare.net", "mx.cloudflare.net"), ["cf2024-1"]),
    ("Amazon SES", ("amazonses.com",), None),
    ("Postmark", ("mtasv.net",), None),
    ("Mimecast", ("mimecast.com",), None),
]


def detect_providers(domain: str) -> list:
    """[(provider, selectors or None)] for the senders named in the domain's SPF and MX records."""
    hints = []
    try:
        hints += [r.lower() for r in safe_dns_query(domain, "TXT") if r.lower().startswith("v=spf1")]
    except Exception:
        pass
    try:
        hints += [str(r).lower() for r in safe_dns_query(domain, "MX")]
    except Exception:
        pass
    text = " ".join(hints)
    return [(name, sels) for name, markers, sels in PROVIDERS if any(m in text for m in markers)]


def generate_date_selectors() -> list:
    """
    Generate date-based selectors used by Gmail and others.

    Gmail uses selectors like YYYYMMDD (e.g., 20230601).
    """
    selectors = []
    current_date = datetime.datetime.now()

    # Current year and the previous one
    for year_offset in range(2):
        year = current_date.year - year_offset

        # Monthly selectors (first of each month)
        for month in range(1, 13):
            selectors.append(f"{year}{month:02d}01")

    return selectors


def generate_provider_selectors() -> list:
    """
    Short numbered variants of common prefixes (s1..s3, key1..key3, ...).
    Kept small on purpose: every guess is a DNS query, and public resolvers
    rate-limit clients that send hundreds per scan.
    """
    selectors = []
    for prefix in ["s", "k", "key", "dkim", "selector", "google", "default"]:
        for i in range(1, 4):
            selectors.append(f"{prefix}{i}")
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


def _der_element(buf: bytes, i: int):
    """Read one DER TLV at offset i. Returns (tag, content_start, content_end)."""
    tag = buf[i]
    length = buf[i + 1]
    i += 2
    if length & 0x80:
        n = length & 0x7F
        length = int.from_bytes(buf[i : i + n], "big")
        i += n
    return tag, i, i + length


def _rsa_modulus_bits(der: bytes) -> int:
    """Bit length of the RSA modulus in a SubjectPublicKeyInfo or PKCS#1 key."""
    tag, start, _ = _der_element(der, 0)
    if tag != 0x30:
        return 0
    child, c_start, c_end = _der_element(der, start)
    if child == 0x30:
        # SubjectPublicKeyInfo: skip AlgorithmIdentifier, then BIT STRING
        bit_tag, b_start, _ = _der_element(der, c_end)
        if bit_tag != 0x03:
            return 0
        _, seq_start, _ = _der_element(der, b_start + 1)  # skip unused-bits byte
        child, c_start, c_end = _der_element(der, seq_start)
    if child != 0x02:
        return 0
    modulus = der[c_start:c_end].lstrip(b"\x00")
    return int.from_bytes(modulus, "big").bit_length() if modulus else 0


def extract_key_length(public_key: str, key_type: str = "rsa") -> int:
    """Key size in bits: RSA modulus length, or 256 for an Ed25519 key."""
    if not public_key:
        return 0

    try:
        decoded = base64.b64decode("".join(public_key.split()))
    except (binascii.Error, ValueError) as e:
        logger.debug(f"Invalid base64 key: {e}")
        return 0

    if key_type.lower() == "ed25519":
        return 256 if len(decoded) == 32 else 0

    try:
        return _rsa_modulus_bits(decoded)
    except (IndexError, ValueError):
        return 0


def key_strength(key_length: int, key_type: str = "rsa") -> int:
    """RSA-equivalent strength, so Ed25519 (256-bit) ranks as a strong key."""
    if key_type.lower() == "ed25519" and key_length == 256:
        return 3072
    return key_length


def detect_dkim_issues(tags: dict, key_length: int, selector: str) -> list:
    """Detect DKIM misconfigurations."""
    issues = []

    # v= is optional, but if present it must be DKIM1 (RFC 6376 §3.6.1)
    if "v" in tags and tags["v"] != "DKIM1":
        issues.append(
            {
                "type": "invalid_dkim_version",
                "severity": "high",
                "description": f"Invalid DKIM version for {selector}: {tags.get('v')}",
            }
        )

    key_type = tags.get("k", "rsa")
    strength = key_strength(key_length, key_type)

    if key_type.lower() not in ("rsa", "ed25519"):  # the only key types receivers implement (RFC 6376, RFC 8463)
        issues.append(
            {
                "type": "unknown_key_type",
                "severity": "high",
                "description": f"DKIM selector {selector} has key type k={key_type}: receivers can't verify signatures with it.",
            }
        )

    if not tags.get("p"):
        issues.append(
            {
                "type": "revoked_key",
                "severity": "low",
                "description": f"DKIM selector {selector} has an empty p= (key revoked).",
            }
        )
    elif key_length == 0:
        issues.append(
            {
                "type": "invalid_key",
                "severity": "high",
                "description": f"Cannot parse the public key for {selector}.",
            }
        )
    elif strength < 1024:
        issues.append(
            {
                "type": "weak_key_critical",
                "severity": "critical",
                "description": f"DKIM key for {selector} is {key_length} bits — critically weak.",
            }
        )
    elif strength < 2048:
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


def _domainkey_absent(domain: str) -> bool:
    """True only on a definite NXDOMAIN for _domainkey.<domain>."""
    import dns.resolver

    try:
        dns.resolver.resolve(f"_domainkey.{domain}", "TXT", raise_on_no_answer=False)
        return False
    except dns.resolver.NXDOMAIN:
        return True
    except Exception:
        return False


def analyze_dkim(
    domain: str, selectors: list = None, max_queries: int = 300, extra_selectors: list = None
) -> dict:
    """
    Main DKIM analysis function.

    Args:
        domain: Domain to analyze
        selectors: Custom selector list (or None for smart discovery)
        max_queries: Maximum DNS queries to make (rate limiting)
        extra_selectors: User-supplied selectors, probed first on top of discovery
    """
    result = {
        "exists": False,
        "raw_record": "",
        "analysis": {},
        "issues": [],
        "score": 0,
        "max_score": 30,
    }

    # The domain's own senders first: their selectors are the likeliest hits
    providers = detect_providers(domain) if selectors is None else []
    hinted = [sel for _, sels in providers for sel in (sels or [])]

    # Build selector list
    if selectors is None:
        # Real provider selectors first, then generic guesses. The cap used to
        # be 100, which cut off Google's date-style selectors entirely.
        selectors = list(hinted)
        selectors.extend(KNOWN_PROVIDER_SELECTORS)
        selectors.extend(COMMON_SELECTORS)
        selectors.extend(generate_date_selectors())
        selectors.extend(generate_provider_selectors())
        # Remove duplicates while preserving order
        selectors = list(dict.fromkeys(selectors))

    # Limit queries
    selectors = selectors[:max_queries]

    extra_selectors = [x for x in (extra_selectors or []) if x]

    # RFC 8020: NXDOMAIN for _domainkey.<domain> means no name exists below
    # it, so there is no selector to find. Probe only the most common
    # provider selectors (a hedge against DNS hosts that mishandle empty
    # non-terminals) instead of the full guess list.
    zone_absent = _domainkey_absent(domain)
    if zone_absent:
        selectors = list(dict.fromkeys(hinted + KNOWN_PROVIDER_SELECTORS[:12]))
    if extra_selectors:
        selectors = list(dict.fromkeys(extra_selectors + selectors))

    found_records = []
    best_strength = 0
    queries_made = 0

    failures = []

    def probe(selector: str) -> list:
        try:
            records = safe_dns_query(f"{selector}._domainkey.{domain}", "TXT")
        except Exception as e:
            logger.debug(f"Error checking selector {selector}: {e}")
            failures.append(selector)
            return []
        found = []
        for record in records:
            tags = parse_dkim_record(record)
            if tags.get("v") != "DKIM1" and "p" not in tags:
                continue
            key_type = tags.get("k", "rsa")
            key_length = extract_key_length(tags.get("p", ""), key_type)
            found.append(
                {
                    "selector": selector,
                    "record": record,
                    "key_length": key_length,
                    "strength": key_strength(key_length, key_type),
                    "testing_mode": "y" in tags.get("t", ""),
                    "tags": tags,
                }
            )
        return found

    # Probe in ordered batches (most common selectors first) and stop once a
    # strong key turns up, instead of up to 100 sequential lookups.
    batch_size = 16
    with ThreadPoolExecutor(max_workers=batch_size) as pool:
        for i in range(0, len(selectors), batch_size):
            batch = selectors[i : i + batch_size]
            queries_made += len(batch)
            for found in pool.map(probe, batch):
                found_records.extend(found)
            best_strength = max((r["strength"] for r in found_records), default=0)
            if best_strength >= 2048:
                logger.info(f"Found strong DKIM key for {domain}")
                break
            # If DNS itself is failing, more guesses only add minutes of timeouts
            if len(failures) >= batch_size:
                logger.warning(f"DKIM probing for {domain} stopped: {len(failures)} DNS failures")
                result["issues"].append(
                    {
                        "type": "dkim_probe_incomplete",
                        "severity": "low",
                        "description": f"DKIM discovery stopped early: {len(failures)} DNS lookups failed or timed out. Rescan in a minute.",
                    }
                )
                break

    # Senders that pick random selectors per domain: their keys can't be found by guessing
    random_senders = [name for name, sels in providers if sels is None]

    if not found_records:
        if zone_absent:
            result["issues"].append(
                {
                    "type": "no_dkim_record",
                    "severity": "high",
                    "description": f"No DKIM keys are published: _domainkey.{domain} does not exist (NXDOMAIN).",
                }
            )
        else:
            why = (
                f"{domain} sends through {', '.join(random_senders)}, which gives each domain random DKIM selectors that can't be guessed"
                if random_senders
                else f"Keys are published under _domainkey.{domain}, but none of the {queries_made} common selectors matched"
            )
            result["issues"].append(
                {
                    "type": "dkim_selector_unknown",
                    "severity": "medium",
                    "description": f"{why}. Enter your selector (the s= tag in a sent message's DKIM-Signature) to verify it.",
                }
            )
        result["analysis"]["domainkey_zone"] = "absent" if zone_absent else "present"
        result["analysis"]["providers"] = [name for name, _ in providers]
        result["analysis"]["selectors_checked"] = queries_made
        result["analysis"]["custom_selectors"] = extra_selectors
        if extra_selectors:
            result["issues"][-1]["description"] += f" (including your selector(s): {', '.join(extra_selectors)})"
        return result

    # A revoked key (empty p=) can't verify anything, so it doesn't count as DKIM
    active_records = [r for r in found_records if r["tags"].get("p")]
    if not active_records:
        revoked = ", ".join(r["selector"] for r in found_records)
        result["issues"].append(
            {
                "type": "only_revoked_dkim",
                "severity": "medium",
                "description": f"Only revoked DKIM keys found ({revoked}) on the {queries_made} common selectors checked. Your active key is likely under another selector"
                + (f" ({domain} sends through {', '.join(random_senders)}, which uses random selectors that can't be guessed)" if random_senders else "")
                + ": enter it (the s= tag in a sent message's DKIM-Signature) to verify it.",
            }
        )
        # Finding any key proves _domainkey exists, so active keys may sit
        # under a selector we can't guess: unverified, not missing
        result["analysis"] = {
            "domainkey_zone": "present",
            "selectors_checked": queries_made,
            "revoked_selectors": [r["selector"] for r in found_records],
            "custom_selectors": extra_selectors,
            "providers": [name for name, _ in providers],
        }
        return result
    found_records = active_records

    result["exists"] = True

    # Use the strongest record for issues and display
    best_record = max(found_records, key=lambda r: r["strength"])
    best_key_length = best_record["key_length"]
    result["raw_record"] = best_record["record"]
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
        "custom_selectors": extra_selectors,
        "domainkey_zone": "absent" if zone_absent else "present",
        "providers": [name for name, _ in providers],
    }

    # Score
    score = 0
    if result["exists"]:
        score += 10
    if best_strength >= 2048:
        score += 10
    elif best_strength >= 1024:
        score += 5
    if not any(r["testing_mode"] for r in found_records):
        score += 5
    if "sha256" in best_record["tags"].get("h", "sha256"):
        score += 5

    result["score"] = min(score, 30)

    return result
