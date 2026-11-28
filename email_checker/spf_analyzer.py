"""
spf_analyzer.py — Comprehensive SPF analysis with recursive lookup counting.
"""

import re
import ipaddress
import logging

from email_checker.dns_collecter import safe_dns_query

logger = logging.getLogger(__name__)

# RFC 7208 §4.6.4: Maximum DNS lookups allowed
MAX_DNS_LOOKUPS = 10

# Mechanisms that cause DNS lookups
LOOKUP_MECHANISMS = {"include", "a", "mx", "ptr", "exists", "redirect"}


def parse_spf_record(record: str) -> list:
    """Parse SPF record into mechanisms."""
    parts = record.split()

    if not parts or parts[0].lower() != "v=spf1":
        return []

    return parts[1:]


MODIFIERS = {"redirect", "exp"}
KNOWN_MECHANISMS = {"all", "include", "a", "mx", "ptr", "ip4", "ip6", "exists"}


def is_unknown_term(mech: dict) -> bool:
    """A PermError term: not a known mechanism, and not a well-formed modifier (letter first, no
    qualifier: RFC 7208 §6, §12), e.g. "-allgoogle-site-verification=..." from a missing space."""
    if mech["type"] in KNOWN_MECHANISMS | MODIFIERS:
        return False
    return not re.match(r"^[A-Za-z][A-Za-z0-9._-]*=", mech["raw"])


def is_invalid_ip(mech: dict) -> bool:
    """ip4:/ip6: with a missing or malformed network, or the wrong IP version: a syntax error (PermError)."""
    if mech["type"] not in ("ip4", "ip6"):
        return False
    try:
        return ipaddress.ip_network(mech["value"], strict=False).version != int(mech["type"][-1])
    except ValueError:
        return True


def parse_mechanism(mechanism: str) -> dict:
    """Parse a single SPF mechanism or modifier (redirect=, exp=)."""
    original = mechanism

    # Modifiers use "name=value" and take no qualifier (RFC 7208 §6)
    name = mechanism.split("=", 1)[0].lower()
    if "=" in mechanism and name in MODIFIERS:
        return {
            "qualifier": "+",
            "type": name,
            "value": mechanism.split("=", 1)[1],
            "raw": original,
        }

    qualifier = "+"
    if mechanism and mechanism[0] in "+-~?":
        qualifier = mechanism[0]
        mechanism = mechanism[1:]

    if ":" in mechanism:
        mech_type, value = mechanism.split(":", 1)
    else:
        mech_type = mechanism
        value = ""

    # "a/24" and "mx/24" carry a CIDR length but are still a / mx
    if "/" in mech_type:
        mech_type, cidr = mech_type.split("/", 1)
        value = f"/{cidr}" if not value else value
    mech_type = mech_type.lower()

    return {
        "qualifier": qualifier,
        "type": mech_type,
        "value": value,
        "raw": original,
    }


def _node(domain: str, via: str, record: str = None) -> dict:
    return {
        "domain": domain,
        "via": via,  # root | include | redirect
        "record": record,
        "cost": 0,  # lookups for this node and everything below it
        "self_cost": 0,  # lookups spent by this node's own terms (and the term pointing at it)
        "ips": [],  # ip4:/ip6: terms (free)
        "terms": [],  # a / mx / ptr / exists terms that cost a lookup
        "children": [],
        "error": None,
        "note": None,  # why a term was not followed (e.g. sender-dependent macro)
        "void": 0,  # lookups in this subtree that returned no records (RFC 7208 §4.6.4)
    }


MAX_VOID_LOOKUPS = 2

_MACRO = re.compile(r"%\{([a-zA-Z])(\d*)(r?)([.\-+,/_=]*)\}")


def expand_macros(spec: str, domain: str, sender_domain: str = None):
    """
    Expand RFC 7208 §7 macros that depend only on domains: %{d} (the domain
    being evaluated) and %{o} (the sender's domain), with their digit and r
    transformers. Returns None when the spec needs the connecting IP or the
    sender's address (%{i}, %{s}, %{l}, ...), which DNS alone can't supply.
    """
    if "%" not in spec:
        return spec

    def sub(m):
        letter, digits, reverse, delimiters = m.groups()
        letter = letter.lower()
        if letter not in "do":
            raise LookupError(letter)
        value = domain if letter == "d" else (sender_domain or domain)
        parts = re.split("[" + re.escape(delimiters or ".") + "]", value)
        if reverse:
            parts.reverse()
        if digits:
            parts = parts[-int(digits):]
        return ".".join(parts)

    try:
        expanded = _MACRO.sub(sub, spec)
    except LookupError:
        return None
    return expanded.replace("%%", "%").replace("%_", " ").replace("%-", "%20")


