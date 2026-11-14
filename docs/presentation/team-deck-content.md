# MailGuard Pro: slide content (team repo)

**Instructions for the AI slide generator**

Make a 16-slide presentation from the content below:

- One slide per section, with the section heading as the slide title.
- Put the speaker notes in the notes field, not on the slide.
- Keep every number exactly as written.
- Style: dark, modern, clean, cybersecurity theme, with one accent color and plenty of white space.
- Show tables as tables. Use at most 5 bullets per slide.

---

## Slide 1: MailGuard Pro

**Subtitle:** Checking how well a domain is protected against email spoofing

- CS/ECE 5584, Team 11
- Team members: [add names]

**Speaker notes:** Anyone can send an email that claims to come from your domain unless the domain's DNS records stop it. MailGuard Pro checks those records and tells you exactly what to fix.

---

## Slide 2: The problem

- Phishing and spoofing still start with a forged "From" address.
- Three DNS records protect a domain: SPF, DKIM and DMARC.
- Most checkers only ask "does the record exist?"
- A record can exist and still be broken or weak. For example:
  - too many SPF lookups, which silently disables SPF
  - DMARC `p=none`, which blocks nothing
  - a 1024-bit DKIM key

**Speaker notes:** The gap we target is between a record being present and the domain actually being protected.

---

## Slide 3: Who needs it

| User | What they need |
|---|---|
| Security analysts | In seconds: was the impersonated domain protected, and which control failed? |
| Mail and domain admins | An ordered, effort-rated fix list, and a safe path to DMARC `p=reject` without losing real mail |
| Compliance and risk teams | One comparable score per vendor domain, backed by an auditable list of defects |

---

## Slide 4: Goals (success criteria)

- **S1:** Find defects that a presence-only checker misses.
- **S2:** Finish a full scan in under 20 seconds, and in a few seconds normally.
- **S3:** One failing check never breaks the report.
- **S4:** Give every domain a 0–100 score and grade, and attach a fix and an effort rating to every issue.
- **S5:** Find DKIM keys without the user naming a selector, and match an independent reference.
- **S6:** Catch at least 90% of spam at a low false-alarm rate (message check).
- **S7:** Detect at least 90% of known misconfigurations, compared fairly against an existing tool.

---

## Slide 5: What MailGuard Pro does

- You enter a domain. No login, no mailbox access, only public DNS.
- It checks SPF, DKIM, DMARC and MX the way a receiving mail server would, plus DNS blocklists.
- It returns a 0–100 score, an A–F grade, and a prioritized fix list with the exact DNS records to publish.
- A separate message check triages a pasted email for phishing signs.

---

## Slide 6: What each check verifies

| Check | Standard | What it verifies |
|---|---|---|
| SPF | RFC 7208 | Syntax; the final `all`; every include resolved recursively against the 10-lookup limit; void lookups; duplicates; macros |
| DKIM | RFC 6376 | Probes about 80 common selectors; key type and length; testing mode; weak hashes; revoked keys |
| DMARC | RFC 7489 | Policy, `pct`, alignment, report addresses, fallback to the organizational domain |
| MX | RFC 5321 | Mail servers, redundancy, reachability |
| Blocklists | DNSBL | Spamhaus, SpamCop, Barracuda, PSBL (a listing caps the grade) |

---

## Slide 7: How the score works

| Protocol | Weight |
|---|---|
| SPF | 30% |
| DMARC | 30% |
| DKIM | 25% |
| MX | 15% |

- Grade caps for fatal flaws, in the style of SSL Labs:

  | Flaw | Score capped at |
  |---|---|
  | DMARC missing or `p=none` | 69 |
  | SPF `+all` | 59 |
  | Mail server on a blocklist | 59 |

- Grades: A 90+, B 80–89, C 70–79, D 60–69, F below 60.
- **Unknown is not missing:** a check that times out is left out of the score instead of scoring zero.

---

## Slide 8: More than a grade

- **Prioritized fixes:** each issue has a severity, an effort rating (easy / medium / hard) and the exact record to publish.
- **DMARC rollout plan:** step by step from `p=none` to `p=reject`.
- **Record generator:** produces the next-stage DMARC record and a flattened SPF record.
- **SPF include tree:** shows the lookup cost of every include.
- **Propagation view and change monitoring:** compares the record across public resolvers, and emails an alert when a watched domain's records change.

---

## Slide 9: Architecture

- **Backend:** Python with Flask.
  - One analyzer module per check, all run concurrently with a 20-second deadline.
- **DNS:** cached lookups with resolver failover. Each check is isolated, so one failure never breaks the report.
- **Data:** SQLite or Postgres for scan history and monitoring. Redis for the shared cache.
- **Frontend:** React, Vite and Tailwind web app, served by the same Flask server. A mobile app is planned.
- **Delivery:** Docker, a Render deploy, and CI tests on every push.

**Visual:** a flow diagram: Domain → concurrent analyzers (SPF / DKIM / DMARC / MX / Blocklists) → scoring and grade caps → report with fixes.

---

## Slide 10: Evaluation on real domains

- 20 popular domains from the Tranco top list, including Google, Microsoft, GitHub and PayPal.
- 16 of 20 pass a "does the record exist?" check.
- **MailGuard still found 25 defects, 11 of them on those 16 "passing" domains (69%).**
- Examples:
  - github.com sits at exactly 10 SPF lookups, the hard limit
  - Apple, Amazon and GitHub use `p=quarantine`, not `p=reject`
