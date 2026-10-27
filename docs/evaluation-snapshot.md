# Evaluation snapshot (2026-10-27)

All numbers below come from one run of each script on commit `18c17d69` (main),
checkdmarc 6.0.3, on 2026-10-27. Every rate shows its denominator. The JSON next to each
script is the raw output: `eval_labeled.json`, `eval_holdout.json`, `eval_dns.json`,
`eval_lat.json`. Earlier figures in slides or the report should be replaced by these.

## 1. Labeled set (`eval_labeled.py`): 35 injected faults, 8 clean controls

Offline synthetic zone, one fault per domain. A fault counts as detected when the
tool reports any medium-or-higher finding on the affected record.

**Same denominator.** checkdmarc has no DKIM check, so the head-to-head uses only the
27 cases both tools can check:

| | MailGuard | checkdmarc |
|---|---|---|
| Errors (19) | 19/19 | 18/19 |
| Weaknesses (8) | 8/8 | 5/8 |
| **All shared cases (27)** | **27/27 (100%)** | **23/27 (85.2%)** |
| False positives on 8 clean controls | 0/8 | 0/8 |

Head-to-head on the 27: both 23, MailGuard only 4, checkdmarc only 0, neither 0.

**Outside checkdmarc's scope.** The 8 DKIM cases are reported separately and count for
neither tool: MailGuard detected 8/8.

**Exact fault, not just "something".** MailGuard named the injected fault itself
(the expected issue type per case, `EXPECT` in the script) in 35/35 cases.

**Tuning history.** This set was used during development. MailGuard scored 32/35
on its first run and 35/35 after fixes, so 35/35 is a development score, not an
estimate of accuracy on unseen faults. That is what the holdout is for.

## 2. Holdout (`eval_holdout.py`): faults not used for tuning

Written and frozen on 2026-10-27 after the review, then run once. No analyzer was
changed because of it. Same zone, same rule, same denominators. It adds compound
faults (two records broken at once), DNS timeouts/SERVFAIL, DKIM keys under a selector
nobody would guess, and 10 new clean controls.

| | MailGuard (main) | checkdmarc |
|---|---|---|
| Errors (11 shared) | 7/11 | 11/11 |
| Weaknesses (2) | 1/2 | 1/2 |
| Compound (2 shared) | 2/2 | 0/2 |
| **All shared cases (15)** | **10/15 (66.7%)** | **12/15 (80.0%)** |
| Outside checkdmarc scope (2: DKIM key type, SPF+DKIM compound) | 1/2 | n/a |
| Inconclusive (5): wrongly said "record missing" | 0/5 | 0/3 |
| False positives on 10 clean controls | 0/10 | 0/10 |

What MailGuard on main missed:
- SPF: an invalid term inside an included record, an include loop, and an empty
  `ip4:` value. All three are PermErrors.
- DMARC: an invalid `fo=` value.
- DKIM: an unknown key type (`k=dsa`).
- Weakness missed by both tools: `ip4:0.0.0.0/1`, which authorizes half the internet.

What checkdmarc missed: half of each compound fault. It doesn't flag an SPF record with no
`all` mechanism, or a domain with a single MX host.

**The private product branch (`app`), same frozen holdout, same run:** MailGuard 13/15
against checkdmarc 12/15 on the shared cases, 14/17 overall. The three SPF PermErrors
are fixed there. Those fixes came from the 100k-domain scan (October 2026), before this
holdout existed, but the holdout author knew those bug classes. Read the `app` number
as "fixed known bugs", not as an unbiased score. The `main` number is the clean
holdout result.

## 3. Live DNS: 20 popular domains (`eval_dns.py`)

| | Value |
|---|---|
| SPF present | 20/20 |
| DKIM found (common selectors) | 16/20 |
| DMARC present | 20/20, `p=reject` 17/20 |
| Score | mean 94, median 96, min 75, max 100 |
| Pass a presence-only check but still have MailGuard issues | 11/16 |

## 4. Latency, live DNS (`eval_lat.py`, full scan of 12 domains)

| | Cold cache | Warm cache |
|---|---|---|
| Mean | 572 ms | 375 ms |
| Median | 341 ms | |
| p95 (= max at n=12) | 3055 ms | 998 ms |

Speedup 1.5×. Earlier runs showed 4.9× (and 8.6× in `eval_dns.py`). The cache still
works: SPF, DMARC and MX take 0–3 ms when warm. The difference is the blacklist
(DNSBL) lookups, which are deliberately not cached and took 260–530 ms per domain from
this network today. The warm figure is therefore dominated by DNSBL latency, which
depends on the network the scan runs from. With n=12, p95 is the single slowest domain.

## 5. Private branch (`app`) after fixing the holdout misses

After the holdout run, `app` was changed to flag the three faults it still missed:
an invalid DMARC `fo=` value (`invalid_fo`), a DKIM key type other than rsa or ed25519
(`unknown_key_type`), and an SPF `ip4` range wider than /8 or `ip6` wider than /32
(`overly_broad_ip`). After those fixes it scores 15/15 on the shared holdout cases
(checkdmarc 12/15) and 17/17 overall, with 0/10 clean false positives. It still scores
27/27 on the labeled set.

Because the fixes were made after seeing the holdout, 15/15 is now a development score
like 35/35. Any future accuracy claim needs a new holdout.

On the same day the live-DNS evals were also re-run on `app` (`eval_dns.json`, `eval_lat.json`,
`eval_reference.json` in this branch): concurrent cold mean 465 ms (p95 1119 ms), warm 255 ms;
17/20 domains pass presence-only, because `app` finds twitter.com's 1024-bit key under the
`google` selector even though `_domainkey.twitter.com` answers NXDOMAIN. The `_domainkey`
reference probe still says "absent", so DKIM agreement is 19/20 there: the reference is the
one that is wrong. The course report quotes the `main` numbers, since that is the code graders run.
