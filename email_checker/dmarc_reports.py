"""
dmarc_reports.py — Read DMARC aggregate (rua) reports (RFC 7489 Appendix C).

DNS shows a domain's policy, not who actually sends as it. Aggregate reports
do, so they are the evidence that gates tightening DMARC to p=reject.
Uploads are untrusted: XML goes through defusedxml and decompression is capped.
"""

import gzip
import io
import zipfile
import zlib

import defusedxml
from defusedxml.ElementTree import ParseError, fromstring

MAX_XML_BYTES = 10 * 1024 * 1024
# A failing source below this share of all mail doesn't block p=reject on its own
TRIVIAL_SHARE = 0.01


class ReportError(ValueError):
    """The upload isn't a readable DMARC aggregate report; the message is user-facing."""


def _bounded(f) -> bytes:
    data = f.read(MAX_XML_BYTES + 1)  # read() on gzip/zip streams decompresses only this much
    if len(data) > MAX_XML_BYTES:
        raise ReportError("The decompressed report is larger than 10 MB.")
    return data


def _decompress(data: bytes) -> bytes:
    """Raw XML, gzip or a single-file zip, detected by content (providers misname files)."""
    try:
        if data[:2] == b"\x1f\x8b":
            return _bounded(gzip.GzipFile(fileobj=io.BytesIO(data)))
        if data[:4] == b"PK\x03\x04":
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                members = z.infolist()
                if len(members) != 1:
                    raise ReportError("The zip file must contain exactly one XML report.")
                if members[0].file_size > MAX_XML_BYTES:
                    raise ReportError("The decompressed report is larger than 10 MB.")
                with z.open(members[0]) as f:
                    return _bounded(f)
    except (OSError, EOFError, zlib.error, zipfile.BadZipFile, RuntimeError, NotImplementedError) as e:
        raise ReportError("The compressed file is damaged or not a supported format.") from e
    return data


def _text(el, path: str):
    v = el.findtext(path) if el is not None else None
    return v.strip() if v and v.strip() else None


def _int(el, path: str):
    v = _text(el, path)
    try:
        return int(v) if v is not None else None
    except ValueError:
        return None


def _parse(xml: bytes):
    try:
        root = fromstring(xml, forbid_dtd=True)
    except defusedxml.DefusedXmlException as e:
        raise ReportError("The XML uses DTDs or entities, which DMARC reports never need. Refused.") from e
    except ParseError as e:
        raise ReportError("The file isn't well-formed XML.") from e
    # Some providers put every element in a namespace; drop it so paths match
    for el in root.iter():
        if isinstance(el.tag, str) and "}" in el.tag:
            el.tag = el.tag.split("}", 1)[1]
    if root.tag != "feedback" or root.find("policy_published") is None:
        raise ReportError("This XML isn't a DMARC aggregate report (expected <feedback> with <policy_published>).")
    return root


FIXES = {
    "misaligned": (
        "Passes SPF or DKIM, but for a domain other than the one in From. Usually a legitimate service "
        "(newsletter, CRM, help desk) that hasn't been set up for your domain.",
        "Turn on DKIM signing with your domain in that service (custom DKIM) or give it a custom "
        "return-path on your domain so SPF aligns.",
    ),
    "yours_unauthenticated": (
        "Passes neither SPF nor DKIM, but its reverse DNS is confirmed to be one of your own hosts. "
        "Likely a server of yours (an app, a printer, an old mail server) that sends without authentication.",
        "Add it to SPF and sign its mail with DKIM before p=reject, or p=reject will block it.",
    ),
    "unauthenticated": (
        "Passes neither SPF nor DKIM for any domain. Likely spoofing, or a server of yours with no authentication.",
        "If you don't recognise it, this is exactly what p=reject blocks. If it's yours, add it to SPF "
        "and sign its mail with DKIM.",
    ),
}


def own_host(ip: str, domain: str) -> bool:
    """True when the IP's reverse DNS name is under `domain` and resolves back to the IP (forward-confirmed).
    Anyone can point their own reverse DNS at your name, so an unconfirmed PTR proves nothing."""
    import ipaddress

    from email_checker.dns_collecter import safe_dns_query
    domain = (domain or "").lower().rstrip(".")
    try:
        addr = ipaddress.ip_address(ip)
        for name in (n.rstrip(".").lower() for n in safe_dns_query(addr.reverse_pointer, "PTR")):
            if (name == domain or name.endswith("." + domain)) and any(
                    ipaddress.ip_address(a) == addr for a in safe_dns_query(name, "A" if addr.version == 4 else "AAAA")):
                return True
    except Exception:  # bad IP or DNS failure: not shown to be ours
        pass
    return False


MAX_OWNER_CHECKS = 20  # reverse-DNS lookups per report, for the busiest failing sources


