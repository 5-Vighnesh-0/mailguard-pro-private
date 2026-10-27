"""Labeled misconfiguration test set: MailGuard vs checkdmarc on the same zone.

Every test domain is a clean baseline with exactly one injected fault (or no
fault, for the clean controls). Both tools read the same synthetic DNS zone:
dns.resolver.Resolver.resolve is patched, so the run is offline and
reproducible.

Detection rule (identical for both tools): a case counts as detected when the
tool reports any finding on the affected record (SPF, DKIM, DMARC or MX).
On clean controls any finding at all is a false positive. MailGuard findings
of severity "low"/"info" are advisory notes and are not counted; checkdmarc
errors and warnings both count. checkdmarc has no DKIM check, so DKIM cases
are "not covered" for it.

    venv/bin/python eval_labeled.py       # -> eval_labeled.json
"""
import base64
import json
import sys

import re

import dns.exception
import dns.message
import dns.name
import dns.rdataclass
import dns.rdatatype
import dns.resolver
import dns.rrset
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

import checkdmarc
from checkdmarc import utils as cd_utils
from email_checker.cache import dns_cache
from email_checker.dkim_analyzer import analyze_dkim
from email_checker.dmarc_analyzer import analyze_dmarc
from email_checker.errors import MailGuardError
from email_checker.mx_analyzer import analyze_mx
from email_checker.spf_analyzer import analyze_spf


def rsa_pub(bits: int) -> str:
    key = rsa.generate_private_key(public_exponent=65537, key_size=bits)
    der = key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    return base64.b64encode(der).decode()


K2048, K1024 = rsa_pub(2048), rsa_pub(1024)
# cryptography refuses to generate keys under 1024 bits; this is a real 512-bit
# RSA public key (SubjectPublicKeyInfo DER) for the weak-key case.
K512 = ("MFwwDQYJKoZIhvcNAQEBBQADSwAwSAJBAMtEgCrsxNHdjZwS8V5UeIJZqvuhScFW"
        "6dV0Q9bd6aRg8JqvzbV+ASnc8hPIFxGnr8kQQxXnKAFbsYTwIfA4zSMCAwEAAQ==")


def baseline(d: str) -> dict:
    """A correctly configured domain: SPF -all, DMARC p=reject with reports,
    a 2048-bit DKIM key under a common selector, two resolvable MX hosts."""
    return {
        d: {"TXT": ['"v=spf1 ip4:192.0.2.0/24 -all"'], "MX": [f"10 mx1.{d}.", f"20 mx2.{d}."], "A": ["192.0.2.1"]},
        f"_dmarc.{d}": {"TXT": [f'"v=DMARC1; p=reject; rua=mailto:dmarc@{d}"']},
        f"selector1._domainkey.{d}": {"TXT": [txt(f"v=DKIM1; k=rsa; p={K2048}")]},
        f"mx1.{d}": {"A": ["192.0.2.10"]},
        f"mx2.{d}": {"A": ["192.0.2.11"]},
        # Reverse DNS for the mail servers, as a well-run domain has
        "10.2.0.192.in-addr.arpa": {"PTR": [f"mx1.{d}."]},
        "11.2.0.192.in-addr.arpa": {"PTR": [f"mx2.{d}."]},
    }


def txt(value: str) -> str:
    """TXT rdata text, split into 255-byte strings like a real zone file."""
    return " ".join(f'"{value[i:i + 255]}"' for i in range(0, len(value), 255))


def set_txt(z, name, *values):
    z.setdefault(name, {})["TXT"] = [txt(v) for v in values]


def drop(z, name, rtype=None):
    if rtype:
        z[name].pop(rtype, None)
    else:
        z.pop(name, None)


