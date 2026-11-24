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

## 5. Added after the Presentation 3 feedback (2026-11-13)

### Rollout gate (`eval_rollout.py`): is it safe to move to p=reject?

There are 10 DMARC-report scenarios, each with a known answer, frozen before the first run. "Safe" means
every legitimate sender passes DMARC. An empty report is not evidence.

| Advisor | Correct | Said "ready" but would block real mail | Said "wait" when already safe |
|---|---|---|---|
| DNS-only advice (records valid, so go to reject) | 6/10 | 4 | 0 |
| Pass rate ≥ 95% | 8/10 | 0 | 2 |
| **MailGuard report gate** | **9/10** | **1** | 0 |

- **MailGuard's one miss:** a legitimate internal server with no SPF or DKIM at all. Reports can't tell
  it apart from spoofing, so MailGuard calls it spoofing. Its summary still warns: "Unauthenticated
  sources should be ones you don't recognise."
- **Pass-rate rule:** wrongly says "wait" whenever spoofing volume is high.
- **Caveat:** the scenarios are self-written.

### Real domains (`eval_realworld.py`): 300 domains, live DNS

The sample is frozen in `data/realworld-sample.txt`:
- 150 Tranco top-10k domains that either tool had flagged for invalid SPF in an earlier 9,981-domain comparison
- 150 random others

Real domains have no labels, so the table counts agreement between the two tools.

| | Both flag | MailGuard only | checkdmarc only | Neither |
|---|---|---|---|---|
| Invalid SPF (259 compared) | 86 | 4 | 11 | 158 |
| Missing DMARC (299 compared) | 71 | 0 | 1 | 227 |

Of checkdmarc's 11:
- **6 are the holdout weakness seen in real life:** 5 nested includes of a domain with no SPF record, and 1 empty `ip4:`.
- **1 is probably a checkdmarc error:** an uppercase `v=SPF1`, which RFC 7208 treats as case-insensitive.
- **1 is a lookup-count difference:** checkdmarc counted 11, MailGuard 10.
- **1 is an include whose DNS server failed (SERVFAIL),** which checkdmarc counts as an error.
- **2 are checkdmarc finding no SPF record.**

On the other side, 3 of MailGuard's 4 are "include target has no SPF", which checkdmarc didn't flag.
Each reason is listed in `eval_realworld.json`.

### Load (`eval_load.py`): 20 benchmark domains, scan engine, cache cleared per level

| Scans in flight | Scans/s | p50 | p95 | Incomplete |
|---|---|---|---|---|
| 1 | 1.1 | 545 ms | 2595 ms | 0 |
| 5 | 7.8 | 330 ms | 1707 ms | 0 |
| 10 | 9.2 | 653 ms | 916 ms | 0 |
| 20 | 14.4 | 756 ms | 1237 ms | 0 |

This measures the engine, not HTTP; the per-IP rate limit deliberately refuses a single client's burst.
The operating system's own DNS cache warms across levels, so the higher levels are somewhat optimistic.

### Holdout inconclusive cases

There were 5 cases: DNS timeouts for SPF, DKIM and MX, a DMARC SERVFAIL, and keys under an unguessable DKIM selector.
- **MailGuard:** reported "missing" in 0/5; it marked each one unknown.
- **checkdmarc:** reported "missing" in 0/3. Two of the cases are DKIM, which it doesn't check.

### Threat tests (`tests/test_api.py`, `tests/test_dmarc_reports.py`, `tests/test_mtasts.py`)

- **SSRF:** these are all rejected before any DNS lookup:
  - `127.0.0.1`, `127.1`, `2130706433`, `0177.0.0.1`, `0x7f000001`, `0x7f.0.0.1`
  - `169.254.169.254`, `10.0.0.1`, `localhost`, `[::1]`, `::1`, `::ffff:127.0.0.1`
  - a public-looking name that resolves to 10.x
- **XXE and billion-laughs XML:** rejected.
- **Rate limit:** the 21st scan in a minute from one address gets HTTP 429, and other addresses are unaffected.
- **Suite:** 219 offline tests pass.

### More clean controls (`eval_clean.py`), added 2026-11-16

There are 40 further clean domains, frozen before the first run. Each is valid but unusual: SPF macros and
redirects, DMARC `np`/`ri`/`rf`/size limits, 3072-bit, 4096-bit and Ed25519 DKIM keys, IPv6 and provider MX hosts.

| | MailGuard | checkdmarc |
|---|---|---|
| False positives, 40 new clean domains | **0/40** | 6/40 |
| With the 10 holdout clean domains | **0/50 (95% bound ≤ 7.1%)** | 6/50 |

Of checkdmarc's 6:
- **5 are notices that RFC 9989 removed `pct`, `ri`, `rf` and the rua size limit.** These are fair deprecation warnings, not
  false alarms, and MailGuard doesn't warn about them yet.
- **1 is missing reverse DNS on IPv6 MX hosts,** a gap in our test zone.

**Real world (from `eval_realworld.json`):**
- Of the 162 domains whose SPF checkdmarc rated valid, MailGuard called 4 invalid: **2.5%, 95% bound ≤ 6.2%**.
- 3 of those 4 are `include:` targets with no SPF record (a PermError under RFC 7208).