def _is_void(name: str, rtype: str) -> bool:
    try:
        return not safe_dns_query(name, rtype)
    except Exception:
        return False  # timeouts aren't void, just unknown


def build_lookup_tree(
    mechanisms: list,
    domain: str,
    depth: int = 0,
    visited_domains: dict = None,
    via: str = "root",
    record: str = None,
    sender_domain: str = None,
    ancestors: tuple = (),
) -> dict:
    """
    Follow include: and redirect= recursively, recording what each branch
    costs against the RFC 7208 §4.6.4 limit of 10 DNS lookups.
    """
    if visited_domains is None:
        visited_domains = {}  # target -> lookups its record costs, nested includes included
    if sender_domain is None:
        sender_domain = domain

    node = _node(domain, via, record)
    # redirect= is ignored when the record has an "all" mechanism (RFC 7208 §6.1), so it costs nothing
    has_all = any(m["type"] == "all" for m in mechanisms)
    if depth > MAX_DNS_LOOKUPS:  # deeper chains are over the lookup limit anyway (loops are caught by visited_domains)
        node["error"] = "Nested too deeply"
        return node

    for mech in mechanisms:
        mech_type = mech["type"]

        if mech_type in ("ip4", "ip6"):
            node["ips"].append(f"{mech_type}:{mech['value']}")

        elif mech_type == "redirect" and has_all:
            continue

        elif mech_type in ("include", "redirect"):
            raw_target = mech.get("value", "")
            target = expand_macros(raw_target, domain, sender_domain) if raw_target else raw_target
            child = _node(target or raw_target, mech_type)
            if not raw_target:
                child["error"] = "Missing domain"
            elif target is None:
                child["note"] = "Depends on the sending IP or address (SPF macro), so it can't be evaluated from DNS alone"
            elif target.lower() in ancestors + (domain.lower(),):
                # Including a domain that is already being evaluated never ends (RFC 7208 §4.6.4)
                child["error"] = "Include loop back to an including domain (PermError)"
            elif target in visited_domains:
                # Receivers evaluate a repeated include again, nested lookups and all (RFC 7208 §4.6.4)
                child["error"] = "Already included elsewhere (counted again)"
                child["cost"] = visited_domains[target]
            else:
                visited_domains[target] = 0
                try:
                    txt = safe_dns_query(target, "TXT")
                    records = [r for r in txt if parse_spf_record(r)]
                    if records:
                        sub = [parse_mechanism(m) for m in parse_spf_record(records[0])]
                        child = build_lookup_tree(sub, target, depth + 1, visited_domains, mech_type, records[0], sender_domain,
                                                  ancestors + (domain.lower(),))
                        # A syntax error in an included record is a PermError for every domain that
                        # includes it (RFC 7208 §4.6), e.g. Yandex's "ipv4:" for ip4:
                        visited_domains[target] = child["cost"]
                        bad = [m["raw"] for m in sub if is_unknown_term(m) or is_invalid_ip(m)]
                        if bad:
                            child["error"] = f"Invalid term {bad[0]!r} in its SPF record (PermError)"
                    else:
                        child["error"] = "No SPF record at this domain (PermError)"
                        if not txt:
                            child["void"] = 1
                except Exception as e:
                    logger.debug(f"Could not resolve {mech_type} {target}: {e}")
                    child["error"] = "Lookup failed"
            # The include/redirect term itself is one lookup
            child["self_cost"] += 1
            child["cost"] += 1
            node["children"].append(child)
            node["cost"] += child["cost"]
            node["void"] += child["void"]

        elif mech_type in LOOKUP_MECHANISMS:
            # a, mx, ptr, exists: one term each. An mx term's follow-up A
            # lookups have their own separate limit (RFC 7208 §4.6.4).
            node["terms"].append(mech["raw"])
            node["self_cost"] += 1
            node["cost"] += 1
            # a / mx pointing at names with no records are void lookups
            if mech_type in ("a", "mx") and "%" not in mech["value"]:
                target = mech["value"].split("/")[0] or domain
                if target and _is_void(target, "A" if mech_type == "a" else "MX"):
                    node["void"] += 1

    return node


