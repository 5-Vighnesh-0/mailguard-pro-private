"""Holdout set: faults the tool was never tuned on, frozen before its first run.

Written after the review of the labeled set (eval_labeled.py, where MailGuard went
from 32/35 to 35/35 while we fixed it). None of these cases were used to change
the analyzers, and their results are reported as they come out: no fixing on it.
Same synthetic zone, same detection rule and same denominators as eval_labeled.py.

Categories:
  error, weakness  one injected fault, as in the labeled set
  compound         two faults on two records; detected only when both are flagged
  inconclusive     the record can't be judged (DNS timeout or SERVFAIL, or DKIM keys
                   under a selector nobody can guess); correct is not claiming the
                   record is missing
  clean            no fault; any finding is a false positive

    venv/bin/python eval_holdout.py [out.json]     # -> eval_holdout.json
"""
import base64
import json
import sys

import checkdmarc
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ed25519

from eval_labeled import K1024, K2048, drop, run, set_txt, summarize

ED25519 = base64.b64encode(ed25519.Ed25519PrivateKey.generate().public_key().public_bytes(
    serialization.Encoding.Raw, serialization.PublicFormat.Raw)).decode()


def includes(z, d, n):
    set_txt(z, d, "v=spf1 " + " ".join(f"include:i{k}.{d}" for k in range(n)) + " -all")
    for k in range(n):
        set_txt(z, f"i{k}.{d}", f"v=spf1 ip4:198.51.100.{k}/32 -all")


