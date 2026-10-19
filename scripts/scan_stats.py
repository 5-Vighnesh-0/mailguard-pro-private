"""
scan_stats.py — The numbers for the "State of email security" write-up (task 6), from a bulk scan.

Usage:
    venv/bin/python scripts/scan_stats.py data/scan-10k.jsonl data/top-10k.csv > data/scan-stats.md

Every figure in the write-up comes from this output, so it can be re-run on a new scan.
"Mail domains" are the ones with a real MX (not null MX): the domains people actually email.
"""

import collections
import json
import sys
from pathlib import Path


def pct(n, of):
    return f"{100 * n / of:.1f}%" if of else "–"


def enforced(r):
    d = r["dmarc"]
    return d["exists"] and d["p"] in ("quarantine", "reject") and (d["pct"] in (None, 100))


def facts(r):
    s, k, d, m = r["spf"], r["dkim"], r["dmarc"], r["mx"]
    spf_ok = s["exists"] and not s["permerror"]
    extra = {} if "mta_sts" not in r else {  # scans from before the 1M run don't have these
        "MTA-STS published": r["mta_sts"]["exists"],
        "MTA-STS enforced (mode=enforce)": r["mta_sts"]["mode"] == "enforce",
        "TLS-RPT published": r["tls_rpt"]["exists"],
        "DNSSEC signed and validating": r["dnssec"]["validation"] == "secure",
        "BIMI published": r["bimi"]["exists"],
        "BIMI with a mark certificate link (a=, not verified)": r["bimi"]["vmc"],
    }
    return extra | {
        "No SPF record": not s["exists"],
        "SPF broken (PermError)": bool(s["exists"] and s["permerror"]),
        "SPF over the 10-lookup limit": bool(s["over_limit"]),
        "SPF ends in -all (hard fail)": s["exists"] and s["all"] == "-",
        "SPF ends in ~all (soft fail)": s["exists"] and s["all"] == "~",
        "SPF ends in ?all / +all / nothing": s["exists"] and s["all"] not in ("-", "~"),
        "No DMARC record": not d["exists"],
        "DMARC p=none (monitoring only)": d["exists"] and d["p"] == "none",
        "DMARC p=quarantine": d["exists"] and d["p"] == "quarantine",
        "DMARC p=reject": d["exists"] and d["p"] == "reject",
        "DMARC enforced on all mail (quarantine/reject, pct=100)": enforced(r),
        "DMARC asks for reports (rua)": d["exists"] and d["rua"],
        "DKIM key found and verified": k["exists"],
        "DKIM keys exist, selector not guessable": not k["exists"] and k["zone"] == "present" and not k["revoked_only"],
        "Only revoked DKIM keys found": k["revoked_only"] and not k["exists"],
        "DKIM key under 2048 bits": bool(k["exists"] and k["key_bits"] and k["key_bits"] < 2048),
        "Only one MX host": m["exists"] and m["servers"] == 1,
        "Fully protected (valid SPF + verified DKIM + enforced DMARC)": spf_ok and k["exists"] and enforced(r),
        "Spoofable: no enforced DMARC": not enforced(r),
    }


def table(groups):
    names = list(groups)
    lines = ["| | " + " | ".join(f"{n} (n={len(groups[n]):,})" for n in names) + " |", "|---|" + "---|" * len(names)]
    keys = list(facts(next(iter(next(iter(groups.values()))))))
    counted = {n: collections.Counter(k for r in rows for k, v in facts(r).items() if v) for n, rows in groups.items()}
    for key in keys:
        lines.append(f"| {key} | " + " | ".join(pct(counted[n][key], len(groups[n])) for n in names) + " |")
    return "\n".join(lines)


def main(scan, ranks_csv):
    rank = {}
    for line in Path(ranks_csv).read_text().splitlines():
        if "," in line:
            r, d = line.split(",", 1)
            rank[d.strip().lower()] = int(r)
    rows = [json.loads(line) for line in Path(scan).read_text().splitlines()]
    ok = [r for r in rows if r.get("ok")]
    mail = [r for r in ok if r["mx"]["exists"] and not r["mx"]["null_mx"]]
    print(f"# Scan stats\n\n{len(rows):,} domains scanned, {len(ok):,} answered, {len(mail):,} receive mail.\n")

    print("## Everything, all answered vs mail domains\n")
    print(table({"All answered": ok, "Mail domains": mail}))

    print("\n## Mail domains by popularity (Tranco rank)\n")
    bounds = [(100, "Top 100"), (1000, "101–1,000"), (10_000, "1,001–10,000"), (100_000, "10,001–100,000"), (10**6, "100,001–1,000,000")]
    tiers = {}
    for r in mail:
        n = rank.get(r["domain"], 10**9)
        tiers.setdefault(next((name for top, name in bounds if n <= top), "Unranked"), []).append(r)
    tiers = {name: tiers[name] for _, name in bounds + [(0, "Unranked")] if name in tiers}  # keep rank order
    print(table(tiers))

    print("\n## Grades\n\n| Grade | All answered | Mail domains |\n|---|---|---|")
    ga, gm = collections.Counter(r["grade"] for r in ok), collections.Counter(r["grade"] for r in mail)
    for g in sorted(set(ga)):
        print(f"| {g} | {ga[g]:,} ({pct(ga[g], len(ok))}) | {gm[g]:,} ({pct(gm[g], len(mail))}) |")

    print("\n## Senders behind the mail domains (from SPF includes and MX)\n\n| Sender | Domains |\n|---|---|")
    for name, n in collections.Counter(p for r in mail for p in r["dkim"]["providers"]).most_common(15):
        print(f"| {name} | {n:,} ({pct(n, len(mail))}) |")

    print("\n## Odd records seen\n")
    odd = collections.Counter(r["dmarc"]["p"] for r in ok if r["dmarc"]["exists"] and r["dmarc"]["p"] not in ("none", "quarantine", "reject"))
    print(f"- DMARC policies that aren't none/quarantine/reject: {dict(odd)}")
    issues = collections.Counter(i for r in ok for i in r["issues"])
    for i in ("multiple_spf_records", "include_without_spf", "unknown_mechanism", "multiple_dmarc_records", "null_mx"):
        print(f"- {i}: {issues[i]:,}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
