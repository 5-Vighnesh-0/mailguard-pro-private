# State of email security, October 2026

*MailGuard scanned the 100,000 most popular domains on the web and checked how well each one stops attackers from sending email in its name, and how well it protects its mail on the way.*

## The short version

- **More than half of the domains that receive email can be impersonated.** 54.7% of mail domains have no DMARC policy telling inboxes to block fake mail in their name. 24.4% have no DMARC record at all, and 28.3% only watch (`p=none`).
- **Only a third are fully protected.** Just 34.0% of mail domains have all three: a valid SPF record, a DKIM key we could verify, and DMARC enforced on all their mail.
- **Popularity buys protection.** In the top 1,000, about a quarter of mail domains can be impersonated (24–27%). From rank 10,000 to 100,000 it's 56%.
- **About 1 in 20 SPF records is broken.** 5.4% of mail domains publish an SPF record that fails under the standard (RFC 7208), so their SPF counts for nothing. Most of them probably don't know.
- **Encrypted delivery is almost never enforced.** Only 1.3% of mail domains require encrypted delivery with MTA-STS. Everyone else can be downgraded to plain text by an attacker on the network.
- **Brand logos lead at the top.** 27% of the top 100 publish BIMI, so inboxes can show their logo. Across all mail domains it's 6.7%.

## What was measured

| | |
|---|---|
| Domains | Tranco top 100,000 (a research list of the most visited sites), downloaded 15 October 2026 |
| Scanned | 17–19 October 2026, with MailGuard's own checks (`scripts/bulk_scan.py`), from one home connection through a local recursive resolver |
| Answered | 99,630 (341 couldn't be reached in DNS; 29 weren't valid names) |
| Receive mail | 72,720 have a real mail server (MX). These are the "mail domains" below. |
| Incomplete | 534 domains still had a DNS error on at least one check after a second, slower pass. They're counted as scanned, which can only make their numbers look slightly worse. |

The other 26,910 answered domains don't receive email. Most are CDNs, APIs, tracking and parked domains such as akamai.net. A domain that sends no mail should still lock itself down with `v=spf1 -all` and DMARC `p=reject`, so nobody can send mail in its name. Only 9.1% of them do.

## The numbers

| | All answered (99,630) | Mail domains (72,720) |
|---|---|---|
| No SPF record | 28.8% | 8.7% |
| SPF broken (PermError) | 4.0% | 5.4% |
| SPF over the 10-lookup limit | 2.0% | 2.7% |
| SPF ends in `-all` (reject) | 32.4% | 39.6% |
| SPF ends in `~all` (soft fail) | 36.8% | 49.1% |
| No DMARC record | 40.3% | 24.4% |
| DMARC `p=none` (watching only) | 21.5% | 28.3% |
| DMARC `p=quarantine` | 16.9% | 22.5% |
| DMARC `p=reject` | 21.3% | 24.8% |
| DMARC enforced on all mail | 36.7% | 45.3% |
| DMARC asks for reports | 47.2% | 60.1% |
| DKIM key found and verified | 46.9% | 63.4% |
| DKIM key shorter than 2048 bits | 11.1% | 14.9% |
| Only one mail server (MX) | 31.8% | 43.5% |
| **Fully protected** | **25.1%** | **34.0%** |
| **Can be impersonated** (no enforced DMARC) | **63.3%** | **54.7%** |

"Enforced" means `p=quarantine` or `p=reject` on 100% of mail. "Fully protected" means a valid SPF record, a verified DKIM key and enforced DMARC.

### By popularity (mail domains)

| | Top 100 (67) | 101–1,000 (620) | 1,001–10,000 (6,614) | 10,001–100,000 (65,419) |
|---|---|---|---|---|
| DMARC `p=reject` | 58.2% | 50.2% | 33.5% | 23.6% |
| Can be impersonated | 23.9% | 26.6% | 42.7% | 56.3% |
| Fully protected | 52.2% | 55.5% | 41.0% | 33.1% |
| No DMARC record | 10.4% | 10.6% | 18.0% | 25.2% |
| SPF broken | 0.0% | 4.5% | 4.6% | 5.5% |
| MTA-STS enforced | 6.0% | 2.3% | 1.9% | 1.2% |
| BIMI published | 26.9% | 23.5% | 11.8% | 6.0% |

The top 100 look a little worse than the next 900 on "fully protected" only because their DKIM is harder to find (see below). On DMARC, the part that actually stops fake mail, the top of the list leads clearly, and protection falls steadily from there.

### Encryption and branding

These four don't decide whether a fake email gets through, so MailGuard doesn't score them, but they show how far a domain has gone beyond the basics.

