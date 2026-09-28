"""Cross-check live scan findings against an independent reference.

Reference: checkdmarc (SPF, DMARC, MX, DNSSEC, MTA-STS, TLS-RPT, BIMI) plus a
_domainkey existence probe for DKIM (the internet.nl method: NOERROR on the
empty non-terminal means selectors are published under it).

    venv/bin/pip install -r requirements-dev.txt
    venv/bin/python eval_reference.py [domain ...]

Writes eval_reference.json and exits non-zero if any fact disagrees.
"""
import json
import sys
import time

import checkdmarc
import dns.resolver

from app import _assess
from email_checker.real_world_benchmark import TOP_DOMAINS


def domainkey_published(domain: str):
    """True/False, or None when DNS didn't answer (unknown, not absent)."""
    try:
        dns.resolver.resolve(f"_domainkey.{domain}", "TXT")
        return True
    except dns.resolver.NoAnswer:
        return True  # empty non-terminal: selectors exist below it
    except dns.resolver.NXDOMAIN:
        return False
    except (dns.resolver.NoNameservers, dns.resolver.LifetimeTimeout):
        return None


def reference(domain: str) -> dict:
    r = checkdmarc.check_domains([domain])
    spf, dmarc = r.get("spf", {}), r.get("dmarc", {})
    tags = dmarc.get("tags", {})
    return {
        "spf": bool(spf.get("record")),
        "spf_valid": bool(spf.get("valid")),
        "spf_lookups": spf.get("dns_lookups"),
        "spf_all": ((spf.get("parsed") or {}).get("all")),
        "dmarc": bool(dmarc.get("record")),
        "dmarc_policy": (tags.get("p") or {}).get("value"),
        "mx_count": len((r.get("mx") or {}).get("hosts", [])),
        "dnssec": bool(r.get("dnssec")),
        "mtasts": bool((r.get("mta_sts") or {}).get("valid")),
        "tlsrpt": bool((r.get("smtp_tls_reporting") or {}).get("valid")),
        "bimi": bool((r.get("bimi") or {}).get("record")),
        "dkim": domainkey_published(domain),
    }


QUALIFIER = {"-": "fail", "~": "softfail", "?": "neutral", "+": "pass"}


def ours(report: dict) -> dict:
    r = report["results"]
    spf = r["spf"].get("analysis", {})
    return {
        "spf": bool(r["spf"].get("exists")),
        "spf_valid": bool(r["spf"].get("exists")) and not spf.get("permerror"),
        "spf_lookups": spf.get("lookup_count"),
        "spf_all": QUALIFIER.get(spf.get("effective_all"), spf.get("effective_all")),
        "dmarc": bool(r["dmarc"].get("exists")),
        "dmarc_policy": r["dmarc"].get("analysis", {}).get("policy"),
        "mx_count": r["mx"].get("analysis", {}).get("server_count"),
        "dnssec": bool(r["dnssec"].get("exists")),
        "mtasts": bool(r["mtasts"].get("exists")),
        "tlsrpt": bool(r["tlsrpt"].get("exists")),
        "bimi": bool(r["bimi"].get("analysis", {}).get("bimi_enabled")),
        # Keys published, verified or not (selectors can't be enumerated)
        "dkim": bool(r["dkim"].get("exists")) or r["dkim"].get("analysis", {}).get("domainkey_zone") == "present",
    }


def main(domains):
    rows, mismatches = [], 0
    for d in domains:
        t0 = time.time()
        report = _assess(d)
        mine, ref = ours(report), reference(d)
        skipped = {}
        # checkdmarc doesn't follow include:%{d}... so it undercounts those lookups
        if "include:%{" in (report["results"]["spf"].get("raw_record") or ""):
            skipped["spf_lookups"] = "reference does not expand SPF macro includes"
        for field, value in ref.items():
            if value is None:
                skipped[field] = "reference lookup did not complete"
        # A check that timed out is reported as unknown (and left out of the
        # score), so it can't disagree with the reference
        for field in ref:
            component = field.split("_")[0]
            if report["results"].get(component, {}).get("analysis", {}).get("error"):
                skipped[field] = "our check did not complete (DNS timeout)"
        diff = {k: {"ours": mine[k], "reference": ref[k]} for k in ref if mine[k] != ref[k] and k not in skipped}
        mismatches += len(diff)
        rows.append({
            "domain": d,
            "score": report["overall"]["overall_score"],
            "grade": report["overall"]["grade"],
            "components": {k: v["percentage"] for k, v in report["overall"]["components"].items()},
            "ours": mine,
            "reference": ref,
            "diff": diff,
            "skipped": skipped,
        })
        flag = "OK " if not diff else "DIFF"
        print(f"{flag} {d:16s} {report['overall']['overall_score']:3d} {report['overall']['grade']}  "
              + "  ".join(f"{k}: ours={v['ours']} ref={v['reference']}" for k, v in diff.items()), flush=True)
        print(f"     ({time.time() - t0:.1f}s)", flush=True)

    fields = list(rows[0]["reference"]) if rows else []
    agreement = {f: round(100 * sum(f not in r["diff"] for r in rows) / len(rows), 1) for f in fields}
    out = {"generated_at": int(time.time()), "n": len(rows), "mismatches": mismatches, "agreement_pct": agreement, "rows": rows}
    with open("eval_reference.json", "w") as fh:
        json.dump(out, fh, indent=2)
    print("\nAgreement by fact:", json.dumps(agreement))
    return 1 if mismatches else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:] or list(TOP_DOMAINS)))
