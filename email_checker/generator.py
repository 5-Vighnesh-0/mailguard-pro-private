"""
generator.py — Ready-to-publish DNS records built from a scan.

Everything here is a suggestion computed from what the domain already
publishes; nothing is applied anywhere. DKIM keys are deliberately not
generated: a private key must be created on the sending platform, never by
a third-party website.
"""

import time

SPF_STRING_MAX = 255  # one TXT character-string (RFC 7208 §3.3)
SPF_LOOKUP_TARGET = 8  # leave headroom under the limit of 10


def split_txt(value: str, size: int = SPF_STRING_MAX) -> list:
    """Split a long TXT value into <=255-char strings for zone files."""
    return [value[i : i + size] for i in range(0, len(value), size)] or [""]


# ---------------------------------------------------------------- SPF


def _flattenable(node: dict) -> bool:
    """A branch can be inlined only if it is nothing but IP ranges."""
    if node.get("error") or node.get("terms"):
        return False
    return all(_flattenable(c) for c in node.get("children", []))


def _collect_ips(node: dict, out: list) -> list:
    out.extend(node.get("ips", []))
    for child in node.get("children", []):
        _collect_ips(child, out)
    return out


def flatten_spf(tree: dict, all_qualifier: str = "-", target: int = SPF_LOOKUP_TARGET) -> dict:
    """
    Inline just enough include branches to get under `target` lookups.

    Only branches that are nothing but ip4/ip6 ranges are candidates (macros,
    a, mx and exists must stay live). Candidates are taken greedily by lookups
    saved per character added, so the record stays as short as possible:
    RFC 7208 §3.4 advises keeping SPF responses within one UDP packet.
    """
    lookups = tree["cost"]
    candidates = [
        c for c in tree.get("children", []) if c["via"] == "include" and _flattenable(c)
    ]
    ip_text = {c["domain"]: " ".join(dict.fromkeys(_collect_ips(c, []))) for c in candidates}
    candidates.sort(key=lambda c: (-c["cost"] / max(1, len(ip_text[c["domain"]])), -c["cost"]))

    inline = set()
    for c in candidates:
        if lookups <= target:
            break
        inline.add(c["domain"])
        lookups -= c["cost"]

    terms = list(tree.get("ips", [])) + list(tree.get("terms", []))
    kept = []
    for child in tree.get("children", []):
        if child["domain"] in inline:
            terms.extend(_collect_ips(child, []))
        else:
            kept.append(child)
            terms.append(f"include:{child['domain']}" if child["via"] == "include" else f"redirect={child['domain']}")

    terms = list(dict.fromkeys(terms))  # drop duplicate ranges
    has_redirect = any(c["via"] == "redirect" for c in kept)
    value = "v=spf1 " + " ".join(terms) + ("" if has_redirect else f" {all_qualifier}all")
    return {
        "value": value,
        "lookups": lookups,
        "flattened": sorted(inline),
        "kept": [c["domain"] for c in kept],
        "reached_target": lookups <= target,
    }