def count_dns_lookups(
    mechanisms: list, domain: str, depth: int = 0, visited_domains: dict = None
) -> int:
    """Recursively count DNS lookups per RFC 7208 (total of the lookup tree)."""
    return build_lookup_tree(mechanisms, domain, depth, visited_domains)["cost"]


def _tree_errors(node: dict, out: list) -> list:
    for child in node["children"]:
        if child["error"] and "PermError" in child["error"]:
            out.append(child)
        _tree_errors(child, out)
    return out


def effective_all_qualifier(parsed: list, depth: int = 0):
    """Qualifier of the 'all' that actually applies, following redirect= (up to 3 hops)."""
    for m in parsed:
        if m["type"] == "all":
            return m["qualifier"]
    redirect = next((m for m in parsed if m["type"] == "redirect"), None)
    if redirect and redirect["value"] and depth < 3:
        try:
            for record in safe_dns_query(redirect["value"], "TXT"):
                sub = parse_spf_record(record)
                if sub:
                    return effective_all_qualifier(
                        [parse_mechanism(x) for x in sub], depth + 1
                    )
        except Exception as e:
            logger.debug(f"Could not follow redirect {redirect['value']}: {e}")
    return None


def detect_spf_issues(record: str, mechanisms: list) -> list:
    """Detect all SPF misconfigurations."""
    issues = []

    if not mechanisms:
        issues.append(
            {
                "type": "empty_spf_record",
                "severity": "high",
                "description": "SPF record exists but has no mechanisms.",
            }
        )
        return issues

    # Check 1: Ends with +all (modifiers like exp= may follow the all)
    terms = [m for m in mechanisms if m["type"] not in MODIFIERS]
    last_mech = terms[-1] if terms else mechanisms[-1]
    if last_mech["type"] == "all" and last_mech["qualifier"] == "+":
        issues.append(
            {
                "type": "permissive_all",
                "severity": "critical",
                "description": "SPF ends with '+all' — anyone can send email for this domain.",
            }
        )

    # Check 2: Ends with ~all (soft fail)
    if last_mech["type"] == "all" and last_mech["qualifier"] == "~":
        issues.append(
            {
                "type": "softfail_all",
                "severity": "medium",
                "description": "SPF uses ~all (soft fail). Consider -all for stronger protection.",
            }
        )

    # Check 2b: Ends with ?all (neutral: weaker than soft fail)
    if last_mech["type"] == "all" and last_mech["qualifier"] == "?":
        issues.append(
            {
                "type": "neutral_all",
                "severity": "medium",
                "description": "SPF ends with ?all (neutral), so unlisted senders are neither passed nor failed. Use -all.",
            }
        )

    # Check 3: No 'all' mechanism (a redirect= modifier is a valid substitute)
    has_redirect = any(m["type"] == "redirect" for m in mechanisms)
    if last_mech["type"] != "all" and not any(m["type"] == "all" for m in mechanisms) and not has_redirect:
        issues.append(
            {
                "type": "no_all_mechanism",
                "severity": "high",
                "description": "SPF record doesn't end with 'all' — ambiguous handling.",
            }
        )

    # Check 4: Uses deprecated ptr
    if any(m["type"] == "ptr" for m in mechanisms):
        issues.append(
            {
                "type": "deprecated_ptr",
                "severity": "medium",
                "description": "SPF uses deprecated 'ptr' mechanism (RFC 7208 §5.5).",
            }
        )

    # Check 4b: Unknown mechanisms are a PermError (RFC 7208 §5); unknown
    # modifiers (name=value) must be ignored
    for mech in mechanisms:
        if is_unknown_term(mech):
            issues.append(
                {
                    "type": "unknown_mechanism",
                    "severity": "high",
                    "description": f"Unknown SPF mechanism '{mech['type']}': receivers treat the whole record as PermError (RFC 7208 §5).",
                }
            )

    # Check 5: Validate IP addresses
    for mech in mechanisms:
        if is_invalid_ip(mech):
            issues.append(
                {
                    "type": "invalid_ip",
                    "severity": "high",
                    "description": f"Invalid IP address in SPF: {mech['raw']} (PermError)",
                }
            )
        elif mech["type"] in ("ip4", "ip6") and mech["qualifier"] == "+" and \
                ipaddress.ip_network(mech["value"], strict=False).prefixlen < (8 if mech["type"] == "ip4" else 32):
            issues.append(
                {
                    "type": "overly_broad_ip",
                    "severity": "high",
                    "description": f"SPF authorizes a huge address range: {mech['raw']}. Anyone on those networks can send as this domain.",
                }
            )

    return issues