def summarize_report(data: bytes, filename: str, is_own=None) -> dict:
    """Summarize one aggregate report. `filename` is only used for messages; format is sniffed.
    `is_own(ip, domain)` (e.g. own_host) marks unauthenticated sources that are the domain's own
    servers; without it, every source passing nothing counts as spoofing."""
    root = _parse(_decompress(data))
    meta, pol = root.find("report_metadata"), root.find("policy_published")
    sources: dict[str, dict] = {}
    raw_pass_on_fail: set[str] = set()
    seen: dict[str, set] = {}  # per source: identifiers/auth results already listed (O(1) de-dup)

    for rec in root.findall("record"):
        row = rec.find("row")
        ip = _text(row, "source_ip") or "unknown"
        count = _int(row, "count") or 0
        dkim_ok = _text(row, "policy_evaluated/dkim") == "pass"
        spf_ok = _text(row, "policy_evaluated/spf") == "pass"
        s = sources.setdefault(ip, {
            "source_ip": ip, "count": 0, "spf_aligned_pass": 0, "dkim_aligned_pass": 0,
            "dmarc_pass": 0, "dmarc_fail": 0, "header_from": [], "envelope_from": [],
            "auth_results": {"dkim": [], "spf": []},
        })
        s["count"] += count
        s["spf_aligned_pass"] += count if spf_ok else 0
        s["dkim_aligned_pass"] += count if dkim_ok else 0
        # RFC 7489 §4.2: DMARC passes when either aligned identifier passes
        s["dmarc_pass" if dkim_ok or spf_ok else "dmarc_fail"] += count
        sn = seen.setdefault(ip, set())
        for key in ("header_from", "envelope_from"):
            v = _text(rec, f"identifiers/{key}")
            if v and (key, v) not in sn:
                sn.add((key, v))
                s[key].append(v)
        auth = rec.find("auth_results")
        results = []
        for kind, fields in (("dkim", ("domain", "result", "selector")), ("spf", ("domain", "result"))):
            for el in auth.findall(kind) if auth is not None else []:
                r = {f: _text(el, f) for f in fields}
                results.append(r)
                k = (kind, *r.values())
                if k not in sn:
                    sn.add(k)
                    s["auth_results"][kind].append(r)
        if not (dkim_ok or spf_ok) and any(r["result"] == "pass" for r in results):
            raw_pass_on_fail.add(ip)

    total = sum(s["count"] for s in sources.values())
    passed = sum(s["dmarc_pass"] for s in sources.values())
    ordered = sorted(sources.values(), key=lambda s: -s["count"])
    # p=reject is meant to stop unauthenticated senders, so only a source that is likely yours (a
    # misaligned service, or a host whose confirmed reverse DNS is yours) blocks readiness; spoofers
    # are listed as what enforcement stops
    report_domain = _text(pol, "domain")
    blocked, spoofing, checks = [], [], 0
    for s in ordered:
        if not s["dmarc_fail"]:
            s.update(classification="pass", explanation="Passes DMARC: aligned SPF or DKIM.", fix=None)
            continue
        if s["source_ip"] in raw_pass_on_fail:
            cls = "misaligned"
        elif is_own and checks < MAX_OWNER_CHECKS and (checks := checks + 1) and is_own(s["source_ip"], report_domain):
            cls = "yours_unauthenticated"
        else:
            cls = "unauthenticated"
        s.update(classification=cls, explanation=FIXES[cls][0], fix=FIXES[cls][1])
        if s["dmarc_fail"] >= total * TRIVIAL_SHARE:
            (spoofing if cls == "unauthenticated" else blocked).append(s["source_ip"])

    failing = sum(1 for s in ordered if s["dmarc_fail"])
    if not total:
        summary = "No messages in this report, so it shows nothing about readiness."
    elif blocked:
        summary = (f"Not ready in this report: {len(blocked)} likely legitimate source{'s' if len(blocked) != 1 else ''} "
                   "would be blocked by p=reject. Set those senders up first.")
    else:
        summary = ("Ready for p=reject in this report: every likely legitimate source passes DMARC"
                   + (f", and p=reject would stop {len(spoofing)} unauthenticated source{'s' if len(spoofing) != 1 else ''}. "
                      if spoofing else ". ")
                   + "Unauthenticated sources should be ones you don't recognise. One report covers one provider "
                   "and one period, so confirm across several before enforcing.")

    return {
        "metadata": {
            "org_name": _text(meta, "org_name"),
            "email": _text(meta, "email"),
            "report_id": _text(meta, "report_id"),
            "begin": _int(meta, "date_range/begin"),
            "end": _int(meta, "date_range/end"),
        },
        "policy": {
            "domain": _text(pol, "domain"),
            "adkim": _text(pol, "adkim"),
            "aspf": _text(pol, "aspf"),
            "p": _text(pol, "p"),
            "sp": _text(pol, "sp"),
            "pct": _int(pol, "pct"),
        },
        "total_messages": total,
        "dmarc_pass": passed,
        "dmarc_pass_rate": round(passed / total * 100, 1) if total else 0.0,
        "failing_sources": failing,
        "sources": ordered,
        "readiness": {"ready": bool(total) and not blocked, "blocked": blocked, "spoofing_stopped": spoofing, "summary": summary},
    }
