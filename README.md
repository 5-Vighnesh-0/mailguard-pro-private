# MailGuard Pro — Email Authentication Analyzer

MailGuard Pro checks how well a domain is protected against email spoofing.
Enter a domain and it reads the domain's public DNS records, evaluates them the
way a receiving mail server would, and returns a 0–100 score, a letter grade,
and a prioritized list of fixes with the exact DNS records to publish.

It needs no login, no mailbox access and no credentials: everything comes from
public DNS that any mail server on the internet can already see.

## Contents

- [What it checks](#what-it-checks)
- [How the score works](#how-the-score-works)
- [Accuracy](#accuracy)
- [Project layout](#project-layout)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Running in production](#running-in-production)
- [Database](#database)
- [Web app](#web-app)
- [API](#api)
- [Monitoring](#monitoring)
- [Testing](#testing)
- [Evaluation](#evaluation)
- [Mobile app](#mobile-app)
- [Security and ethics](#security-and-ethics)

## What it checks

Every scan runs these checks concurrently against live DNS:

| Check | Standard | What MailGuard verifies |
|---|---|---|
| **SPF** | RFC 7208 | Record syntax, the final `all` qualifier (following `redirect=`), every `include:` resolved recursively and counted against the 10-lookup limit, void lookups, duplicate records, SPF macros (`%{d}`, `%{o}`) |
| **DKIM** | RFC 6376 | Probes ~80 common selectors (plus your own), key type and length, testing mode (`t=y`), weak hashes, revoked keys. Uses the `_domainkey` zone to tell "no DKIM" apart from "keys under a selector we can't guess" |
| **DMARC** | RFC 7489 | Policy (`p`, `sp`, `pct`), alignment, reporting addresses, organizational-domain fallback via the Public Suffix List, and whether external report addresses are authorized (§7.1) |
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

## Accuracy

`eval_reference.py` scans the 20 benchmark domains with the real scan path and
compares every fact against an independent reference: the open-source
[checkdmarc](https://github.com/domainaware/checkdmarc) library, plus the
internet.nl method for DKIM (NOERROR vs NXDOMAIN on `_domainkey`).

On 28 Sep 2026 the scanner agreed with the reference on **100%** of facts
(SPF presence, validity, lookup count and `all` qualifier; DMARC presence and
policy; MX count; DNSSEC; MTA-STS; TLS-RPT; BIMI; DKIM) for all 20 domains.
Where the two legitimately differ (checkdmarc doesn't expand SPF macro
includes), the field is skipped and recorded in `eval_reference.json`.

```bash
venv/bin/pip install -r requirements-dev.txt
venv/bin/python eval_reference.py              # all benchmark domains
venv/bin/python eval_reference.py example.com  # or specific domains
```

## Project layout

```
app.py                  Flask app: API routes, scan orchestration, CLI commands
wsgi.py                 WSGI entry point (gunicorn)
email_checker/
  *_analyzer.py         one module per check (spf, dkim, dmarc, mx, dnssec, mtasts,
                        dane, tlsrpt, bimi, ptr, blacklist) + email_analyzer (message check)
  scoring.py            weights, grade caps, unknown-check handling
  advisor.py            DMARC rollout plan
  generator.py          suggested DNS records
  dns_collecter.py      cached DNS queries          resolvers.py  resolver selection/failover
  db.py                 database layer (SQLite / Postgres)
  history.py            scan history                 monitor.py    change monitoring + alerts
  store.py, cache.py    shared (Redis) and in-memory caches
  validators.py, domains.py, rate_limiter.py, domain_limiter.py, auth.py, metrics.py, mailer.py
frontend/               React + Vite + Tailwind web app (built into frontend/dist)
tests/                  pytest suite (offline by default)
docs/                   project report (LaTeX) and design docs
data/                   SpamAssassin corpus used by eval.py
eval*.py, eval*.json    evaluation scripts and their recorded results
```

## Getting started

You need three things installed first:

| Tool | Version | Check with |
|---|---|---|
| Python | 3.11 or newer | `python3 --version` (Windows: `python --version`) |
| Node.js | 20.19+ or 22.12+ (the website build needs it) | `node -v` |
| Git | any | `git --version` |

Get Node from [nodejs.org](https://nodejs.org) (the LTS version) if yours is older.
Run every command below **one line at a time**, from the folder named in each step.

### 1. Download the project

```bash
git clone https://github.com/5-Vighnesh-0/mailguard-pro.git
cd mailguard-pro
```

### 2. Set up Python (run in `mailguard-pro/`)

macOS / Linux:

```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Windows (PowerShell):

```powershell
python -m venv venv
venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

If PowerShell refuses to run `Activate.ps1`, run
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, then try again.
The `.env` file works as-is for local use; see [Configuration](#configuration) to change settings.

### 3. Build the website (run in `mailguard-pro/frontend/`)

```bash
cd frontend
npm ci
npm run build
cd ..
```

This creates `frontend/dist/`, which the server needs. It must finish **without
errors**; if `npm ci` says "Unsupported engine", update Node (see the table above).
The build folder is not stored in git, so every new copy of the project needs this step.

### 4. Start the server (run in `mailguard-pro/`, with the venv active)

macOS / Linux:

```bash
python3 app.py
```

Windows:

```powershell
python app.py
```

Open **http://127.0.0.1:5002** in your browser. If port 5002 is busy, the
terminal prints the port it used instead. Stop the server with Ctrl+C.

Next time you only need to activate the venv (step 2's `activate` line) and run step 4.
After changing anything in `frontend/src`, repeat step 3.

### Troubleshooting

| You see | Cause and fix |
|---|---|
| `Frontend not built` in the browser | Step 3 didn't finish. Run it again and fix any errors it prints (usually an old Node). Reload the page; no restart needed. |
| `Scan failed` / "DNS lookups didn't answer" | Your network blocks public DNS servers. In `.env` set `DNS_RESOLVERS=system`, then restart the server. |
| `The token '&&' is not a valid statement separator` | Older PowerShell doesn't support `&&`. Run the commands one line at a time as shown above. |
| `ModuleNotFoundError` when starting | The venv isn't active. Run the `activate` line from step 2 first. |

### Frontend development (hot reload)

On macOS / Linux, one command starts the API and the Vite dev server together
(run in `mailguard-pro/`, after steps 2 and 3):

```bash
./dev.sh
```

Open **http://localhost:5173**. Ctrl+C stops both. It picks the first free
port from 5002 for the API and points Vite's `/api` proxy at it, and runs
`npm install` in `frontend/` if `node_modules` is missing.

On Windows, or to run them separately, use two terminals:

```bash
python app.py                     # terminal 1, in mailguard-pro/: API on :5002
```

```bash
cd frontend
npm run dev                       # terminal 2: http://localhost:5173, proxies /api to :5002
```

If `app.py` started on another port (for example 5003), start Vite with
`API_PORT=5003 npm run dev` (PowerShell: `$env:API_PORT=5003; npm run dev`).

## Configuration

All settings are environment variables, read from `.env` (see `.env.example`
for every option with comments). The important ones:

| Variable | Default | Purpose |
|---|---|---|
| `SECRET_KEY` | — | Flask secret; set a long random value |
| `HOST`, `PORT`, `DEBUG` | `127.0.0.1`, `5002`, `True` | Development server (`python app.py` only; gunicorn ignores them) |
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
| `SENTRY_DSN` | unset | Error tracking; no IP addresses or request bodies are sent |
| `AUDIT_LOG_DAYS` | `30` | Days the security log (IP + domain per scan) is kept |
| `APP_REDIRECT_PREFIXES`, `APPLE_AUDIENCES`, `GITHUB_*`, `GOOGLE_*` | unset | Mobile app sign-in options (see `.env.example`) |
| `VITE_CONTACT_EMAIL` | unset | Build-time: contact address on `/privacy` and `/terms` |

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
are shared. Health endpoints: `/api/health` (liveness: fails if a worker is
running out of file descriptors, which a restart fixes) and `/api/ready`
(readiness: DNS, the database, Redis when configured, and file descriptors).
`/api/metrics` exports `mailguard_open_fds`; alert on a steady climb.

Logs go to stdout (`gunicorn.conf.py`), so the platform collects and rotates
them; `docker compose` caps them at 30 MB per service. The security log
(`logs/audit-YYYY-MM-DD.log`) deletes files older than `AUDIT_LOG_DAYS`.

### Before going live

gunicorn logs a warning at startup for each of the first four that is missing.

1. `DATABASE_URL` points at Postgres (SQLite is for one machine with a persistent disk).
2. `MAIL_BACKEND=smtp` with `SMTP_*` set, so sign-up codes, password resets and alerts are emailed.
3. `PUBLIC_BASE_URL` is your public https address (emailed links and sign-in callbacks use it).
4. `SENTRY_DSN` is set, so server errors reach you.
5. `SECRET_KEY` is a long random value and `REDIS_URL` is set if you run more than one instance.
6. The website is built with `VITE_CONTACT_EMAIL` set (shown on `/privacy` and `/terms`).
7. Monitoring runs on a schedule: `docker compose` includes it; elsewhere, run
   `flask --app wsgi monitor-run` hourly (cron, Cloud Scheduler).
8. Your load balancer or orchestrator restarts the container when `/api/health` fails.

**On Vercel** (how mailguardpro.site runs): `vercel.json` builds `frontend/dist`
and serves every path through the Flask function, so the security headers apply
to the pages too. Set `DATABASE_URL` (Postgres; the disk is throwaway),
`LOG_DIR=/tmp/logs` and `TRUSTED_PROXY_COUNT=1`, plus the secrets listed in
`render.yaml`. Monitoring and backups run from GitHub Actions, not on the host.
Point the domain at Vercel with DNS only (Cloudflare's grey cloud): behind the
orange-cloud proxy every visitor would share Cloudflare's addresses and rate
limits.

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

Useful fields in a report: `overall.overall_score`, `overall.grade`,
`overall.caps` / `overall.capped_by`, `overall.incomplete`,
`overall.excluded`, `recommendations[]`, `results.<check>`.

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

Tests never touch your real database: `tests/conftest.py` points every test at
a temporary SQLite file. CI (`.github/workflows/test.yml`) runs lint, the
offline tests, the dependency audit and the frontend checks on every push and pull request.

## Evaluation

The measurements in the project report are regenerated by these scripts, run
from the repository root:

```bash
# Message classification on the SpamAssassin corpus (offline, deterministic)
tar xjf data/20050311_spam_2.tar.bz2 -C data/
tar xjf data/20030228_easy_ham_2.tar.bz2 -C data/
python eval.py                    # -> eval_results.json

# Domain posture vs a presence-only baseline (live DNS)
python eval_dns.py                # -> eval_dns.json

# Scan latency, cold vs cached (live DNS)
python eval_lat.py                # -> eval_lat.json

# Scan facts vs checkdmarc (live DNS)
python eval_reference.py          # -> eval_reference.json

# Labeled misconfiguration set: MailGuard vs checkdmarc (offline, synthetic DNS zone)
python eval_labeled.py            # -> eval_labeled.json
```

`eval.py` reproduces bit-for-bit. The live-DNS scripts drift as the scanned
domains change their records; the committed `.json` files are the recorded runs.

Message check on the SpamAssassin corpus: TPR 90.0%, FPR 1.2% (precision
98.7%). The rules were tuned only on files 500 onwards of each folder and are
measured on the untouched first 500. The corpus predates
Authentication-Results headers, so this measures the content heuristics alone.

The IEEE-format report is `docs/report/main.tex`. It is self-contained
(TikZ/pgfplots figures, embedded bibliography) and compiles with pdfLaTeX on
Overleaf.

## Mobile app

An iOS/Android app (React Native with Expo) that uses this same API is in
development and not yet in this repository. The plan, store requirements and
remaining steps are in [docs/database-and-mobile.md](docs/database-and-mobile.md).

## Security and ethics

All measurements are passive lookups of publicly published DNS records. The
tool sends no mail to scanned domains, attempts no authentication, and contains
no attack or penetration-testing code.

Because it issues DNS queries and HTTPS requests for user-supplied names, it:

- validates input against RFC label rules and rejects names resolving to
  private or reserved address space (DNS-rebinding and SSRF mitigation);
- rate-limits per client IP and per target domain;
- sends strict security headers (CSP, frame denial, no sniffing) and allows
  cross-origin API calls only from an explicit `CORS_ORIGINS` list.

Never commit keys or secrets. `.env`, `*.pem`, `*.key` and `id_*` are ignored.