- It agreed 100% with an independent reference (checkdmarc) on 8 record-level facts.

---

## Slide 11: Fair comparison with checkdmarc (development set)

- 35 test domains, each with one injected fault, plus 8 correct domains.
- Both tools read the same offline DNS zone and use the same detection rule.

| Cases both tools can check (27) | MailGuard Pro | checkdmarc |
|---|---|---|
| Errors (19) | 19/19 | 18/19 |
| Weaknesses (8) | 8/8 | 5/8 |
| **Total** | **27/27** | **23/27** |
| False alarms on correct domains | 0/8 | 0/8 |

- The 8 DKIM cases are counted separately, because checkdmarc has no DKIM check. MailGuard detected 8/8.
- Honest note: this set was used during development. MailGuard's first run scored 32/35, and the misses were fixed afterwards.

---

## Slide 12: Holdout test (new faults, never used for tuning)

- 22 new faults and 10 new correct domains, frozen before the first run and reported as they came out.

| Cases both tools can check (15) | MailGuard Pro | checkdmarc |
|---|---|---|
| **Total detected** | **10/15** | **12/15** |
| Two faults at once (2) | 2/2 | 0/2 |
| Outside checkdmarc's scope (2) | 1/2 | n/a |
| Wrongly said "missing" when the DNS lookup failed (5) | 0/5 | 0/3 |
| False alarms on correct domains | 0/10 | 0/10 |

- All 22 cases accounted for: 15 shared + 2 outside checkdmarc's scope + 5 inconclusive.

- MailGuard missed strict SPF syntax errors inside nested records.
- checkdmarc missed half of each two-fault case.

**Speaker notes:** This is our honest estimate on unseen faults. The two tools fail on different things.

---

## Slide 13: Speed and message check

**Scan speed:**
- Cold scan: average 572 ms, p95 3.1 s, against a 20-second deadline.
- Load test with 20 scans at once: 14.4 scans per second, p95 1.2 s, no incomplete scans.

**Message check:** SpamAssassin public corpus, held-out set of 500 spam and 500 legitimate emails.

| Detector | Spam caught | Legitimate mail flagged | Precision |
|---|---|---|---|
| **MailGuard** | **90.0%** | **1.2%** | **98.7%** |
| Subject-keyword baseline | 2.8% | 0.8% | 77.8% |
| Naive Bayes baseline | 91.4% | 85.2% | 51.8% |

---

## Slide 13b: Rollout gate and real domains (new results)

**Is it safe to move to `p=reject`?** 10 frozen DMARC-report scenarios:

| Advisor | Correct | Said "ready" but would block real mail |
|---|---|---|
| DNS-only advice | 6/10 | 4 |
| Pass rate ≥ 95% | 8/10 | 0 (but says "wait" twice when already safe) |
| **MailGuard report gate** | **9/10** | **1** |

**300 real domains (live DNS), invalid SPF on 259:** both tools flag 86, MailGuard only 4, checkdmarc only 11, neither 158.
- Of checkdmarc's 11, 6 are the same nested-SPF weakness the holdout found.

---

## Slide 14: Bugs our evaluation found

- **Silent body bug:** an error was swallowed, so every email body read as empty and all body and link checks were dead code.
- **Header crash:** headers with undecodable bytes crashed the analyzer on real mail.
- **Over-strict scorer:** missing authentication evidence was treated as failed evidence, so every message was flagged.
- **3 detection gaps** were found by the labeled set and fixed: an unknown SPF mechanism, `?all`, and DMARC without reporting.
- **Lesson:** unit tests passed throughout. Only real-world data exposed these bugs.

---

## Slide 15: Results against our goals

| Goal | Result |
|---|---|
| S1: find what presence checks miss | ✅ 25 defects, 11 of 16 "passing" domains affected |
| S2: speed | ✅ 572 ms average, slowest 3.1 s, against a 20 s limit |
| S3: fault isolation | ✅ held across every evaluation |
| S4: score and fixes | ✅ every issue has a fix and an effort rating |
| S5: DKIM and reference | ✅ keys found on 80% of domains with no selector given; 100% agreement with the reference |
| S6: message check | ✅ 90.0% spam caught, 1.2% false alarms |
| S7: detection | ⚠️ met on the development set (27/27); **not** on the holdout (10/15, checkdmarc 12/15) |
| Reliability: "unknown" never shown as secure | ✅ 0/5 failed lookups reported as missing or secure |
| Rollout safety | ⚠️ 9/10 correct, 1 unsafe "ready" (DNS-only advice: 4) |
| Threat tests | ✅ SSRF (incl. `127.1`), XXE and rate limiting all tested |

---

## Slide 16: Limitations, future work, thank you

**Limitations:**
- The 20 domains are popular sites, not a random sample.
- The test sets are synthetic and small.
- The email corpus is about 20 years old.

**Future work:**
- Fix the holdout misses: nested SPF syntax, DMARC `fo=`, DKIM key type.
- Build a new, larger holdout set, and an analyst-time study.
- Handle DNS servers that wrongly hide DKIM keys.

**Thank you. Questions?**
