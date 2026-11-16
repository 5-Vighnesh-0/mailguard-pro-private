# Presentation 3: revised slide content (addresses the preliminary feedback)

This file follows the 18 slides of "Network Security Project 2026_Presentation 3_Team 11".

- For each slide it gives the new text.
- Slides that need no changes are marked **keep**.
- Every number comes from the team repo (`mailguard-pro`, `main`): `docs/evaluation-snapshot.md` and the `eval_*.json` files.

---

## Slide 2: Key Takeaways (feedback: priority 1, "no numbers")

- **Development set:** MailGuard detected 27/27 faults vs checkdmarc's 23/27, on identical cases. The first run before fixes was 32/35.
- **Fresh holdout:**
  - MailGuard detected **10/15 (66.7%)** vs **12/15 (80%) for checkdmarc**. Our 90% detection target is **missed**.
  - MailGuard is weaker on strict SPF syntax inside nested records.
- **Where MailGuard adds value:**
  - The report-based rollout gate was right in **9/10** scenarios, vs 6/10 for DNS-only advice and 8/10 for a pass-rate rule.
  - It never called a failed lookup "missing" (0/5).
- **On 300 real domains:** the two tools agreed on invalid SPF for 244 of 259 domains.

---

## Slide 3: Project Overview (feedback: the goal is an activity, not an outcome)

**Goal:** Help an administrator reach a safe DMARC policy without blocking real mail. Measured as:

1. Detection of known misconfigurations, compared with checkdmarc on identical cases.
2. Correct "ready for p=reject?" decisions, compared with DNS-only advice.
3. No confident "secure" result when evidence is missing.

**Motivation:** replace the three vendor statistics, or add academic support beside them. See slide 17.

---

## Slide 4: Competitive Positioning (feedback: priority 2)

| Tool | What it does (cite) | Free / open | What it doesn't do |
|---|---|---|---|
| **checkdmarc** [7] | Validates SPF, DMARC and MX syntax; detects faults | Free, open source | No DKIM check; no rollout plan; no use of DMARC reports |
| **MXToolbox** [cite its SuperTool page] | Record lookups plus SPF/DMARC checks | Free tier and paid | No report-gated rollout plan |
| **dmarcian** [cite its tools page] | Free record checkers; paid DMARC report processing | Free checkers, paid platform | Rollout advice is part of the paid service |
| **Manual (dig plus RFCs)** | Thorough | Free | Slow, and needs a specialist |

- Remove SpamAssassin: it filters message content, so it's a different kind of tool.
- **What MailGuard adds:**
  1. **A report-gated rollout plan:** `p=reject` is recommended only when DMARC reports show every legitimate sender passing.
  2. **Unknown stays unknown:** a failed lookup or a hidden DKIM selector is never scored as "secure" or as "missing".

  Both claims are now evaluated, on slides 10 and 11.
- Fix the typo: "Through" → "Thorough".

---

## Slide 5: Delivered MVP and Success Criteria (feedback: report results against each target, and add a comparative one)

| Dimension | Target | Result |
|---|---|---|
| Security | ≥90% detection on labeled cases | Development set 27/27 ✅; **holdout 10/15 (66.7%) ❌ missed** |
| Comparative | Detect at least as many faults as checkdmarc | Development set 27 vs 23 ✅; **holdout 10 vs 12 ❌, checkdmarc leads** |
| Reliability | Never a confident "secure" from a failed lookup | **0/5** inconclusive holdout cases reported as missing or secure ✅ |
| Rollout safety | Never say "ready for p=reject" when real mail would be blocked | 1 unsafe "ready" in 10 scenarios ⚠️ (DNS-only advice: 4) |
| Performance | Domain analysis under 20 s | Mean 0.572 s, p95 3.1 s; at 20 concurrent scans, p95 1.2 s ✅ |

---

## Slide 6: System Architecture (feedback: too dense, and unsourced numbers)

- Use the simple architecture diagram, not the dense one.
- Remove the footer numbers, or source them:
  - **90.0% spam caught, 1.2% false alarms:** the SpamAssassin public corpus, a held-out split of 500 spam and 500 legitimate messages never used for tuning (`eval.py`).
  - **100% agreement on 20 real domains:** 8 facts (SPF presence, validity, lookup count and `all`; DMARC presence and policy; MX count; DKIM presence), compared against checkdmarc 6.0.3 plus a `_domainkey` NXDOMAIN probe (`eval_reference.py`).

---

## Slide 7: Advisory Scoring (feedback: the missing-evidence rule looks contradictory)

Replace the "When evidence is unavailable" bullets with one rule:

- **A check fails after one retry:**
  - It's left out, and its weight is spread over the remaining checks, so a number is still shown.
  - The **grade is "?"** and the report is marked **Partial**, so the number is never read as a verdict.
