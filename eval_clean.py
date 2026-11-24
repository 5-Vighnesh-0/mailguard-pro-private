"""False alarms: more clean controls, plus a real-world estimate.

Answers the Presentation 3 feedback that ten clean controls are too few (0/10 still allows a true
false-positive rate of about 31%).

1. Synthetic: 40 further correctly configured domains, frozen before the first run. Each one is
   valid under the RFCs but unusual (macros, redirects, extra tags, large or Ed25519 keys, many or
   IPv6-only mail servers), the kind of record a careless checker flags. Same zone, same rule as
   eval_labeled.py: any MailGuard finding of medium or higher severity, or any checkdmarc error or
   warning, is a false positive.
2. Real world: from eval_realworld.json, the domains whose SPF checkdmarc rated valid, and how many
   of them MailGuard called invalid. checkdmarc is the reference here, not ground truth.

    venv/bin/python eval_clean.py        # -> eval_clean.json
"""
import json
import math

from eval_holdout import ED25519
from eval_labeled import CLEAN, K2048, rsa_pub, run, set_txt
from eval_holdout import CLEAN as HOLDOUT_CLEAN

K3072, K4096 = rsa_pub(3072), rsa_pub(4096)


def spf(z, d, rec):
    set_txt(z, d, rec)


def dmarc(z, d, rec):
    set_txt(z, f"_dmarc.{d}", rec)


def dkim(z, d, rec, sel="selector1"):
    set_txt(z, f"{sel}._domainkey.{d}", rec)


def host(z, name, ip, ptr=True):
    z.setdefault(name, {})["A"] = [ip]
    if ptr:
        z.setdefault(".".join(reversed(ip.split("."))) + ".in-addr.arpa", {})["PTR"] = [name + "."]


