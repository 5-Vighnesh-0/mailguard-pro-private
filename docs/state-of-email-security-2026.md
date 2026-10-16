# State of email security, October 2026

*MailGuard scanned the 10,000 most popular domains on the web and checked how well each one stops attackers from sending email in its name.*

## The short version

- **4 in 10 domains that receive email can still be impersonated.** 41.5% have no DMARC policy that tells inboxes to block fake mail in their name. Of those, 17.8% have no DMARC record at all and 21.9% only watch (`p=none`).
- **Fewer than half are fully protected.** Only 43.2% of mail domains have all three: a valid SPF record, a DKIM key we could verify, and DMARC enforced on all of their mail.
- **About 1 in 20 SPF records is broken.** 4.9% of mail domains have an SPF record that fails under the standard (RFC 7208). A broken record counts for nothing, so their SPF gives no protection. Many of those domains don't know.
- **Bigger sites do better, but not by much.** Among the top 1,000, about 28% of mail domains can still be impersonated. Below that, it's 43%.
- **Soft is the norm.** More SPF records end in `~all` ("probably fake, deliver anyway") than in `-all` ("fake, reject"): 45.8% against 43.9%.

## What was measured

| | |
|---|---|
| Domains | Tranco top 10,000 (a research list of the most visited sites), downloaded 15 October 2026 |
| Scanned | 15–16 October 2026, with MailGuard's own checks (`scripts/bulk_scan.py`) |
| Answered | 9,981 (18 couldn't be reached in DNS; 1 wasn't a valid name) |
| Receive mail | 7,324 have a real mail server (MX). These are the "mail domains" below. |

The other 2,657 answered domains don't receive email. Most are CDNs, APIs and tracking hosts such as akamai.net, so a missing record there matters less. Even so, a domain that sends no mail should publish `v=spf1 -all` and DMARC `p=reject`, so that nobody can send mail in its name either. Most don't.

## The numbers

| | All answered (9,981) | Mail domains (7,324) |
|---|---|---|
| No SPF record | 24.4% | 7.8% |
| SPF broken (PermError) | 3.7% | 4.9% |
| SPF over the 10-lookup limit | 1.8% | 2.5% |
| SPF ends in `-all` (reject) | 38.8% | 43.9% |
| SPF ends in `~all` (soft fail) | 34.7% | 45.8% |
| No DMARC record | 32.2% | 17.8% |
| DMARC `p=none` (watching only) | 17.2% | 21.9% |
| DMARC `p=quarantine` | 19.0% | 25.2% |
| DMARC `p=reject` | 31.7% | 35.0% |
| DMARC enforced on all mail | 49.3% | 58.5% |
| DMARC asks for reports | 58.5% | 71.5% |
| DKIM key found and verified | 49.6% | 66.5% |
| DKIM key shorter than 2048 bits | 10.7% | 14.3% |
| Only one mail server (MX) | 28.9% | 39.4% |
| **Fully protected** | **32.0%** | **43.2%** |
| **Can be impersonated** (no enforced DMARC) | **50.7%** | **41.5%** |

"Enforced" means `p=quarantine` or `p=reject` on 100% of mail. "Fully protected" means a valid SPF record, a verified DKIM key and enforced DMARC.

### By popularity (mail domains)

| | Top 100 (69) | 101–1,000 (625) | 1,001–10,000 (6,630) |
|---|---|---|---|
| DMARC `p=reject` | 55.1% | 49.8% | 33.5% |
| Can be impersonated | 29.0% | 27.5% | 42.9% |
| Fully protected | 49.3% | 54.6% | 42.1% |
| SPF broken | 0.0% | 4.5% | 5.0% |

The top 100 look worse than they are on "fully protected", because their DKIM is harder to find (see below). On DMARC, the part that actually stops fake mail, they lead clearly.

### Grades

MailGuard grades each domain A–F from its SPF, DKIM, DMARC and MX results:

| Grade | Mail domains |
|---|---|
| A | 34.8% |
| B | 15.1% |
| C | 5.0% |
| D | 25.3% |
| F | 19.4% |

### Who sends their mail

This comes from the SPF includes and MX records of the mail domains. A domain can use several senders.

| Sender | Mail domains |
|---|---|
| Google Workspace | 36.1% |
| Microsoft 365 | 22.5% |
| Amazon SES | 12.3% |
| Zendesk | 10.5% |
| Mailchimp | 8.7% |
| SendGrid | 7.1% |
| HubSpot | 4.5% |
| Mailgun | 4.2% |

## Common mistakes we found