# (label, category, record, mutate(zone, domain))
CASES = [
    # SPF errors: the record breaks evaluation (RFC 7208 PermError or no policy)
    ("spf_missing", "error", "spf", lambda z, d: drop(z, d, "TXT")),
    ("spf_duplicate_records", "error", "spf", lambda z, d: set_txt(z, d, "v=spf1 ip4:192.0.2.0/24 -all", "v=spf1 ip4:198.51.100.0/24 -all")),
    ("spf_over_10_lookups", "error", "spf", lambda z, d: (
        set_txt(z, d, "v=spf1 " + " ".join(f"include:i{n}.{d}" for n in range(11)) + " -all"),
        [set_txt(z, f"i{n}.{d}", f"v=spf1 ip4:198.51.100.{n}/32 -all") for n in range(11)])),
    ("spf_include_without_spf", "error", "spf", lambda z, d: (
        set_txt(z, d, f"v=spf1 include:nospf.{d} -all"), z.setdefault(f"nospf.{d}", {"A": ["192.0.2.50"]}))),
    ("spf_void_lookups", "error", "spf", lambda z, d: set_txt(z, d, "v=spf1 " + " ".join(f"a:void{n}.{d}" for n in range(3)) + " -all")),
    ("spf_invalid_ip", "error", "spf", lambda z, d: set_txt(z, d, "v=spf1 ip4:999.1.1.1 -all")),
    ("spf_unknown_mechanism", "error", "spf", lambda z, d: set_txt(z, d, "v=spf1 ip4:192.0.2.0/24 foo:bar -all")),
    ("spf_plus_all", "error", "spf", lambda z, d: set_txt(z, d, "v=spf1 ip4:192.0.2.0/24 +all")),
    # SPF weaknesses: valid, but weak or deprecated
    ("spf_no_all", "weakness", "spf", lambda z, d: set_txt(z, d, "v=spf1 ip4:192.0.2.0/24")),
    ("spf_neutral_all", "weakness", "spf", lambda z, d: set_txt(z, d, "v=spf1 ip4:192.0.2.0/24 ?all")),
    ("spf_ptr_mechanism", "weakness", "spf", lambda z, d: set_txt(z, d, "v=spf1 ptr -all")),
    # DMARC errors: malformed or missing policy (RFC 7489)
    ("dmarc_missing", "error", "dmarc", lambda z, d: drop(z, f"_dmarc.{d}")),
    ("dmarc_duplicate_records", "error", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", "v=DMARC1; p=reject", "v=DMARC1; p=none")),
    ("dmarc_invalid_policy", "error", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=rejct; rua=mailto:dmarc@{d}")),
    ("dmarc_missing_policy_tag", "error", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; rua=mailto:dmarc@{d}")),
    ("dmarc_bad_version", "error", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC2; p=reject; rua=mailto:dmarc@{d}")),
    ("dmarc_invalid_pct", "error", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=reject; pct=150; rua=mailto:dmarc@{d}")),
    ("dmarc_invalid_rua_uri", "error", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=reject; rua=dmarc@{d}")),
    ("dmarc_invalid_sp", "error", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=reject; sp=maybe; rua=mailto:dmarc@{d}")),
    ("dmarc_unauthorized_external_rua", "error", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", "v=DMARC1; p=reject; rua=mailto:r@reports.example.net")),
    # DMARC weaknesses
    ("dmarc_p_none", "weakness", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=none; rua=mailto:dmarc@{d}")),
    ("dmarc_partial_pct", "weakness", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=reject; pct=50; rua=mailto:dmarc@{d}")),
    ("dmarc_no_reporting", "weakness", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", "v=DMARC1; p=reject")),
    ("dmarc_weak_subdomain_policy", "weakness", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=reject; sp=none; rua=mailto:dmarc@{d}")),
    # DKIM errors
    ("dkim_missing", "error", "dkim", lambda z, d: drop(z, f"selector1._domainkey.{d}")),
    ("dkim_revoked_only", "error", "dkim", lambda z, d: set_txt(z, f"selector1._domainkey.{d}", "v=DKIM1; k=rsa; p=")),
    ("dkim_invalid_key", "error", "dkim", lambda z, d: set_txt(z, f"selector1._domainkey.{d}", "v=DKIM1; k=rsa; p=not-base64!!")),
    ("dkim_bad_version", "error", "dkim", lambda z, d: set_txt(z, f"selector1._domainkey.{d}", f"v=DKIM2; k=rsa; p={K2048}")),
    ("dkim_512_bit_key", "error", "dkim", lambda z, d: set_txt(z, f"selector1._domainkey.{d}", f"v=DKIM1; k=rsa; p={K512}")),
    # DKIM weaknesses
    ("dkim_1024_bit_key", "weakness", "dkim", lambda z, d: set_txt(z, f"selector1._domainkey.{d}", f"v=DKIM1; k=rsa; p={K1024}")),
    ("dkim_testing_mode", "weakness", "dkim", lambda z, d: set_txt(z, f"selector1._domainkey.{d}", f"v=DKIM1; k=rsa; t=y; p={K2048}")),
    ("dkim_sha1_only", "weakness", "dkim", lambda z, d: set_txt(z, f"selector1._domainkey.{d}", f"v=DKIM1; k=rsa; h=sha1; p={K2048}")),
    # MX errors
    ("mx_missing", "error", "mx", lambda z, d: drop(z, d, "MX")),
    ("mx_target_unresolvable", "error", "mx", lambda z, d: (z[d].update(MX=[f"10 ghost.{d}.", f"20 ghost2.{d}."]))),
    # MX weakness
    ("mx_single_host", "weakness", "mx", lambda z, d: z[d].update(MX=[f"10 mx1.{d}."])),
]

# The MailGuard issue each injected fault should raise: "detected" only says the tool flagged the
# record; "exact" says it named the injected fault. checkdmarc reports free text, so it gets "detected" only.
EXPECT = {
    "spf_missing": "no_spf_record", "spf_duplicate_records": "multiple_spf_records", "spf_over_10_lookups": "too_many_lookups",
    "spf_include_without_spf": "include_without_spf", "spf_void_lookups": "too_many_void_lookups", "spf_invalid_ip": "invalid_ip",
    "spf_unknown_mechanism": "unknown_mechanism", "spf_plus_all": "permissive_all", "spf_no_all": "no_all_mechanism",
    "spf_neutral_all": "neutral_all", "spf_ptr_mechanism": "deprecated_ptr",
    "dmarc_missing": "no_dmarc_record", "dmarc_duplicate_records": "multiple_dmarc_records", "dmarc_invalid_policy": "invalid_policy",
    "dmarc_missing_policy_tag": "missing_policy", "dmarc_bad_version": "no_dmarc_record", "dmarc_invalid_pct": "invalid_pct",
    "dmarc_invalid_rua_uri": "invalid_rua", "dmarc_invalid_sp": "invalid_subdomain_policy",
    "dmarc_unauthorized_external_rua": "unauthorized_external_rua", "dmarc_p_none": "monitoring_only",
    "dmarc_partial_pct": "partial_enforcement", "dmarc_no_reporting": "no_reporting", "dmarc_weak_subdomain_policy": "weak_subdomain_policy",
    "dkim_missing": "no_dkim_record", "dkim_revoked_only": "only_revoked_dkim", "dkim_invalid_key": "invalid_key",
    "dkim_bad_version": "invalid_dkim_version", "dkim_512_bit_key": "weak_key_critical", "dkim_1024_bit_key": "weak_key",
    "dkim_testing_mode": "testing_mode", "dkim_sha1_only": "weak_hash",
    "mx_missing": "no_mx_record", "mx_target_unresolvable": "unreachable_mx", "mx_single_host": "single_mx",
}

CLEAN = [
    ("clean_baseline", lambda z, d: None),
    ("clean_google_selector", lambda z, d: (drop(z, f"selector1._domainkey.{d}"), set_txt(z, f"google._domainkey.{d}", f"v=DKIM1; k=rsa; p={K2048}"))),
    ("clean_includes_within_limit", lambda z, d: (
        set_txt(z, d, "v=spf1 " + " ".join(f"include:i{n}.{d}" for n in range(5)) + " -all"),
        [set_txt(z, f"i{n}.{d}", f"v=spf1 ip4:198.51.100.{n}/32 -all") for n in range(5)])),
    ("clean_quarantine_full_pct", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s; rua=mailto:dmarc@{d}")),
    ("clean_three_mx", lambda z, d: (z[d].update(MX=[f"10 mx1.{d}.", f"20 mx2.{d}.", f"30 mx3.{d}."]), z.setdefault(f"mx3.{d}", {"A": ["192.0.2.12"]}),
                                   z.setdefault("12.2.0.192.in-addr.arpa", {"PTR": [f"mx3.{d}."]}))),
    ("clean_authorized_external_rua", lambda z, d: (
        set_txt(z, f"_dmarc.{d}", "v=DMARC1; p=reject; rua=mailto:r@reports.example.net"),
        set_txt(z, f"{d}._report._dmarc.reports.example.net", "v=DMARC1"),
        z.setdefault("reports.example.net", {}).update(MX=["10 mx.reports.example.net."]),
        z.setdefault("mx.reports.example.net", {"A": ["192.0.2.80"]}))),
    ("clean_two_selectors", lambda z, d: set_txt(z, f"s1._domainkey.{d}", f"v=DKIM1; k=rsa; p={K2048}")),
    ("clean_ipv6_spf", lambda z, d: set_txt(z, d, "v=spf1 ip4:192.0.2.0/24 ip6:2001:db8::/32 -all")),
]

ZONE: dict = {}


def fake_resolve(self, qname, rdtype="A", rdclass="IN", tcp=False, source=None, raise_on_no_answer=True, *args, **kwargs):
    name = str(qname).rstrip(".").lower()
    rtype = rdtype if isinstance(rdtype, str) else dns.rdatatype.to_text(rdtype)
    qn = dns.name.from_text(name)
    if name not in ZONE:
        # A parent of an existing name is an empty non-terminal: NOERROR, no data
        if not any(k.endswith("." + name) for k in ZONE):
            raise dns.resolver.NXDOMAIN(qnames=[qn])
        records = []
    else:
        records = ZONE[name].get(rtype, [])
    if records == "TIMEOUT":  # a lookup that never answers
        raise dns.exception.Timeout()
    if records == "SERVFAIL":
        raise dns.resolver.NoNameservers()
    response = dns.message.make_response(dns.message.make_query(qn, rtype))
    if records:
        # Through find_rrset so dnspython's section index sees the records
        rrset = response.find_rrset(response.answer, qn, dns.rdataclass.IN, dns.rdatatype.from_text(rtype), create=True)
        for rd in dns.rrset.from_text_list(qn, 300, "IN", rtype, records):
            rrset.add(rd, 300)
    elif raise_on_no_answer:
        raise dns.resolver.NoAnswer(response=response)
    return dns.resolver.Answer(qn, dns.rdatatype.from_text(rtype), dns.rdataclass.IN, response)



def mailguard(record: str, d: str) -> list:
    try:
        result = {"spf": analyze_spf, "dkim": analyze_dkim, "dmarc": analyze_dmarc, "mx": analyze_mx}[record](d)
    except MailGuardError as e:  # the app shows this check as "timed out / couldn't check", like a raised checkdmarc error
        return [f"lookup_error: {type(e).__name__}"]
    return [f'{i["type"]}' for i in result.get("issues", []) if i.get("severity") not in ("low", "info")]


def checkdmarc_findings(record: str, d: str):
    if record == "dkim":
        return None  # not covered by checkdmarc
    try:
        r = {"spf": checkdmarc.check_spf, "dmarc": checkdmarc.check_dmarc, "mx": checkdmarc.check_mx}[record](d)
    except Exception as e:  # noqa: BLE001 - a raised error is a finding
        return [f"exception: {e}"]
    out = []
    if r.get("error"):
        out.append(f"error: {r['error']}")
    out += [f"warning: {w}" for w in r.get("warnings", [])]
    return out


MISSING_RE = re.compile(r"does not (have|exist)|not found|no \w+ record|missing", re.I)


def run(cases=None, clean=None, expect=None):
    real_resolve = dns.resolver.Resolver.resolve
    dns.resolver.Resolver.resolve = fake_resolve
    try:
        return _run(CASES if cases is None else cases, CLEAN if clean is None else clean, EXPECT if expect is None else expect)
    finally:
        dns.resolver.Resolver.resolve = real_resolve


def _run(fault_cases, clean_cases, expect):
    rows = []
    cases = [(lab, cat, rec, fn) for lab, cat, rec, fn in fault_cases] + [(lab, "clean", None, fn) for lab, fn in clean_cases]
    for n, (label, category, record, mutate) in enumerate(cases):
        d = f"case{n:02d}.mglab.test"
        ZONE.clear()
        ZONE.update(baseline(d))
        mutate(ZONE, d)
        dns_cache.clear()
        cd_utils.DNS_CACHE.clear()
        recs = record if isinstance(record, tuple) else (record,)  # a compound fault breaks several records
        records = list(recs) if record else ["spf", "dkim", "dmarc", "mx"]
        mg = {r: mailguard(r, d) for r in records}
        cd = {r: checkdmarc_findings(r, d) for r in records}
        row = {"domain": d, "label": label, "category": category, "record": record, "mailguard": mg, "checkdmarc": cd}
        if category == "clean":
            row["mailguard_fp"] = any(mg.values())
            row["checkdmarc_fp"] = any(v for v in cd.values() if v is not None)
        elif category == "inconclusive":
            # The record can't be judged (lookup failed, or keys under a selector nobody can guess):
            # the right answer is "couldn't tell", wrong is telling the owner the record is missing.
            row["mailguard_claimed_missing"] = any(re.fullmatch(r"no_\w+_record", t) for r in recs for t in mg[r])
            row["checkdmarc_claimed_missing"] = None if any(cd[r] is None for r in recs) else any(
                MISSING_RE.search(t) for r in recs for t in cd[r])
        else:
            row["mailguard_detected"] = all(mg[r] for r in recs)
            row["mailguard_exact"] = (expect[label] in mg[record]) if label in expect else None
            row["checkdmarc_detected"] = None if any(cd[r] is None for r in recs) else all(bool(cd[r]) for r in recs)
        rows.append(row)
    return rows


def summarize(rows):
    def rate(sub, key):
        vals = [r[key] for r in sub if r[key] is not None]
        return {"detected": sum(vals), "of": len(vals), "pct": round(100 * sum(vals) / len(vals), 1) if vals else None}

    out = {}
    cats = sorted({r["category"] for r in rows} - {"clean", "inconclusive"})
    for cat in cats:
        sub = [r for r in rows if r["category"] == cat]
        out[cat] = {"cases": len(sub), "mailguard": rate(sub, "mailguard_detected"), "checkdmarc": rate(sub, "checkdmarc_detected"),
                    "checkdmarc_not_covered": sum(r["checkdmarc_detected"] is None for r in sub)}
    faults = [r for r in rows if r["category"] not in ("clean", "inconclusive")]
    out["all_faults"] = {"cases": len(faults), "mailguard": rate(faults, "mailguard_detected"), "checkdmarc": rate(faults, "checkdmarc_detected")}
    # Same denominator for both tools: only the cases checkdmarc can check. Cases outside its scope
    # (it has no DKIM check) are reported on their own, not counted for or against either tool.
    shared = [r for r in faults if r["checkdmarc_detected"] is not None]
    outside = [r for r in faults if r["checkdmarc_detected"] is None]
    out["same_denominator"] = {
        "cases": len(shared),
        "mailguard": rate(shared, "mailguard_detected"),
        "mailguard_exact_fault": rate(shared, "mailguard_exact"),
        "checkdmarc": rate(shared, "checkdmarc_detected"),
        "by_category": {cat: {"cases": len(sub), "mailguard": rate(sub, "mailguard_detected"), "checkdmarc": rate(sub, "checkdmarc_detected")}
                        for cat in cats for sub in [[r for r in shared if r["category"] == cat]]},
    }
    out["outside_checkdmarc_scope"] = {"cases": len(outside), "records": sorted({str(r["record"]) for r in outside}),
                                       "mailguard": rate(outside, "mailguard_detected"), "mailguard_exact_fault": rate(outside, "mailguard_exact")}
    out["mailguard_exact_fault_all"] = rate(faults, "mailguard_exact")
    clean = [r for r in rows if r["category"] == "clean"]
    out["clean"] = {"cases": len(clean), "mailguard_false_positives": sum(r["mailguard_fp"] for r in clean),
                    "checkdmarc_false_positives": sum(r["checkdmarc_fp"] for r in clean)}
    out["head_to_head"] = {  # shared cases only
        "both": sum(1 for r in shared if r["mailguard_detected"] and r["checkdmarc_detected"]),
        "mailguard_only": sum(1 for r in shared if r["mailguard_detected"] and not r["checkdmarc_detected"]),
        "checkdmarc_only": sum(1 for r in shared if not r["mailguard_detected"] and r["checkdmarc_detected"]),
        "neither": sum(1 for r in shared if not r["mailguard_detected"] and not r["checkdmarc_detected"]),
    }
    return out


if __name__ == "__main__":
    rows = run()
    summary = summarize(rows)
    for r in rows:
        if r["category"] == "clean":
            print(f'{r["label"]:34s} clean      MG fp={r["mailguard_fp"]!s:5s} CD fp={r["checkdmarc_fp"]!s:5s}')
        else:
            cd = "n/a " if r["checkdmarc_detected"] is None else ("HIT " if r["checkdmarc_detected"] else "miss")
            print(f'{r["label"]:34s} {r["category"]:9s}  MG {"HIT " if r["mailguard_detected"] else "miss"}  CD {cd}')
    print(json.dumps(summary, indent=2))
    json.dump({"checkdmarc_version": checkdmarc.__version__, "summary": summary, "rows": rows},
              open("eval_labeled.json", "w"), indent=2)
    sys.exit(0)