EXTRA = [
    # SPF
    ("spf_several_ip4_ranges", lambda z, d: spf(z, d, "v=spf1 ip4:192.0.2.0/24 ip4:198.51.100.0/24 ip4:203.0.113.10 -all")),
    ("spf_ip6_only", lambda z, d: spf(z, d, "v=spf1 ip6:2001:db8::/32 ip6:2001:db8:1::1 -all")),
    ("spf_two_includes", lambda z, d: (spf(z, d, f"v=spf1 include:a.{d} include:b.{d} -all"),
                                       set_txt(z, f"a.{d}", "v=spf1 ip4:198.51.100.0/24 -all"), set_txt(z, f"b.{d}", "v=spf1 ip4:203.0.113.0/24 -all"))),
    ("spf_a_mechanism", lambda z, d: spf(z, d, "v=spf1 a ip4:192.0.2.0/24 -all")),
    ("spf_mx_mechanism", lambda z, d: spf(z, d, "v=spf1 mx -all")),
    ("spf_a_with_host", lambda z, d: (spf(z, d, f"v=spf1 a:out.{d} -all"), host(z, f"out.{d}", "192.0.2.30"))),
    ("spf_redirect_two_levels", lambda z, d: (spf(z, d, f"v=spf1 redirect=_s1.{d}"), set_txt(z, f"_s1.{d}", f"v=spf1 redirect=_s2.{d}"),
                                              set_txt(z, f"_s2.{d}", "v=spf1 ip4:192.0.2.0/24 -all"))),
    ("spf_exp_modifier", lambda z, d: (spf(z, d, f"v=spf1 ip4:192.0.2.0/24 -all exp=explain.{d}"), set_txt(z, f"explain.{d}", "Not authorized: %{i}"))),
    ("spf_extra_spaces", lambda z, d: spf(z, d, "v=spf1  ip4:192.0.2.0/24   -all")),
    ("spf_single_host_32", lambda z, d: spf(z, d, "v=spf1 ip4:192.0.2.10/32 ip4:192.0.2.11/32 -all")),
    ("spf_ip4_slash16", lambda z, d: spf(z, d, "v=spf1 ip4:198.18.0.0/16 -all")),
    ("spf_with_other_txt", lambda z, d: set_txt(z, d, "google-site-verification=abc123", "v=spf1 ip4:192.0.2.0/24 -all", "MS=ms12345678")),
    ("spf_split_strings", lambda z, d: z[d].update(TXT=['"v=spf1 ip4:192.0.2.0/24 " "ip4:198.51.100.0/24 -all"'])),
    ("spf_softfail_mechanism", lambda z, d: spf(z, d, "v=spf1 ip4:192.0.2.0/24 ~ip4:198.51.100.0/24 -all")),
    ("spf_exists_domain_macro", lambda z, d: spf(z, d, "v=spf1 exists:%{i}.%{d}._spf.example.net ip4:192.0.2.0/24 -all")),
    # DMARC
    ("dmarc_sp_quarantine", lambda z, d: dmarc(z, d, f"v=DMARC1; p=reject; sp=quarantine; rua=mailto:dmarc@{d}")),
    ("dmarc_strict_dkim_relaxed_spf", lambda z, d: dmarc(z, d, f"v=DMARC1; p=reject; adkim=s; aspf=r; rua=mailto:dmarc@{d}")),
    ("dmarc_report_interval", lambda z, d: dmarc(z, d, f"v=DMARC1; p=reject; ri=3600; rua=mailto:dmarc@{d}")),
    ("dmarc_report_format", lambda z, d: dmarc(z, d, f"v=DMARC1; p=reject; rf=afrf; rua=mailto:dmarc@{d}")),
    ("dmarc_two_rua", lambda z, d: dmarc(z, d, f"v=DMARC1; p=reject; rua=mailto:dmarc@{d},mailto:reports@{d}")),
    ("dmarc_rua_size_limit", lambda z, d: dmarc(z, d, f"v=DMARC1; p=reject; rua=mailto:dmarc@{d}!10m")),
    ("dmarc_np_tag", lambda z, d: dmarc(z, d, f"v=DMARC1; p=reject; np=reject; rua=mailto:dmarc@{d}")),
    ("dmarc_uppercase_value", lambda z, d: dmarc(z, d, f"v=DMARC1; p=Reject; rua=mailto:dmarc@{d}")),
    ("dmarc_rua_and_ruf", lambda z, d: dmarc(z, d, f"v=DMARC1; p=reject; rua=mailto:dmarc@{d}; ruf=mailto:forensic@{d}; fo=0")),
    ("dmarc_trailing_semicolon", lambda z, d: dmarc(z, d, f"v=DMARC1; p=reject; rua=mailto:dmarc@{d};  ")),
    ("dmarc_pct_100_explicit", lambda z, d: dmarc(z, d, f"v=DMARC1; p=reject; pct=100; rua=mailto:dmarc@{d}")),
    # DKIM
    ("dkim_rsa_4096", lambda z, d: dkim(z, d, f"v=DKIM1; k=rsa; p={K4096}")),
    ("dkim_rsa_3072", lambda z, d: dkim(z, d, f"v=DKIM1; k=rsa; p={K3072}")),
    ("dkim_hash_sha256", lambda z, d: dkim(z, d, f"v=DKIM1; k=rsa; h=sha256; p={K2048}")),
    ("dkim_service_email", lambda z, d: dkim(z, d, f"v=DKIM1; k=rsa; s=email; p={K2048}")),
    ("dkim_default_selector", lambda z, d: (z.pop(f"selector1._domainkey.{d}"), dkim(z, d, f"v=DKIM1; k=rsa; p={K2048}", "default"))),
    ("dkim_rsa_and_ed25519", lambda z, d: dkim(z, d, f"v=DKIM1; k=ed25519; p={ED25519}", "s2")),
    ("dkim_notes_tag", lambda z, d: dkim(z, d, f"v=DKIM1; k=rsa; n=rotated-2026; p={K2048}")),
    ("dkim_no_version_tag", lambda z, d: dkim(z, d, f"k=rsa; p={K2048}")),
    # MX
    ("mx_four_hosts", lambda z, d: (z[d].update(MX=[f"{10 * i} mx{i}.{d}." for i in range(1, 5)]),
                                    host(z, f"mx3.{d}", "192.0.2.12"), host(z, f"mx4.{d}", "192.0.2.13"))),
    ("mx_at_provider", lambda z, d: (z[d].update(MX=["10 in1.mailhost.example.net.", "20 in2.mailhost.example.net."]),
                                     host(z, "in1.mailhost.example.net", "198.51.100.21"), host(z, "in2.mailhost.example.net", "198.51.100.22"))),
    ("mx_priority_zero", lambda z, d: z[d].update(MX=[f"0 mx1.{d}.", f"10 mx2.{d}."])),
    ("mx_ipv6_and_ipv4", lambda z, d: (z[f"mx1.{d}"].update(AAAA=["2001:db8::10"]), z[f"mx2.{d}"].update(AAAA=["2001:db8::11"]))),
    ("mx_same_name_different_case", lambda z, d: z[d].update(MX=[f"10 MX1.{d.upper()}.", f"20 mx2.{d}."])),
    ("all_strict_everything", lambda z, d: (spf(z, d, "v=spf1 ip4:192.0.2.0/24 -all"),
                                            dmarc(z, d, f"v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s; pct=100; rua=mailto:dmarc@{d}"))),
]