## 6. After fixing the misses (2026-11-24, Presentation 3 feedback)

The professor asked us to match checkdmarc on the checks both tools perform, then re-run the holdout. Fixed in the
group code (ported from the development branch, each with a unit test):
- SPF: invalid terms inside *included* records, include loops, empty or malformed `ip4:`/`ip6:`, glued tokens, include
  chains deeper than 5, and overly broad `ip4`/`ip6` ranges
- DMARC: `fo=` validation; an advisory notice for tags RFC 9989 removed (`pct`, `ri`, `rf`)
- DKIM: unknown key types (`k=dsa`)
- Rollout gate: a failing source whose forward-confirmed reverse DNS is the report domain's own is "yours, unauthenticated"
  and blocks readiness, instead of being counted as spoofing

| | First run (frozen) | After fixes |
|---|---|---|
| Holdout, shared with checkdmarc | 10/15 (checkdmarc 12/15) | **15/15** (checkdmarc 12/15) |
| Holdout, outside checkdmarc's scope | 1/2 | 2/2 |
| Rollout gate, 10 scenarios | 9/10 | 10/10 |
| False positives, 50 clean domains | 0/50 | 0/50 |

The after-fix numbers are **not** fresh holdout scores: the fixes were made after seeing the misses. The frozen first-run
results are kept in `eval_holdout_first_run.json` and `eval_rollout_first_run.json`.

## 7. Final report evidence (2026-11-24, all re-run once on the final code)

### Real domains: 1,000 (`eval_realworld.py`)

- **300 sample:** the frozen 300 from Section 5.
- **700 random:** a further 700 drawn uniformly at random from the Tranco top 10,000 (`data/realworld-random-700.txt`,
  seed 2026, frozen before the run).

| | Both | MailGuard only | checkdmarc only | Neither |
|---|---|---|---|---|
| Invalid SPF, 300 sample (258) | 87 | 3 | 10 | 158 |
| Invalid SPF, 700 random (527) | 23 | 1 | 2 | 501 |
| Missing DMARC, 300 sample (299) | 71 | 0 | 1 | 227 |
| Missing DMARC, 700 random (698) | 213 | 0 | 6 | 479 |

### Every disagreement checked by hand (`eval_adjudicate.py`)

All 23 disagreements were checked against live DNS and RFC 7208 / RFC 9989:

| Verdict | Count | Typical cause |
|---|---|---|
| MailGuard right | 14 | checkdmarc misreads SPF split into quoted strings (incl. via CNAME), a record starting with a stray quote, macro includes, extra TXT next to DMARC |
| Both flag the fault, labelled differently | 4 | multiple or malformed DMARC records |
| Ambiguous in the RFC | 1 | upper-case `v=SPF1` |
| Transient DNS | 4 | answers differed between the two tools' lookups |
| checkdmarc right | 0 | (five earlier ones were MailGuard bugs, fixed below) |

The adjudication found four MailGuard bugs, all now fixed with tests:
- a repeated include was counted without its nested lookups (nitrotype.com: 11 lookups, not 10)
- `redirect=` was counted although `~all` makes receivers ignore it (headtopics.com: 8, not 16)
- no RFC 9989 policy discovery up to the public suffix (thefuse.co.za, web.nhk)
- an empty `ip4:` (can.az)

### Rollout gate: 50 new frozen scenarios (`eval_rollout_holdout.py`)

| | Correct | Unsafe "ready" | Needless "wait" |
|---|---|---|---|
| DNS-only advice | 12/50 | 38 | 0 |
| Pass rate ≥ 95% | 37/50 | 2 | 11 |
| **MailGuard** | **34/50** | 10 | 6 |
| *MailGuard, the 17 scenarios with no hard case* | *17/17* | *0* | *0* |

Every MailGuard error comes from the three hard profiles built in on purpose:
- **10 unsafe "ready":** a legitimate sender failing on a few messages, under the 1% noise floor (6); your own
  server with no authentication and no confirmed reverse DNS (3); both in the same scenario (1).
- **6 needless "wait":** a spoofer that passes SPF for its own domain.

### Score sensitivity: 996 real domains (`eval_sensitivity.py`)

The same evidence was re-scored under other weights and caps. Grades that change:

| Change | Grades changing |
|---|---|
| One weight ±10 points | 2.3–12.0% |
| Equal weights | 12.6% |
| DMARC-heavy (25/20/45/10) | 10.1% |
| No MX weight | 9.6% |
| No caps | 12.9% |
| All caps 10 points stricter | 21.6% |

Mean score changes stay between 1 and 4 points.

**Worked missing-evidence example: archive.ph** (DKIM keys exist under an unguessable selector)
- **MailGuard:** SPF 100%, DMARC 60%, MX 100%, with weights renormalised to 40/40/20, gives 84 (B).
- **If unknown counted as 0%:** 63 (D).

### Unchanged

- Development set: 27/27.
- Holdout after fixes: 15/15 shared and 2/2 outside scope (first run 10/15).
- 0/50 false positives.
- Reference agreement on the 20 benchmark domains: 100% on all 8 facts.
