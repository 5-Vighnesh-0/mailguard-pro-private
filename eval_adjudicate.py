"""Adjudicate every real-domain disagreement between MailGuard and checkdmarc.

The real-domain runs (eval_realworld.py) measure agreement: with no answer key, a disagreement does not
say who is right. Each disagreement below was checked by hand against the live DNS records and RFC
7208 (SPF) or RFC 9989 (DMARC), and given a verdict with the evidence. This script joins those verdicts
to the latest run and fails loudly if a disagreement has no verdict yet.

    venv/bin/python eval_adjudicate.py     # -> eval_adjudicate.json, prints the table
"""
import json
import sys
from collections import Counter

MG, CD, BOTH, AMBIGUOUS, TRANSIENT = "MailGuard right", "checkdmarc right", "both flag the fault", "ambiguous in the RFC", "transient DNS"

SPLIT = ("record published as several quoted strings, the first exactly \"v=spf1\"; joined (RFC 7208 §3.3) it is a valid "
         "SPF record, but checkdmarc reports \"no SPF record\"")
VERDICTS = {
    "happymail.co.jp": (MG, SPLIT),
    "tbs.co.jp": (MG, SPLIT),
    "serverdata.net": (MG, "include target spf.serverdata.net: " + SPLIT),
    "blackmagicdesign.com": (MG, "include target spf.intermedia.net: " + SPLIT),
    "elcorteingles.es": (MG, "include target em9176.elcorteingles.es: " + SPLIT),
    "grapee.jp": (MG, "include target spf.csdsol.com: " + SPLIT),
    "pointtown.com": (MG, "include target spf.research-plus.net: " + SPLIT),
    "bild.de": (MG, "include target em6919.bild.de is a CNAME chain to _spf.email.mirakl.net, whose " + SPLIT),
    "westernunion.com": (MG, "two TXT records mention spf1, but one starts with a literal quote (\"\\\"v=spf1\"), so only one "
                             "record is an SPF record (RFC 7208 §4.5); checkdmarc counts two and reports a PermError"),
    "aps.org": (MG, "include target spf7.apsmail.org publishes a record that starts with a literal quote, so it has no SPF "
                    "record and the include is a PermError (RFC 7208 §5.2); checkdmarc strips the quote"),
    "ultradns.biz": (MG, "include:%{d}.79.spf-protect.agari.com expands to a name that does not exist (NXDOMAIN): a PermError "
                         "for every sender; checkdmarc does not expand macros"),
    "ultradns.net": (MG, "same macro include as ultradns.biz, also NXDOMAIN"),
    "shipt.com": (MG, "a valid DMARC record plus an unrelated TXT record at _dmarc; receivers discard non-DMARC records "
                      "(RFC 9989), so a policy exists; checkdmarc treats the extra record as an error and reports none"),
    "weather.com": (MG, "same as shipt.com: a valid DMARC record next to an unrelated TXT record"),
    "alibabacorp.com": (AMBIGUOUS, "\"v=SPF1\" in upper case: RFC 7208 §4.5 says the version must be \"exactly\" v=spf1, but its "
                                   "ABNF literals are case-insensitive (RFC 5234); MailGuard accepts it, checkdmarc rejects it"),
    "about.com": (BOTH, "_dmarc holds \"v=dmarc1\" in lower case with malformed rua/ruf: MailGuard reports the record with an "
                        "invalid-version error, checkdmarc reports no record; both tell the owner it is broken"),
    "archive-digger.com": (BOTH, "multiple DMARC records: MailGuard reports multiple_dmarc_records, checkdmarc reports no policy"),
    "iau.ir": (BOTH, "multiple DMARC records (as archive-digger.com)"),
    "modrinth.com": (BOTH, "multiple DMARC records (as archive-digger.com)"),
    "vivastreet.co.uk": (TRANSIENT, "include target mail.mplaurora.co.uk answers SERVFAIL: a TempError under RFC 7208, not a "
                                    "PermError; checkdmarc calls it a PermError, MailGuard does not mark the record invalid"),
    "globaltimes.cn": (TRANSIENT, "a valid record on recheck; the two runs saw different DNS answers"),
    "rubika.ir": (TRANSIENT, "a valid record (\"v=spf1 a mx ip4:5.106.6.250 -all\") on recheck; checkdmarc saw no answer"),
    "china.com.cn": (TRANSIENT, "a valid record on recheck; MailGuard saw no answer during the run"),
    "vodafone.pt": (TRANSIENT, "a valid p=reject record that both tools read on recheck; checkdmarc saw no answer during the run"),
}

# Found through this adjudication and fixed in MailGuard; after the fix these domains agree.
FIXED = {
    "nitrotype.com": "repeated include counted once instead of with its nested lookups (11 lookups, not 10)",
    "headtopics.com": "redirect= counted although the record has ~all, which makes receivers ignore it (8 lookups, not 16)",
    "thefuse.co.za": "no DMARC record of its own; RFC 9989 policy discovery reaches the public suffix (_dmarc.co.za, p=none)",
    "web.nhk": "same as thefuse.co.za (_dmarc.nhk, p=reject)",
    "can.az": "empty ip4: (found in the earlier comparison and by the holdout)",
}


def disagreements():
    for f in ("eval_realworld.json", "eval_realworld_random.json"):
        for r in json.load(open(f))["rows"]:
            if "error" in r:
                continue
            for fact in ("spf_valid", "dmarc"):
                if fact.split("_")[0] in r["timed_out"] or (fact == "spf_valid" and not (r["ours"]["spf"] or r["reference"]["spf"])):
                    continue
                if r["ours"][fact] != r["reference"][fact]:
                    yield {"sample": f, "domain": r["domain"], "fact": fact, "mailguard": r["ours"][fact], "checkdmarc": r["reference"][fact]}


if __name__ == "__main__":
    rows = list(disagreements())
    missing = [r["domain"] for r in rows if r["domain"] not in VERDICTS]
    for r in rows:
        r["verdict"], r["evidence"] = VERDICTS.get(r["domain"], ("UNADJUDICATED", ""))
    counts = Counter(r["verdict"] for r in rows)
    for r in rows:
        print(f'{r["domain"]:22s} {r["fact"]:9s} MG={r["mailguard"]!s:5s} CD={r["checkdmarc"]!s:5s} {r["verdict"]}')
    print(dict(counts))
    json.dump({"counts": dict(counts), "fixed_after_adjudication": FIXED, "rows": rows}, open("eval_adjudicate.json", "w"), indent=2)
    if missing:
        sys.exit(f"no verdict yet for: {', '.join(missing)}")