- **The DKIM selector can't be guessed but keys exist:** DKIM is marked *Unverified* and left out the same way. This is **not** a failure, so the grade stays a letter.
- **SPF, DMARC and MX all get no answer:** HTTP 503, with no report at all.

---

## Slide 8: DMARC Alignment & Report-Based Rollout (feedback: show the rollout-gate results)

Add the results table:

| 10 frozen report scenarios | Correct | "Ready" but would block real mail | "Wait" when already safe |
|---|---|---|---|
| DNS-only advice | 6/10 | 4 | 0 |
| Pass rate ≥ 95% | 8/10 | 0 | 2 |
| **MailGuard report gate** | **9/10** | **1** | 0 |

- **Worked example:** a CRM sends 60 messages that pass SPF for its own bounce domain but aren't aligned with yours.
  - DNS-only advice says "go to reject", and that CRM's mail would be rejected.
  - MailGuard says "not ready: 1 likely legitimate source would be blocked" and names it.
- **MailGuard's one miss:** a forgotten internal server with no SPF or DKIM at all looks exactly like a spoofer in reports.
- The gate's unit tests (SPF-only pass, DKIM-only pass, ready, not-ready, spoofing-only, unsafe uploads) all pass, as part of 219 offline tests.

---

## Slide 9: Baseline Comparison & Evaluation (feedback: only one baseline is actually compared)

**Baselines, each with a result:**

| Baseline | Compared on | Result |
|---|---|---|
| Presence/absence check | 20 real domains | 16/20 "pass", yet MailGuard finds 25 defects, 11 of them on those 16 |
| checkdmarc [7] | Development set, holdout, 300 real domains | 27 vs 23; 10 vs 12; real-world SPF agreement on 244/259 |
| DNS-only rollout advice | 10 report scenarios | 6/10 vs MailGuard 9/10 |
| Pass-rate rule (≥95%) | 10 report scenarios | 8/10 vs MailGuard 9/10 |

"RFC-based analysis" and "policy-driven rollout" are parts of our system, so they come off the baseline list.

**Evaluation sources:**
- 20 benchmark domains
- development set: 35 faults + 8 clean
- holdout: 22 cases + 10 clean
- **300 real domains** (frozen sample)
- 10 rollout scenarios
- latency: 12 domains, plus a load test at 1, 5, 10 and 20 concurrent scans

---

## Slide 10: Development-Set vs Holdout Results (feedback: priority 4, report all 22 cases and add 32/35)

Add a "first run" row to the development table: **32/35 (91.4%) before fixes**.

Replace the holdout table:

| Holdout category (22 cases + 10 clean) | MailGuard | checkdmarc |
|---|---|---|
| Errors (11 shared) | 7/11 | 11/11 |
| Weaknesses (2) | 1/2 | 1/2 |
| Two faults at once (2 shared) | 2/2 | 0/2 |
| **All shared (15)** | **10/15 (66.7%)** | **12/15 (80%)** |
| Outside checkdmarc's scope (2: DKIM key type, SPF+DKIM) | 1/2 | n/a |
| Inconclusive (5): wrongly said "missing" | **0/5** | 0/3 (no DKIM check) |
| False positives on clean domains | 0/10 | 0/10 |

That accounts for all 22: 15 shared + 2 outside scope + 5 inconclusive.

**Missed by MailGuard, and why:**
- An invalid term inside an *included* record, an include loop, and an empty `ip4:`. We only parsed the top-level record. checkdmarc caught all three.
- DMARC `fo=9`: the `fo` tag wasn't validated. checkdmarc caught it.
- DKIM `k=dsa`: the key type wasn't checked. Outside checkdmarc's scope.
- Missed by both: `ip4:0.0.0.0/1`, which authorizes half the internet.

**Caveat:** zero false positives out of 10 still allows a true rate of up to about 31% (two-sided 95% bound). The 300 real domains below add a larger real-world check.

---

## New slide (after 10): Real-World Check, 300 Domains

| 300 real domains, live DNS | Both flag | MailGuard only | checkdmarc only | Neither |
|---|---|---|---|---|
| Invalid SPF (259 compared) | 86 | 4 | 11 | 158 |
| Missing DMARC (299 compared) | 71 | 0 | 1 | 227 |

- **Sample:** 150 Tranco top-10k domains that either tool had flagged for invalid SPF earlier, plus 150 random domains. The sample was frozen before the run.
- **checkdmarc-only cases (11):** 6 are the holdout weakness in real life (5 nested includes of a domain with no SPF, 1 empty `ip4:`); 1 is an include whose DNS failed (SERVFAIL); 1 is likely a checkdmarc error (uppercase `v=SPF1`, which the RFC treats as case-insensitive); 1 is a lookup-count difference (checkdmarc 11, MailGuard 10); 2 are checkdmarc finding no SPF record.
- **Limit:** real domains have no ground truth, so this measures agreement, not accuracy.