- **SPF over 10 lookups.** SPF allows at most 10 DNS lookups. Each `include:` of another sender adds more, and 2.5% of mail domains went over. The fix is to drop senders that are no longer used, or replace an include with the sender's IP ranges.
- **Includes that point nowhere.** 123 domains include a domain that has no SPF record, often a sender they stopped using. Under the standard, that breaks their whole SPF record.
- **Two SPF records.** 58 domains publish two. The standard says that's an error, so neither one counts.
- **Typos inside a provider's record.** Yandex's shared record `_spf-ipv4-x.yandex.ru` uses `ipv4:` where it should say `ip4:`. Every domain that includes it inherits the error. (MailGuard missed this at first; the cross-check below found it.)
- **Glued-together records.** Some domains put another value in the same TXT record as SPF, such as a Google or Apple site-verification code, with no space before it. fanfiction.net's record ends in `-allgoogle-site-verification=…`. The record is then broken: the domain loses its `-all` and gets a PermError instead.
- **Records that include themselves.** A few domains (rule34.gg, amarujala.com) include their own name in their SPF record. Evaluating that never ends, so it is a PermError.
- **Government domains with no DMARC of their own.** Many inherit one from the level above. The US `.gov`, UK `gov.uk` and India `gov.in`/`nic.in` zones publish a DMARC record for every domain under them (RFC 9091). Those records say `sp=none`, though, so an existing domain such as ny.gov only gets monitoring, not blocking.
- **Watching forever.** `p=none` is meant as a first step while you check your reports. 21.9% of mail domains are stuck there, and they get no protection from it.
- **Typos in DMARC itself.** Two domains published `p=100` and `p=nonr`. Receivers ignore a policy they can't read.
- **1024-bit DKIM keys.** 14.3% of verified keys are shorter than the 2048 bits now recommended.

## How far to trust these numbers

**DKIM is undercounted.** DKIM keys live under names (called selectors) that each domain chooses, and DNS can't list them. MailGuard guesses the common selectors and the ones each mail provider uses. For a further 16.9% of mail domains we could see that DKIM keys exist but couldn't guess their names. Senders such as Amazon SES and Mimecast use random names. So "DKIM verified" (66.5%) is a lower bound. Counting those domains, about 83% of mail domains publish DKIM keys.

**Broken SPF is slightly undercounted.** The 10,000 scan ran before four fixes that came out of the cross-check below. On a sample of 400 domains the scan called valid, the fixed MailGuard finds 1 broken, so the true "SPF broken" figure is about a quarter of a percentage point higher. The 1 million scan uses the fixed version. A few DNS lookups also failed during the scan. A failed lookup is a temporary error, not a broken record, so MailGuard doesn't count it as broken.

### Cross-check against an independent tool

We compared MailGuard's result for every one of the 9,981 answered domains with checkdmarc, a widely used open-source checker. For DKIM, which checkdmarc doesn't check, we compared with a direct probe of the domain's `_domainkey` name instead. Whenever the two disagreed, MailGuard re-scanned the domain live, so a DNS failure on scan day isn't counted as a disagreement.

| Fact | Agree on scan day | Agree after re-check |
|---|---|---|
| Has SPF | 98.3% | 98.6% |
| SPF valid | 97.6% | 98.1% |
| SPF lookup count | 97.7% | 97.8% |
| SPF `all` setting | 99.6% | 99.6% |
| Has DMARC | 99.0% | 99.0% |
| DMARC policy | 99.7% | 99.6% |
| Number of mail servers | 99.2% | 99.2% |
| DKIM published | 90.5% | 90.5% |

1,428 domains disagreed on at least one fact. We sorted every one of them:

| Why they disagree | Domains | Who is right |
|---|---|---|
| DKIM: the domain's DNS says no `_domainkey` exists, yet MailGuard verified a real key under it. That breaks RFC 8020, and the probe believes the DNS. | 753 | MailGuard |
| DKIM: the two probes read the `_domainkey` name differently, and no key was verified | 181 | Unresolved |
| checkdmarc's own DNS lookups failed during the comparison (it agrees with MailGuard when asked again) | about 215 | MailGuard |
| Two SPF records: checkdmarc says "no SPF", MailGuard says "SPF, broken" | 61 | Same verdict, counted differently |
| Two DMARC records: checkdmarc says "no DMARC", MailGuard says "DMARC with no policy" | 15 | Same verdict, counted differently |
| An SPF include whose record is split into several pieces (for example Mirakl's, used through CNAMEs by asos.com, nordstrom.com and others). The standard joins the pieces; checkdmarc reads it as missing. | 31 | MailGuard |
| An unrelated TXT record next to the DMARC record. The standard says to ignore it; checkdmarc rejects the DMARC record. | 19 | MailGuard |
| DMARC inherited from a public suffix (.gov, gov.uk, gov.in) | 25 | Neither completely (see above) |
| SPF lookup counts that differ but are both over 10 | about 50 | Same verdict |
| SPF `v=SPF1` in capitals (allowed by the standard; checkdmarc rejects it) | 2 | MailGuard |
| **Real MailGuard bugs, now fixed:** a bad term inside an included record (Yandex's `ipv4:`); include chains deeper than 5 levels counted short (88 domains undercounted, a few of them really over 10); glued site-verification codes; records that include themselves; empty or malformed `ip4:` values | about 100 | checkdmarc |
| The rest: lookups that failed on one side or the other during the re-check | about 60 | Unresolved |

A domain can appear in more than one row. The "about" figures are rounded because some domains fall into two groups.

**What this means:** where the two tools really disagree, MailGuard was right far more often than checkdmarc. The comparison still found five real MailGuard bugs, all now fixed and covered by tests, and that is the point of checking against another tool.

## Reproduce it

```bash
venv/bin/python scripts/bulk_scan.py data/top-10k.csv data/scan-10k.jsonl
```

```bash
venv/bin/python scripts/scan_stats.py data/scan-10k.jsonl data/top-10k.csv
```

```bash
venv/bin/python scripts/compare_sample.py data/scan-10k.jsonl data/compare-all.json --n 10000 --recheck
```

None of these scripts touch a live Redis cache or database.
