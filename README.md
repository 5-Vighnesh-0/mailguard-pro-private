# MailGuard Pro: DMARC Posture Assessment and Rollout Advisor

**Team:** Kennedy Robinson, Ashrita Koshy, Vighnesh Nair · **Track:** Industry-Focused Application ·
CS/ECE 5584 Network Security, Virginia Tech, Fall 2026

**Live demo:** https://mailguard-pro-1ueg.onrender.com (free hosting; the first visit after an idle
period can take 30–50 s to wake up) · **Backup:** https://mailguard-pro-psi.vercel.app · No login
needed.

**Final version for grading:** tag `v1.0-final` (commit hash in the Canvas submission).

## Overview

MailGuard Pro checks how well a domain is protected against email spoofing. It reads the domain's
public SPF, DKIM, DMARC and MX records, evaluates them the way a receiving mail server would
(RFC 7208, 6376, 9989, 5321), and returns a 0–100 advisory score, prioritized fixes with the exact
DNS records to publish, and a DMARC rollout plan that only recommends `p=reject` once the domain's
DMARC aggregate reports show every legitimate sender passing.

The evaluation scripts in this repository produce every table and number in the final report
(see [Reproducing results](#reproducing-results)). They compare MailGuard with the open-source
checker `checkdmarc` on labeled, held-out and 1,000 real domains, and test the rollout gate, the
score's sensitivity and the latency.

## Repository structure

```
app.py                     Flask app: API routes, scan orchestration (concurrent, 20 s deadline)
wsgi.py, gunicorn.conf.py  Production entry point
email_checker/
  spf_analyzer.py          SPF: recursive include tree, 10-lookup limit, PermErrors
  dkim_analyzer.py         DKIM: selector discovery, key type and strength
  dmarc_analyzer.py        DMARC: policy, alignment, reporting, RFC 9989 public-suffix lookup
  mx_analyzer.py, blacklist_analyzer.py, ...   other checks
  scoring.py               weights, grade caps, "unknown is not missing"
  advisor.py, generator.py rollout plan and suggested DNS records
  dmarc_reports.py         aggregate-report parser and the p=reject readiness gate
  email_analyzer.py        pasted-message check
  dns_collecter.py, resolvers.py, cache.py      DNS layer with caching and failover
  validators.py, rate_limiter.py, ...           input validation, SSRF and abuse protection
frontend/                  React + Vite + Tailwind website (built into frontend/dist)
tests/                     pytest suite (offline; DNS mocked)
eval*.py                   evaluation scripts, one per report result
eval*.json                 the recorded output of each script (the numbers in the report)
data/                      frozen real-domain samples; the email corpus is downloaded here
download_data.py           fetches the SpamAssassin corpus used by eval.py
docs/evaluation-snapshot.md   every evaluation number with its denominator
Dockerfile, render.yaml, vercel.json   deployment
```

## Requirements

| | |
|---|---|
| OS | Tested on Ubuntu 26.04 (Linux) and on GitHub Actions `ubuntu-latest`; macOS and Windows work for the app (see Setup) |
| Python | 3.11 or newer (CI uses 3.11, the demo 3.12, development 3.14) |
| Node.js | 20.19+ or 22.12+, only to build the website |
| GPU | Not needed |
| Network | Live-DNS scripts and the app need internet access to public DNS; the offline scripts and tests do not |
| Disk / RAM | ~300 MB (Python packages + website build), under 1 GB RAM |

Approximate runtime on a home connection: setup 3–5 min; test suite ~10 s; offline evaluations
under 1 min each; live-DNS evaluations 1–6 min each; all of them together about 25 min.

## Setup

Run from the repository root (`mailguard-pro/`), one line at a time.

```bash
python3 -m venv venv
source venv/bin/activate              # Windows PowerShell: venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt   # app + test + evaluation dependencies (all pinned)
cp .env.example .env                  # Windows: copy .env.example .env
cd frontend && npm ci && npm run build && cd ..
```

`.env` works as-is for local use; nothing secret is required. See [Configuration](#configuration).

## Data / Testbed

| Data | Where it comes from | Setup |
|---|---|---|
| SpamAssassin public corpus (`spam_2`, `easy_ham_2`) for the message check | [spamassassin.apache.org/old/publiccorpus](https://spamassassin.apache.org/old/publiccorpus/) | `python download_data.py` (≈3 MB; checks SHA-256, extracts to `data/`) |
| 300 and 700 real domains | Tranco top 10,000 list, frozen samples in `data/realworld-sample.txt` and `data/realworld-random-700.txt` | none (committed) |
| 20 benchmark domains | `email_checker/real_world_benchmark.py` | none |
| Labeled, holdout and clean test domains | generated in code: a synthetic DNS zone answers every query offline (`eval_labeled.py`) | none |
| DMARC report scenarios | generated in code from fixed seeds (`eval_rollout.py`, `eval_rollout_holdout.py`) | none |

No virtual machines or special network setup: the live-DNS scripts only make ordinary DNS queries
for public records.

## How to run

**1. The app** (after Setup):

```bash
python app.py        # then open http://127.0.0.1:5002 ; Ctrl+C stops it
```

Scan a domain (e.g. `github.com`), or open **Reports → Load sample (not ready)** to see the
rollout gate.

**2. The tests:**

```bash
pytest               # 234 offline tests
ruff check .         # lint
```

**3. The evaluations**, in this order (each writes the `.json` named in the table below):

```bash
python download_data.py
python eval.py
python eval_labeled.py
python eval_holdout.py
python eval_clean.py
python eval_rollout.py
python eval_rollout_holdout.py
python eval_dns.py
python eval_reference.py
python eval_lat.py
python eval_load.py
python eval_realworld.py
python eval_realworld.py data/realworld-random-700.txt eval_realworld_random.json
python eval_adjudicate.py          # needs the two eval_realworld runs
python eval_sensitivity.py
```

## Reproducing results

| Report result | Command | Output file |
|---|---|---|
| Message check vs baselines, SpamAssassin held-out split | `python eval.py` | `eval_results.json` |
| Development set: 35 faults + 8 clean, MailGuard vs checkdmarc | `python eval_labeled.py` | `eval_labeled.json` |
| Holdout: 22 cases + 10 clean (first run kept in `eval_holdout_first_run.json`) | `python eval_holdout.py` | `eval_holdout.json` |
| False alarms: 40 more clean domains, real-world rate | `python eval_clean.py` | `eval_clean.json` |
| Rollout gate, 10 scenarios (first run in `eval_rollout_first_run.json`) | `python eval_rollout.py` | `eval_rollout.json` |
| Rollout gate, 50 frozen generated scenarios | `python eval_rollout_holdout.py` | `eval_rollout_holdout.json` |
| 20 domains vs a presence-only baseline (posture, defects, grades) | `python eval_dns.py` | `eval_dns.json` |
| Agreement with checkdmarc on 8 facts, 20 domains | `python eval_reference.py` | `eval_reference.json` |
| Latency, cold vs warm cache | `python eval_lat.py` (and `eval_dns.py`) | `eval_lat.json` |
| Load test, 1–20 concurrent scans | `python eval_load.py` | `eval_load.json` |
| Real domains: 300 sample + 700 random vs checkdmarc | `python eval_realworld.py` (twice, see above) | `eval_realworld.json`, `eval_realworld_random.json` |
| Hand-checked verdict for every real-domain disagreement | `python eval_adjudicate.py` | `eval_adjudicate.json` |
| Score sensitivity to weights and caps, 1,000 domains | `python eval_sensitivity.py` | `eval_sensitivity.json` |

`docs/evaluation-snapshot.md` lists every number with its denominator. The committed `.json` files
are the runs reported.

## Expected output 

Offline scripts reproduce exactly. Live-DNS scripts drift as real domains change their records, so
expect numbers close to these:

| Script | Expect |
|---|---|
| `pytest` | `234 passed, 17 deselected` |
| `eval.py` | spam detected 90.0%, false-positive rate 1.2% (per-message timing varies by machine) |
| `eval_labeled.py` | MailGuard 27/27 shared faults, checkdmarc 23/27, 0/8 false positives |
| `eval_holdout.py` | MailGuard 15/15 shared, checkdmarc 12/15, 0/5 failed lookups reported as missing (first run: 10/15) |
| `eval_clean.py` | MailGuard 0/50 false positives (95% bound ≤ 7.1%) |
| `eval_rollout_holdout.py` | MailGuard 34/50, pass-rate rule 37/50, DNS-only advice 12/50 |
| `eval_reference.py` | 100% agreement on each of the 8 facts |
| `eval_realworld.py` | invalid SPF: both ≈87, MailGuard only ≈3, checkdmarc only ≈10, neither ≈158 |
| `eval_adjudicate.py` | 14 MailGuard right, 4 both flag, 4 transient, 1 ambiguous; exits with an error if a new disagreement has no verdict |
| `eval_sensitivity.py` | one weight ±10 changes 2–12% of grades |
| `eval_load.py` | 0 incomplete scans; p95 a few seconds at 20 concurrent |

A typical `eval_holdout.py` line: `spf_include_loop  error  MG HIT  CD HIT`, then a JSON summary.

## Ethics / Legal statement

MailGuard performs **passive lookups of public DNS records only**: the same records every mail server
on the internet reads. It sends no mail to scanned domains, attempts no login or authentication, and
contains **no attack or penetration-testing code**. The real-domain evaluations query only public
DNS for well-known domains (the Tranco list); no system was probed or tested beyond that. The
security tests (SSRF, XXE, rate limiting) run offline against our own code. The message corpus is a
public research dataset.

Because the app makes DNS and HTTPS requests for user-supplied names, it validates input, rejects
names resolving to private or reserved addresses (SSRF and DNS rebinding), rate-limits per client
and per target domain, and sends strict security headers. Never commit keys or secrets: `.env`,
`*.pem`, `*.key` and `id_*` are git-ignored, and none are needed to run or evaluate the project.

## Known issues and limitations

- **Test sets:** the labeled, holdout and clean sets and the rollout scenarios are written by the
  team. The 1,000 real domains add real-world evidence, but measure agreement with checkdmarc;
  every disagreement is hand-checked in `eval_adjudicate.py`.
- **After-fix numbers:** the holdout (15/15) and the first rollout set (10/10) were re-run after
  fixing what they found, so they are no longer unseen tests; the first runs are kept and reported.
- **Rollout gate:** cannot tell a legitimate server with no authentication and no confirmed reverse
  DNS from a spoofer, and ignores failures below 1% of a report (`eval_rollout_holdout.py`).
- **Score:** the weights and caps are a design choice, checked for sensitivity but not fitted to data.
- **Not evaluated:** monitoring, the blocklist check, and the message check on modern mail (its
  corpus is from 2002–2005).
- **DKIM:** selectors can't be listed through DNS, so keys under an unknown selector are reported as
  unverified.
- **Live-DNS results drift** as domains change their records. The demo's free hosting sleeps when
  idle; scan history and monitoring are not kept on the free demo (no database attached).

## Acknowledgments

- [checkdmarc](https://github.com/domainaware/checkdmarc) by Sean Whalen: the comparison tool in every evaluation.
- [Apache SpamAssassin public corpus](https://spamassassin.apache.org/old/publiccorpus/): message-check evaluation data.
- [Tranco list](https://tranco-list.eu/) (Le Pochat et al., NDSS 2019): real-domain samples.
- [Public Suffix List](https://publicsuffix.org/) via `publicsuffixlist`: organizational and public-suffix domains.
- [dnspython](https://www.dnspython.org/), [Flask](https://flask.palletsprojects.com/), [React](https://react.dev/), [Vite](https://vite.dev/) and [Tailwind CSS](https://tailwindcss.com/).
- **AI assistance:** Claude (Anthropic) was used to help write and review code, the evaluation scripts and
  documentation. The team reviewed, ran and verified all code and results; details are in the report's
  AI-use statement.

---

# Reference

## What it checks

Every scan runs these checks concurrently against live DNS:

| Check | Standard | What MailGuard verifies |
|---|---|---|
| **SPF** | RFC 7208 | Record syntax, the final `all` qualifier (following `redirect=`), every `include:` resolved recursively and counted against the 10-lookup limit, void lookups, duplicate records, SPF macros (`%{d}`, `%{o}`) |
| **DKIM** | RFC 6376 | Probes ~80 common selectors (plus your own), key type and length, testing mode (`t=y`), weak hashes, revoked keys. Uses the `_domainkey` zone to tell "no DKIM" apart from "keys under a selector we can't guess" |
| **DMARC** | RFC 9989 (replaces RFC 7489) | Policy (`p`, `sp`, `pct`), alignment, reporting addresses, organizational-domain fallback via the Public Suffix List, and whether external report addresses are authorized (§7.1) |
| **MX** | RFC 5321 | Mail servers, redundancy, reachability, null MX |
| **Blocklists** | DNSBL | MX IPs against Spamhaus ZEN, SpamCop, Barracuda and PSBL (Spamhaus PBL policy listings are not counted as spam listings). Not weighted: a listing caps the grade |

On top of the checks, every report includes:

- **Prioritized fixes.** Each finding comes with a severity, an effort rating (easy / medium / hard) and the record or change to make.
- **DMARC rollout plan.** A phased path from `p=none` to `p=reject`.
- **Record generator.** Next-stage DMARC and a flattened SPF.
- **SPF include tree.** The lookup cost of every include.
- **Propagation view.** One record compared across public resolvers and the authoritative server.

A separate **message check** triages a pasted email. It only trusts
receiver-added `Authentication-Results`, and it detects look-alike and punycode
domains, disguised links, credential forms and risky attachments.

## How the score works

The score is a weighted sum of per-protocol scores, then limited by grade caps
for flaws that no amount of other hardening makes up for (in the style of SSL
Labs). The logic lives in `email_checker/scoring.py`.

| Protocol | Weight |
|---|---|
| SPF | 30% |
| DMARC | 30% |
| DKIM | 25% |
| MX | 15% |

| Grade cap | Max score |
|---|---|
| DMARC missing or `p=none` | 69 |
| DMARC `pct` below 100 | 79 |
| SPF missing | 69 |
| SPF evaluates to PermError | 69 |
| SPF ends in `+all` | 59 |
| DKIM known to be missing | 79 |
| A mail server is on a DNS blocklist | 59 |

Grades: **A** 90+, **B** 80–89, **C** 70–79, **D** 60–69, **F** below 60.

**Unknown is not the same as missing.** A check that times out is retried once.
If it still fails, it is left out of the score (its weight is spread over the
other checks) and the report is marked **Partial score**. Partial reports are
not cached, so a rescan retries them. DKIM keys that exist under a selector
nobody can guess are handled the same way and shown as **Unverified**. If DNS
doesn't answer at all, the API returns `503` instead of a grade.

## Configuration

All settings are environment variables, read from `.env` (see `.env.example`
for every option with comments). The important ones:

| Variable | Default | Purpose |
|---|---|---|
| `SECRET_KEY` | — | Flask secret; set a long random value |
| `HOST`, `PORT`, `DEBUG` | `127.0.0.1`, `5002`, `False` | Development server |
| `DNS_RESOLVERS` | `system` | Resolvers for scans (`system`, `google`, `cloudflare`, `quad9`, `opendns` or IPs; comma-separated for failover) |
| `DNSBL_RESOLVERS` | `system` | Resolvers for blocklist lookups. Keep on `system`: Spamhaus refuses queries relayed through public resolvers |
| `SCAN_DEADLINE` | `20` | Seconds before a slow check is reported unavailable |
| `API_KEYS` | — | `key:secret` pairs for `/api/check` (prefer `key:sha256:<hex>`) |
| `DATABASE_URL` | unset | Postgres URL; unset uses SQLite at `MONITOR_DB` |
| `MONITOR_DB` | `instance/monitor.db` | SQLite file for monitoring and scan history |
| `REDIS_URL` | unset | Shared rate limits and caches across workers/instances |
| `CORS_ORIGINS` | unset | Extra browser origins allowed to call `/api` |
| `TRUSTED_PROXY_COUNT` | `0` | Reverse proxies whose `X-Forwarded-For` to trust |
| `PUBLIC_BASE_URL` | `http://127.0.0.1:5002` | Used in emailed links |
| `MAIL_BACKEND`, `SMTP_*` | `console` | `console` logs emails; `smtp` sends them |
| `METRICS_TOKEN` | unset | Required to read `/api/metrics` from outside localhost |
| `LOG_LEVEL`, `LOG_FORMAT` | `INFO`, `text` | `json` for log aggregators |

## Running in production

```bash
# gunicorn (4 workers, settings in gunicorn.conf.py)
gunicorn -c gunicorn.conf.py wsgi:app

# Docker: multi-stage build (frontend, then Python image)
docker build -t mailguard .
docker run -p 5000:5000 --env-file .env mailguard

# Full stack: app + Redis + hourly monitoring scheduler
docker compose up --build
```

With more than one worker or instance, set `REDIS_URL` so rate limits and caches
are shared. Health endpoints: `/api/health` (liveness) and `/api/ready`
(readiness: DNS, the database, and Redis when configured).

## Database

One database stores monitoring subscriptions, their change history, and the
score history of every complete scan (`email_checker/db.py`, SQLAlchemy).

- **SQLite (default).** No setup; the file lives at `MONITOR_DB`. Right for a
  single machine with a persistent disk (e.g. `docker compose`, which mounts a
  volume for it).
- **Postgres.** Set `DATABASE_URL=postgresql://user:password@host:5432/mailguard`.
  Use it on platforms with a throwaway disk or several instances (Cloud Run,
  Render, Fly without volumes). Tables are created on first start.

Backups: `flask --app wsgi monitor-backup` writes a consistent copy of the
SQLite file; for Postgres use `pg_dump` or your provider's snapshots.

Scan history keeps the latest 200 scans per domain and is served by
`GET /api/history/<domain>`. More detail, including when to add migrations:
[docs/database-and-mobile.md](docs/database-and-mobile.md).

## Web app

React single-page app with client-side routing; Flask serves `frontend/dist`
for every non-API path.

| Page | Purpose |
|---|---|
| `/` | Landing page and domain scan |
| `/results/<domain>` | Score, grade caps, priority fixes, DMARC rollout, generated records, deep inspection of every check |
| `/message` → `/message/verdict` | Paste-a-message triage |
| `/benchmark` | Live benchmark of 20 well-known domains |
| `/compare?d=a.com,b.com` | Side-by-side comparison of up to 4 domains |
| `/learn/<protocol>` | Protocol reference with an SPF/DMARC record playground |
| `/docs` | API documentation |
| `/monitor/<token>` | Manage a monitoring subscription |

## API

| Route | Method | Rate limit | Purpose |
|---|---|---|---|
| `/api/scan` | POST | 20/min | Full assessment used by the web app. Body: `{"domain": "...", "fresh": false, "selectors": []}` |
| `/api/check/<domain>` | GET | 10/min | Same assessment for scripts and CI. Needs `X-API-Key` and `X-API-Secret`; `?selector=` adds DKIM selectors |
| `/api/history/<domain>` | GET | 30/min | Score history, newest first |
| `/api/benchmark` | GET | 30/min | Benchmark domain scores (refreshed every 6 hours) |
| `/api/propagation?domain=&record=` | GET | 20/min | One record across public resolvers vs the authoritative server |
| `/api/analyze-email` | POST | 20/min | Message triage. Body: `{"raw_email": "..."}` |
| `/api/monitor` | POST | 5/min, 30/day | Start monitoring. Body: `{"domain", "email"}`; sends a confirmation email |
| `/api/monitor/<token>` | GET / DELETE | 30/min, 10/min | Subscription status and change history / stop monitoring |
| `/api/monitor/<token>/confirm` | POST | 10/min | Confirm a subscription |
| `/api/health`, `/api/ready` | GET | — | Liveness and readiness |
| `/api/metrics` | GET | — | Prometheus metrics (localhost or `METRICS_TOKEN`) |

Complete assessments are cached for 5 minutes per domain; send `"fresh": true`
to rescan. Errors are JSON: `{"error": "..."}` with `400` (invalid domain),
`429` (rate limit), `503` (DNS didn't answer) or `500`.

```bash
# Web-app endpoint
curl -s -X POST http://127.0.0.1:5002/api/scan \
  -H "Content-Type: application/json" -d '{"domain": "example.com"}'

# Keyed endpoint for CI (keys from API_KEYS in .env)
curl -s -H "X-API-Key: $KEY" -H "X-API-Secret: $SECRET" \
  http://127.0.0.1:5002/api/check/example.com
```

## Monitoring

Users can ask to be emailed when a domain's setup changes (SPF, DKIM selectors
and key size, DMARC policy, MX, blocklistings).

- **Double opt-in.** No alert is sent until the address confirms the link, so
  the feature can't be used to email third parties. Only a SHA-256 of each
  manage token is stored.
- **No false alarms from timeouts.** Partial scans never trigger alerts.
- **Scheduling.** `flask --app wsgi monitor-run` checks every watch whose
  interval (`MONITOR_INTERVAL_HOURS`, default 24) has passed. Run it hourly
  from cron or Cloud Scheduler; `docker compose` already does. Each watch is
  claimed atomically, so overlapping runs never alert twice.

## Testing

```bash
pip install -r requirements-dev.txt
ruff check .                      # lint
pytest                            # offline suite (DNS is mocked)
pytest -m network                 # live-DNS tests
pip-audit -r requirements.txt     # known CVEs in dependencies

cd frontend
npm test                          # Vitest
npm run typecheck
```