def analyze_spf(domain: str) -> dict:
    """Main SPF analysis function."""
    result = {
        "exists": False,
        "raw_record": "",
        "analysis": {},
        "issues": [],
        "score": 0,
        "max_score": 40,
    }

    records = safe_dns_query(domain, "TXT")
    spf_records = [r for r in records if r.lower().split(" ", 1)[0] == "v=spf1"]

    if not spf_records:
        result["issues"].append(
            {
                "type": "no_spf_record",
                "severity": "high",
                "description": f"No SPF record found for {domain}.",
            }
        )
        return result

    result["exists"] = True
    result["raw_record"] = spf_records[0]

    # Check multiple records
    if len(spf_records) > 1:
        result["issues"].append(
            {
                "type": "multiple_spf_records",
                "severity": "medium",
                "description": f"Found {len(spf_records)} SPF records. RFC 7208 allows only one.",
            }
        )

    mechanisms = parse_spf_record(spf_records[0])
    parsed = [parse_mechanism(m) for m in mechanisms]

    # Count lookups recursively, keeping the tree for the report
    lookup_tree = build_lookup_tree(parsed, domain, record=spf_records[0])
    lookup_count = lookup_tree["cost"]

    for broken in _tree_errors(lookup_tree, []):
        missing = broken["error"].startswith("No SPF record")
        result["issues"].append(
            {
                "type": "include_without_spf" if missing else "include_invalid_spf",
                "severity": "high",
                "description": f"{broken['via']} target {broken['domain']} "
                + ("has no SPF record" if missing else f"is invalid: {broken['error'].removesuffix(' (PermError)')}")
                + ", so evaluation ends in PermError.",
            }
        )

    if lookup_count > MAX_DNS_LOOKUPS:
        result["issues"].append(
            {
                "type": "too_many_lookups",
                "severity": "high",
                "description": f"SPF requires {lookup_count} DNS lookups (limit: {MAX_DNS_LOOKUPS}).",
            }
        )

    # Detect other issues
    issues = detect_spf_issues(spf_records[0], parsed)
    result["issues"].extend(issues)

    effective_all = effective_all_qualifier(parsed)
    if effective_all == "~" and not any(i["type"] == "softfail_all" for i in issues):
        result["issues"].append(
            {
                "type": "softfail_all",
                "severity": "medium",
                "description": "SPF (via redirect) uses ~all (soft fail). Consider -all for stronger protection.",
            }
        )

    void_lookups = lookup_tree["void"]
    if void_lookups > MAX_VOID_LOOKUPS:
        result["issues"].append(
            {
                "type": "too_many_void_lookups",
                "severity": "high",
                "description": f"{void_lookups} SPF lookups return no records (limit {MAX_VOID_LOOKUPS}), so evaluation ends in PermError.",
            }
        )
    permerror = (
        lookup_count > MAX_DNS_LOOKUPS or void_lookups > MAX_VOID_LOOKUPS or len(spf_records) > 1
        or any(i["type"] in ("include_without_spf", "include_invalid_spf", "unknown_mechanism", "invalid_ip") for i in result["issues"])
    )

    result["analysis"] = {
        "void_lookups": void_lookups,
        "permerror": permerror,
        "record_count": len(spf_records),
        "mechanisms": parsed,
        "lookup_count": lookup_count,
        "lookup_limit": MAX_DNS_LOOKUPS,
        "record_length": len(spf_records[0]),
        "exceeds_lookup_limit": lookup_count > MAX_DNS_LOOKUPS,
        "effective_all": effective_all,
        "lookup_tree": lookup_tree,
    }

    # Score (max 40)
    score = 10  # published
    if not permerror:
        score += 10
    if effective_all == "-":
        score += 10
    elif effective_all == "~":
        score += 5  # soft fail still lets spoofed mail through to junk
    if not any(m["type"] == "ptr" for m in parsed):
        score += 5
    # Joined record small enough for a single UDP response (RFC 7208 §3.4);
    # longer is legal but some receivers fail to fetch it
    if len(spf_records[0]) <= 450:
        score += 5
    if effective_all == "+" or permerror:
        # "+all" authorizes everyone; a PermError fails SPF for all mail
        score = min(score, 10)

    result["score"] = min(score, 40)

    return result