def _spf_record(domain: str, results: dict) -> dict | None:
    spf = results.get("spf", {})
    a = spf.get("analysis", {})
    has_mx = results.get("mx", {}).get("exists", False)
    base = {"id": "spf", "title": "SPF", "host": "@", "type": "TXT", "current": spf.get("raw_record") or None}

    if not spf.get("exists"):
        value = "v=spf1 mx -all" if has_mx else "v=spf1 -all"
        notes = ["Add include: entries for every service that sends mail as you (e.g. include:_spf.google.com)."]
        if not has_mx:
            notes = ["This domain has no MX, so '-all' declares that it sends no mail at all, which blocks spoofing."]
        return {**base, "status": "new", "value": value, "strings": split_txt(value), "lookups": 1 if has_mx else 0, "notes": notes}

    tree = a.get("lookup_tree")
    lookups = a.get("lookup_count", 0)
    effective = a.get("effective_all")
    if tree and lookups > SPF_LOOKUP_TARGET:
        flat = flatten_spf(tree, all_qualifier=effective if effective in ("-", "~") else "-")
        if not flat["flattened"]:
            return {**base, "status": "manual", "value": spf["raw_record"], "strings": split_txt(spf["raw_record"]), "lookups": lookups,
                    "notes": ["None of the includes are plain IP ranges, so nothing can be inlined safely. Remove senders you no longer use, or ask vendors for a leaner include."]}
        notes = [
            f"Cuts DNS lookups from {lookups} to {flat['lookups']} by inlining only {', '.join(flat['flattened'])}.",
            "Inlined ranges go stale when that provider changes its IPs. Re-generate regularly, or turn on monitoring to be alerted.",
        ]
        if not flat["reached_target"]:
            notes.append(f"Still above {SPF_LOOKUP_TARGET} lookups: the remaining includes use macros, a or mx and can't be inlined safely.")
        if len(flat["value"]) > 450:
            notes.append(f"The record is {len(flat['value'])} characters. Above ~450 it may not fit in one UDP DNS response (RFC 7208 §3.4).")
        if len(flat["value"]) > SPF_STRING_MAX:
            notes.append(f"Publish it as {len(split_txt(flat['value']))} quoted strings in a single TXT record.")
        if effective == "~":
            notes.append("Keeps your current ~all. Switch to -all separately once every sender is listed.")
        return {**base, "status": "update", "value": flat["value"], "strings": split_txt(flat["value"]), "lookups": flat["lookups"], "notes": notes}

    if effective == "~" or effective == "?":
        value = spf["raw_record"].replace("~all", "-all").replace("?all", "-all")
        return {
            **base,
            "status": "update",
            "value": value,
            "strings": split_txt(value),
            "lookups": lookups,
            "notes": ["Switches to hard fail (-all) so receivers reject unlisted senders. Do this once every legitimate sender is included."],
        }
    return None


# ---------------------------------------------------------------- DMARC


def _dmarc_record(domain: str, results: dict) -> dict | None:
    dmarc = results.get("dmarc", {})
    a = dmarc.get("analysis", {})
    host = f"_dmarc.{a.get('policy_domain', domain)}" if a.get("inherited") else f"_dmarc.{domain}"
    base = {"id": "dmarc", "title": "DMARC", "host": host, "type": "TXT", "current": dmarc.get("raw_record") or None}

    if not dmarc.get("exists"):
        value = f"v=DMARC1; p=none; rua=mailto:dmarc-reports@{domain}; fo=1"
        return {**base, "host": f"_dmarc.{domain}", "status": "new", "value": value, "strings": [value], "notes": ["Starts in monitoring mode. Create the dmarc-reports mailbox (or use a DMARC report service) and review reports for 2–4 weeks before tightening."]}

    tags = dict(a.get("tags", {}))
    policy = a.get("policy", "none")
    notes = []
    if any(i.get("type") == "multiple_dmarc_records" for i in dmarc.get("issues", [])):
        policy = tags.get("p", "none").lower()  # effective policy is "none" while duplicates exist; don't plan from that
        notes.append("Delete the other DMARC record(s); only one may exist.")
    nxt = {"none": "quarantine", "quarantine": "reject"}.get(policy, "reject")
    if policy != "reject":
        notes.append(f"Next rollout stage: p={policy} → p={nxt}. Only apply once reports show all legitimate mail passing.")
    tags["p"] = nxt
    if nxt == "reject" and tags.get("sp", "reject") != "reject":
        tags["sp"] = "reject"
        notes.append("Adds sp=reject so subdomains are protected too.")
    elif nxt == "reject" and "sp" not in tags:
        tags["sp"] = "reject"
    if tags.get("pct", "100") != "100":
        tags["pct"] = "100"
        notes.append("Raises pct to 100 so the policy covers all mail.")
    if "rua" not in tags:
        tags["rua"] = f"mailto:dmarc-reports@{domain}"
        notes.append("Adds aggregate reporting (rua) so you can see who sends as your domain.")

    order = ["v", "p", "sp", "pct", "rua", "ruf", "adkim", "aspf", "fo", "ri", "rf"]
    tags["v"] = "DMARC1"
    parts = [f"{k}={tags[k]}" for k in order if k in tags] + [f"{k}={v}" for k, v in tags.items() if k not in order]
    value = "; ".join(parts)
    if value == (dmarc.get("raw_record") or "").rstrip("; "):
        return None
    return {**base, "status": "update", "value": value, "strings": [value], "notes": notes}