CASES = [
    # SPF
    ("spf_nested_unknown_mechanism", "error", "spf", lambda z, d: (
        set_txt(z, d, f"v=spf1 include:i0.{d} -all"), set_txt(z, f"i0.{d}", "v=spf1 ip4:198.51.100.0/24 foo:bar -all"))),
    ("spf_missing_space", "error", "spf", lambda z, d: set_txt(z, d, f"v=spf1 ip4:192.0.2.0/24include:_spf.{d} -all")),
    ("spf_include_loop", "error", "spf", lambda z, d: (
        set_txt(z, d, f"v=spf1 include:a.{d} -all"), set_txt(z, f"a.{d}", f"v=spf1 include:{d} -all"))),
    ("spf_empty_ip4", "error", "spf", lambda z, d: set_txt(z, d, "v=spf1 ip4: -all")),
    ("spf_redirect_without_spf", "error", "spf", lambda z, d: (
        set_txt(z, d, f"v=spf1 redirect=_spf.{d}"), z.setdefault(f"_spf.{d}", {"A": ["192.0.2.51"]}))),
    ("spf_ip4_slash1", "weakness", "spf", lambda z, d: set_txt(z, d, "v=spf1 ip4:0.0.0.0/1 -all")),
    # DMARC
    ("dmarc_duplicate_p_tag", "error", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=reject; p=none; rua=mailto:dmarc@{d}")),
    ("dmarc_no_semicolons", "error", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1 p=reject rua=mailto:dmarc@{d}")),
    ("dmarc_rua_without_mailto", "error", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=reject; rua=dmarc@{d}")),
    ("dmarc_invalid_aspf", "error", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=reject; aspf=x; rua=mailto:dmarc@{d}")),
    ("dmarc_invalid_fo", "error", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=reject; fo=9; rua=mailto:dmarc@{d}")),
    ("dmarc_quarantine_pct0", "weakness", "dmarc", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=quarantine; pct=0; rua=mailto:dmarc@{d}")),
    # DKIM
    ("dkim_unknown_key_type", "error", "dkim", lambda z, d: set_txt(z, f"selector1._domainkey.{d}", f"v=DKIM1; k=dsa; p={K2048}")),
    # MX
    ("mx_ip_literal", "error", "mx", lambda z, d: z[d].update(MX=["10 192.0.2.10.", "20 192.0.2.11."])),
    # Two faults at once
    ("compound_spf_no_all_and_dmarc_missing", "compound", ("spf", "dmarc"), lambda z, d: (
        set_txt(z, d, "v=spf1 ip4:192.0.2.0/24"), drop(z, f"_dmarc.{d}"))),
    ("compound_spf_over_limit_and_dkim_1024", "compound", ("spf", "dkim"), lambda z, d: (
        includes(z, d, 11), set_txt(z, f"selector1._domainkey.{d}", f"v=DKIM1; k=rsa; p={K1024}"))),
    ("compound_dmarc_none_and_single_mx", "compound", ("dmarc", "mx"), lambda z, d: (
        set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=none; rua=mailto:dmarc@{d}"), z[d].update(MX=[f"10 mx1.{d}."]))),
    # Can't be judged: must not be reported as missing
    ("timeout_spf", "inconclusive", "spf", lambda z, d: z[d].update(TXT="TIMEOUT")),
    ("servfail_dmarc", "inconclusive", "dmarc", lambda z, d: z[f"_dmarc.{d}"].update(TXT="SERVFAIL")),
    ("timeout_dkim", "inconclusive", "dkim", lambda z, d: z[f"selector1._domainkey.{d}"].update(TXT="TIMEOUT")),
    ("timeout_mx", "inconclusive", "mx", lambda z, d: z[d].update(MX="TIMEOUT")),
    ("dkim_unknown_selector_keys_present", "inconclusive", "dkim", lambda z, d: (
        drop(z, f"selector1._domainkey.{d}"), set_txt(z, f"mg2024q3._domainkey.{d}", f"v=DKIM1; k=rsa; p={K2048}"))),
]

CLEAN = [
    ("clean_split_dmarc_strings", lambda z, d: z[f"_dmarc.{d}"].update(TXT=[f'"v=DMARC1; p=rej" "ect; rua=mailto:dmarc@{d}"'])),
    ("clean_ed25519_dkim", lambda z, d: set_txt(z, f"selector1._domainkey.{d}", f"v=DKIM1; k=ed25519; p={ED25519}")),
    ("clean_spf_redirect", lambda z, d: (set_txt(z, d, f"v=spf1 redirect=_spf.{d}"), set_txt(z, f"_spf.{d}", "v=spf1 ip4:192.0.2.0/24 -all"))),
    ("clean_spf_mixed_case", lambda z, d: set_txt(z, d, "v=spf1 IP4:192.0.2.0/24 -ALL")),
    ("clean_dmarc_no_spaces", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1;p=reject;rua=mailto:dmarc@{d}")),
    ("clean_mx_equal_priority", lambda z, d: z[d].update(MX=[f"10 mx1.{d}.", f"10 mx2.{d}."])),
    ("clean_dmarc_ruf_and_fo", lambda z, d: set_txt(z, f"_dmarc.{d}", f"v=DMARC1; p=reject; rua=mailto:dmarc@{d}; ruf=mailto:dmarc@{d}; fo=1")),
    ("clean_spf_exists_macro", lambda z, d: set_txt(z, d, f"v=spf1 exists:%{{i}}._spf.{d} -all")),
    ("clean_spf_nine_lookups", lambda z, d: includes(z, d, 9)),
    ("clean_dkim_strict_flag", lambda z, d: set_txt(z, f"selector1._domainkey.{d}", f"v=DKIM1; k=rsa; t=s; p={K2048}")),
]


def summarize_holdout(rows):
    out = summarize(rows)
    inc = [r for r in rows if r["category"] == "inconclusive"]
    cd = [r for r in inc if r["checkdmarc_claimed_missing"] is not None]
    out["inconclusive"] = {
        "cases": len(inc),
        "mailguard_wrongly_claimed_missing": sum(r["mailguard_claimed_missing"] for r in inc),
        "checkdmarc_cases": len(cd),
        "checkdmarc_wrongly_claimed_missing": sum(r["checkdmarc_claimed_missing"] for r in cd),
    }
    return out


if __name__ == "__main__":
    rows = run(CASES, CLEAN, {})
    summary = summarize_holdout(rows)
    for r in rows:
        cat = r["category"]
        if cat == "clean":
            res = f'MG fp={r["mailguard_fp"]!s:5s} CD fp={r["checkdmarc_fp"]!s:5s}'
        elif cat == "inconclusive":
            res = f'MG claimed missing={r["mailguard_claimed_missing"]!s:5s} CD={r["checkdmarc_claimed_missing"]}'
        else:
            cd = "n/a " if r["checkdmarc_detected"] is None else ("HIT " if r["checkdmarc_detected"] else "miss")
            res = f'MG {"HIT " if r["mailguard_detected"] else "miss"}  CD {cd}'
        print(f'{r["label"]:40s} {cat:12s} {res}')
    print(json.dumps(summary, indent=2))
    json.dump({"checkdmarc_version": checkdmarc.__version__, "summary": summary, "rows": rows},
              open(sys.argv[1] if len(sys.argv) > 1 else "eval_holdout.json", "w"), indent=2)