---

## Slide 11: Performance, Reliability, Security (feedback: add p95 and a load test)

| Measure | Value |
|---|---|
| Cold scan | mean 0.572 s, **p95 3.05 s** |
| Warm scan | mean 0.375 s, **p95 1.0 s** |

| Scans in flight | Throughput | p95 | Incomplete |
|---|---|---|---|
| 1 | 1.1 scans/s | 2.6 s | 0 |
| 5 | 7.8 scans/s | 1.7 s | 0 |
| 10 | 9.2 scans/s | 0.9 s | 0 |
| 20 | 14.4 scans/s | 1.2 s | 0 |

The load test measures the scan engine with live DNS. Per-IP rate limits stop a single client before this level.

---

## Slide 12: Existing Security Threat Mitigations (feedback: mitigations were untested)

- Change the header to **"Mitigation | Tested by"**.
- **XXE:** DefusedXML. Tested: an XXE file read and a billion-laughs entity bomb are both rejected.
- **SSRF:** these targets are rejected before any lookup:
  - `127.1`, `0x7f000001`, `2130706433`, `0177.0.0.1`, `169.254.169.254`
  - `localhost`, `[::1]`, `::ffff:127.0.0.1`
  - a name that resolves to `10.x`
- **Denial of service:** the 21st scan in a minute from one IP gets HTTP 429, and other IPs are unaffected. There's also the 20 s scan deadline.
- **API spoofing, information disclosure, XSS:** existing unit tests (constant-time key check, hashed tokens, CSP and security headers).
- Fix the typos: "repot" → "report", "recourse exhaustion" → "resource exhaustion", "Stride" → "STRIDE".

---

## Slide 13: Challenges, Risks & Mitigation

- Fix the typo: "score market partial" → "**score marked partial**".
- Otherwise **keep**.

---

## Slide 14: Lessons / Limitations / Future (feedback: list what hasn't been evaluated)

**Limitations:**
- Test sets are small and self-written. The real-world check measures agreement, not accuracy.
- **Not evaluated:**
  - message check on modern mail (the corpus is from 2002–2005)
  - monitoring
  - blocklists
  - the 0–100 score itself (it orders fixes and isn't validated against a reference)
- The rollout gate can't tell a legitimate sender with no authentication from a spoofer.

**Future additions:**
- Fix the nested-SPF, `fo` and DKIM key-type misses, then build a *new* holdout.
- Analyst-time study (if not done by the final report).
- More comparators.

Remove "Run and report threat tests" and "p95 latency and load tests": both are done.

---

## Slide 15: Timeline (feedback: the analyst-time study is listed as both done and future)

- If the team runs the study (protocol below) before the final report: move it to "To be completed by Final Report" for Ashrita.
- Otherwise: remove it from "Completed by Presentation 3".

---

## Slide 17: References (feedback: add independent research)

Keep the RFCs [4]–[6] and checkdmarc [7]. Add peer-reviewed measurement studies, and **check each one before citing it**:

- Z. Durumeric et al., "Neither Snow Nor Rain Nor MITM… An Empirical Analysis of Email Delivery Security," *ACM IMC*, 2015.
- I. D. Foster et al., "Security by Any Other Name: On the Effectiveness of Provider Based Email Security," *ACM CCS*, 2015.
- H. Hu, P. Peng, G. Wang, "Towards Understanding the Adoption of Anti-Spoofing Protocols in Email Systems," *IEEE SecDev*, 2018.
- H. Hu, G. Wang, "End-to-End Measurements of Email Spoofing Attacks," *USENIX Security*, 2018.
- J. Chen, V. Paxson, J. Jiang, "Composition Kills: A Case Study of Email Sender Authentication," *USENIX Security*, 2020.
- K. Shen et al., "Weak Links in Authentication Chains: A Large-scale Analysis of Email Sender Spoofing Attacks," *USENIX Security*, 2021.
- C. Wang et al., "A Large-scale and Longitudinal Measurement Study of DKIM Deployment," *USENIX Security*, 2022.
- V. Le Pochat et al., "Tranco: A Research-Oriented Top Sites Ranking Hardened Against Manipulation," *NDSS*, 2019. This is the source of our domain lists.

Replace the STRIDE web page [8] with Microsoft's threat-modeling documentation, or cite it alongside.

---

## Analyst-time study: protocol (needs people, about 30 minutes in total)

1. Pick 3 domains, each with known issues, for example from the holdout or the real-world sample.
2. Each team member checks one domain **manually**, using `dig` and RFCs or MXToolbox. Record the minutes taken and the defects found.
3. The same person checks a *different* domain with **MailGuard** and records the same two things.
4. Report a table of person, domain, method, minutes and defects found, plus mean minutes per method.

This needs n ≥ 3 per method to say anything, so state that the sample is tiny.