# ---------------------------------------------------------------- transport


def _tlsrpt_record(domain: str, results: dict) -> dict | None:
    if results.get("tlsrpt", {}).get("exists"):
        return None
    value = f"v=TLSRPTv1; rua=mailto:tls-reports@{domain}"
    return {"id": "tlsrpt", "title": "TLS-RPT", "host": f"_smtp._tls.{domain}", "type": "TXT", "current": None, "status": "new", "value": value, "strings": [value], "notes": ["Receiving providers will send daily JSON reports of TLS failures to this address."]}


def _mtasts_records(domain: str, results: dict) -> list:
    mts = results.get("mtasts", {})
    a = mts.get("analysis", {})
    mode = a.get("mode")
    if mode == "enforce" and not a.get("mx_uncovered"):
        return []
    dane = results.get("dane", {})
    if dane.get("score", 0) == dane.get("max_score", 5) and dane.get("exists"):
        return []  # already protected by DANE
    mx_hosts = [s["server"].rstrip(".").lower() for s in results.get("mx", {}).get("analysis", {}).get("mx_servers", [])]
    if not mx_hosts:
        return []

    new_mode = "enforce" if mode == "testing" and not a.get("mx_uncovered") else "testing"
    max_age = 1209600 if new_mode == "enforce" else 86400
    policy = "version: STSv1\n" f"mode: {new_mode}\n" + "".join(f"mx: {h}\n" for h in mx_hosts) + f"max_age: {max_age}\n"
    policy_id = time.strftime("%Y%m%d%H%M%S")
    txt = f"v=STSv1; id={policy_id}"
    notes = [
        f"Serve the policy file at https://mta-sts.{domain}/.well-known/mta-sts.txt over a valid certificate, as text/plain.",
        "Change id= every time you edit the policy so senders refetch it.",
    ]
    if new_mode == "testing":
        notes.append("Starts in testing mode. Enable TLS-RPT and switch to enforce once reports are clean.")
    return [
        {"id": "mtasts", "title": "MTA-STS record", "host": f"_mta-sts.{domain}", "type": "TXT", "current": mts.get("raw_record") or None, "status": "update" if mts.get("exists") else "new", "value": txt, "strings": [txt], "notes": notes},
        {"id": "mtasts-policy", "title": "MTA-STS policy file", "host": f"https://mta-sts.{domain}/.well-known/mta-sts.txt", "type": "FILE", "current": a.get("policy"), "status": "update" if a.get("policy") else "new", "value": policy, "strings": [policy], "notes": [f"Lists all {len(mx_hosts)} current MX host{'' if len(mx_hosts) == 1 else 's'}."]},
    ]


def _bimi_record(domain: str, results: dict) -> dict | None:
    if results.get("bimi", {}).get("exists"):
        return None
    policy = results.get("dmarc", {}).get("analysis", {}).get("policy")
    if policy not in ("quarantine", "reject"):
        return None  # BIMI is ignored until DMARC is enforced
    value = f"v=BIMI1; l=https://{domain}/bimi/logo.svg; a="
    return {"id": "bimi", "title": "BIMI", "host": f"default._bimi.{domain}", "type": "TXT", "current": None, "status": "new", "value": value, "strings": [value], "notes": ["Host your logo as SVG Tiny PS at the l= URL.", "Gmail and Apple Mail also need a VMC or CMC certificate URL in a=."]}


def generate_records(domain: str, results: dict) -> list:
    out = [_spf_record(domain, results), _dmarc_record(domain, results), _tlsrpt_record(domain, results)]
    out += _mtasts_records(domain, results)
    out.append(_bimi_record(domain, results))
    return [r for r in out if r]