def upper95(fp: int, n: int) -> float:
    """Two-sided 95% Clopper-Pearson upper bound on a rate with fp events in n trials:
    the rate p at which seeing fp or fewer has probability 2.5% (found by bisection)."""
    if fp >= n:
        return 1.0
    lo, hi = fp / n, 1.0
    for _ in range(60):
        p = (lo + hi) / 2
        cdf = sum(math.comb(n, k) * p ** k * (1 - p) ** (n - k) for k in range(fp + 1))
        lo, hi = (p, hi) if cdf > 0.025 else (lo, p)
    return lo


def real_world():
    rows = json.load(open("eval_realworld.json"))["rows"]
    usable = [r for r in rows if "error" not in r and "spf" not in r["timed_out"] and r["reference"]["spf"] and r["reference"]["spf_valid"]]
    flagged = [r["domain"] for r in usable if not r["ours"]["spf_valid"]]
    return {"checkdmarc_rated_valid": len(usable), "mailguard_called_invalid": len(flagged), "domains": flagged,
            "rate_pct": round(100 * len(flagged) / len(usable), 1), "upper95_pct": round(100 * upper95(len(flagged), len(usable)), 1)}


if __name__ == "__main__":
    rows = run([], EXTRA, {})
    fp_mg = [r["label"] for r in rows if r["mailguard_fp"]]
    fp_cd = [r["label"] for r in rows if r["checkdmarc_fp"]]
    n_all = len(EXTRA) + len(HOLDOUT_CLEAN)
    fp_all = len(fp_mg)  # the 10 holdout clean controls had 0 false positives for both tools
    summary = {
        "extra_clean_controls": len(EXTRA),
        "mailguard_false_positives": fp_mg,
        "checkdmarc_false_positives": fp_cd,
        "holdout_plus_extra": {"n": n_all, "mailguard_fp": fp_all, "mailguard_upper95_pct": round(100 * upper95(fp_all, n_all), 1),
                               "checkdmarc_fp": len(fp_cd), "checkdmarc_upper95_pct": round(100 * upper95(len(fp_cd), n_all), 1)},
        "development_clean_controls": len(CLEAN),
        "real_world": real_world(),
    }
    for r in rows:
        print(f'{r["label"]:32s} MG fp={r["mailguard_fp"]!s:5s} CD fp={r["checkdmarc_fp"]!s:5s}'
              + (f'  MG:{[v for v in r["mailguard"].values() if v]}' if r["mailguard_fp"] else "")
              + (f'  CD:{[v for v in r["checkdmarc"].values() if v]}' if r["checkdmarc_fp"] else ""))
    print(json.dumps(summary, indent=2))
    json.dump({"summary": summary, "rows": rows}, open("eval_clean.json", "w"), indent=2)