| | Mail domains | Top 100 |
|---|---|---|
| **MTA-STS** published (asks senders to use encrypted delivery) | 2.8% | 11.9% |
| MTA-STS enforced (`mode=enforce`) | 1.3% | 6.0% |
| **TLS-RPT** (asks for reports when encrypted delivery fails) | 3.4% | 14.9% |
| **DNSSEC** signed and validating (DNS answers can't be forged) | 9.7% | 6.0% |
| **BIMI** published (brand logo in the inbox) | 6.7% | 26.9% |
| BIMI with a mark-certificate link | 3.9% | 17.9% |

- **MTA-STS is mostly switched on half-way.** 771 mail domains run it in `testing` mode, which only reports problems, against about 950 that enforce it. Another 267 publish the DNS record, but their policy file can't be fetched or isn't valid, so senders treat MTA-STS as absent. Cloudflare is one of them.
- **DNSSEC is the one place the biggest sites lag.** Large providers often run their own DNS, where signing is hard to retrofit.
- **BIMI is a branding feature with a security entry fee.** Gmail and Apple Mail only show the logo when DMARC is enforced, which pushes brands to finish their DMARC rollout. The "mark certificate" figure counts domains that publish a certificate link; we didn't check that the certificates are valid.

### Grades

MailGuard grades each domain A–F from its SPF, DKIM, DMARC and MX results:

| Grade | Mail domains |
|---|---|
| A | 25.5% |
| B | 13.8% |
| C | 3.7% |
| D | 30.6% |
| F | 26.2% |

### Who sends their mail

This comes from the SPF includes and MX records of the mail domains. A domain can use several senders.

| Sender | Mail domains |
|---|---|
| Google Workspace | 31.2% |
| Microsoft 365 | 25.2% |
| Amazon SES | 10.1% |
| Mailchimp | 7.9% |
| Zendesk | 6.9% |
| SendGrid | 6.2% |
| HubSpot | 4.4% |
| Mailgun | 4.3% |

## Common mistakes we found

Counts are across all 99,630 answered domains.

- **SPF over 10 lookups.** SPF allows at most 10 DNS lookups. Each `include:` of another sender adds more, and 2,018 domains went over. The fix is to drop senders that are no longer used, or replace an include with the sender's IP ranges.
- **Includes that point nowhere.** 921 domains include a domain that has no SPF record, often a sender they stopped using. Under the standard, that breaks their whole SPF record.
- **Two SPF records.** 801 domains publish two. The standard says that's an error, so neither one counts.
- **Broken records inside an include.** 186 domains include a record that is itself invalid. Yandex's shared record `_spf-ipv4-x.yandex.ru` uses `ipv4:` where it should say `ip4:`, and every domain that includes it inherits the error. Some domains even include their own name (rule34.gg, amarujala.com), which never ends and is also a PermError.
- **Glued-together records.** 247 SPF records contain a term that isn't valid SPF. A common cause is another value pasted into the same TXT record with no space, such as a site-verification code: fanfiction.net's record ends in `-allgoogle-site-verification=…`. The domain loses its `-all` and gets a PermError instead.
- **Bad IP ranges.** 93 records have an empty or malformed `ip4:`/`ip6:` value.
- **Watching forever.** `p=none` is meant as a first step while you read your reports. 28.3% of mail domains are stuck there, and it stops nothing.
- **Two DMARC records.** 307 domains publish two, so receivers apply neither.
- **Typos in DMARC itself.** 18 domains publish a policy no receiver can read, including `quarentine`, `quarantaine`, `rnone`, `p=100` and `nonr`. A policy that can't be read is ignored.
- **Government domains with no DMARC of their own.** Many inherit one from the level above. The US `.gov`, UK `gov.uk` and India `gov.in`/`nic.in` zones publish a DMARC record for every domain under them (RFC 9091). Those records say `sp=none`, so an existing domain such as ny.gov only gets monitoring, not blocking. (This scan counted those domains as "no DMARC"; MailGuard has since been updated to show the inherited policy. It affects 42 mail domains, too few to change any figure above.)
- **1024-bit DKIM keys.** 14.9% of verified keys are shorter than the 2048 bits now recommended.

## Top 10,000 vs top 100,000

The first version of this report covered the top 10,000 only (scanned 15–16 October, before the SPF fixes described below). Widening to 100,000 makes every number worse, because the extra 90,000 domains are less protected:

| Mail domains | Top 10,000 | Top 100,000 |
|---|---|---|
| Can be impersonated | 41.5% | 54.7% |
| Fully protected | 43.2% | 34.0% |
| No DMARC record | 17.8% | 24.4% |
| SPF broken | 4.9% | 5.4% |

## How far to trust these numbers

**DKIM is undercounted.** DKIM keys live under names (called selectors) that each domain chooses, and DNS can't list them. MailGuard guesses the common selectors and the ones each mail provider uses. For a further 18.9% of mail domains we could see that DKIM keys exist but couldn't guess their names. Senders such as Amazon SES and Mimecast use random names. So "DKIM verified" (63.4%) is a lower bound. Counting those domains, about 82% of mail domains publish DKIM keys.

**SPF.** The 100,000 scan used the fixed SPF checks from the cross-check below. The top-10,000 figures in the comparison table above came from the earlier version, which a 400-domain sample suggests undercounts broken SPF by about a quarter of a percentage point.

### Cross-check against an independent tool

We compared MailGuard's result for every one of the 9,981 answered domains in the top 10,000 with checkdmarc, a widely used open-source checker. For DKIM, which checkdmarc doesn't check, we compared with a direct probe of the domain's `_domainkey` name instead. Whenever the two disagreed, MailGuard re-scanned the domain live, so a DNS failure on scan day isn't counted as a disagreement.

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
DNS_RESOLVERS=127.0.0.2 DNSSEC_VALIDATORS=127.0.0.2 DNS_MAX_INFLIGHT=16 venv/bin/python scripts/bulk_scan.py data/tranco/top-1m.csv data/scan-100k.jsonl --limit 100000 --workers 12
```

```bash
DNS_RESOLVERS=127.0.0.2 DNSSEC_VALIDATORS=127.0.0.2 venv/bin/python scripts/bulk_scan.py data/tranco/top-1m.csv data/scan-100k.jsonl --limit 100000 --workers 4 --retry-failed
```

```bash
venv/bin/python scripts/scan_stats.py data/scan-100k.jsonl data/tranco/top-1m.csv
```

The first command expects a local recursive resolver (unbound) at 127.0.0.2; see `scripts/bulk_scan.py`.

```bash
venv/bin/python scripts/compare_sample.py data/scan-10k.jsonl data/compare-all.json --n 10000 --recheck
```

None of these scripts touch a live Redis cache or database.
