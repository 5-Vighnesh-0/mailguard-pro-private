# MailGuard Pro — Email Authentication Analyzer

A production-ready tool for analyzing SPF, DKIM, and DMARC records.

## Features

- **SPF Analysis**: Parse records, count DNS lookups, detect misconfigurations
- **DKIM Verification**: Probe selectors, check key strength, detect testing mode
- **DMARC Analysis**: Check policy strength, enforcement, reporting
- **Rollout Advisor**: Phased plan to move from monitoring to enforcement
- **Web App**: React + Tailwind single-page app with an animated WebGL background: domain scan, message check, live benchmark, side-by-side compare and a protocol reference
- **REST API**: JSON endpoint for programmatic access
- **Caching**: In-memory DNS cache to reduce latency
- **Validation**: Input sanitization and error handling
- **MTA-STS (RFC 8461)**: TXT + HTTPS policy check with MX coverage, SSRF-hardened fetch
- **Custom DKIM selectors**: probe your own selector (`?selector=` / `"selectors"`)
- **SPF include tree**: per-include cost against the 10-lookup budget
- **Record generator**: next-stage DMARC, minimal SPF flattening, TLS-RPT, MTA-STS policy, BIMI
- **Public resolvers + live DNS check**: Google / Cloudflare / Quad9 / OpenDNS with failover, and a propagation view against the authoritative server
- **Monitoring**: double-opt-in email alerts when a domain's setup changes
- **Shared state**: Redis-backed rate limits and caches across workers (`REDIS_URL`)
- **Public Suffix List** for DMARC organizational-domain lookups
- **DNSSEC validation** (AD flag, bogus detection), **DANE/TLSA**, SPF void lookups, null MX
- **Grade caps** (SSL Labs style) with a per-protocol point breakdown and stated reasons
- **Message triage** that only trusts receiver-added Authentication-Results, detects look-alike and punycode domains, disguised links, credential forms and risky attachments
- **Ops**: `/api/ready`, Prometheus `/api/metrics`, JSON logs, per-analyzer deadline, `flask monitor-backup`

## Installation

```bash
# Clone the repository
git clone https://github.com/yourusername/email-checker.git
cd email-checker

# Create virtual environment
python3 -m venv venv
source venv/bin/activate  # On Linux/Mac
# venv\Scripts\activate  # On Windows

# Install dependencies
pip install -r requirements.txt

# Copy environment template, then edit .env with your settings
cp .env.example .env

# Build the frontend (Node 20+)
cd frontend && npm ci && npm run build && cd ..
```

## Running

```bash
# Development: API on :5002, Vite dev server with hot reload on :5173
python app.py
cd frontend && npm run dev        # open http://localhost:5173 (proxies /api)

# Or serve the built frontend straight from Flask (http://127.0.0.1:5002)
python app.py

# HOST / PORT / DEBUG come from .env. If the port is busy, app.py moves to the
# next free one and prints it; point Vite at it with API_PORT=5003 npm run dev

# Production (gunicorn, 4 workers)
gunicorn -c gunicorn.conf.py wsgi:app

# Full stack: app + Redis + hourly monitoring scheduler
docker compose up --build

# Monitoring checks (cron / Cloud Scheduler if not using compose)
flask --app wsgi monitor-run

# Container (multi-stage: builds the frontend, then the Python image)
docker build -t mailguard .
docker run -p 5000:5000 --env-file .env mailguard
```

## Usage

Web pages (React, client-side routing; Flask serves `frontend/dist` for every non-API path):

| Page | Purpose |
|---|---|
| `/` | Domain scan |
| `/results/<domain>` | Score, priority fixes, DMARC rollout, deep protocol inspection |
| `/message` → `/message/verdict` | Paste-a-message triage |
| `/benchmark` | Live benchmark of 20 well-known domains |
| `/compare?d=a.com,b.com` | Side-by-side comparison of up to 4 domains |
| `/learn/<protocol>` | Protocol reference with an SPF/DMARC record playground |
| `/docs` | API documentation |

JSON API:

| Route | Method | Purpose |
|---|---|---|
| `/api/scan` | POST | 9-analyzer assessment used by the web app (`{"domain": "..."}`) |
| `/api/check/<domain>` | GET | Same assessment for scripts/CI (requires API key) |
| `/api/analyze-email` | POST | Rule-based message triage (`{"raw_email": "..."}`) |
| `/api/benchmark` | GET | Benchmark cohort scores (cached 6 h) |
| `/api/propagation?domain=&record=` | GET | One record across public resolvers vs authoritative |
| `/api/monitor` | POST | Start monitoring (`{"domain","email"}`, sends confirmation) |
| `/api/monitor/<token>` | GET / DELETE | Watch status and history / stop monitoring |
| `/api/health` | GET | Liveness probe |

Assessments are cached for 5 minutes per domain.

```bash
# API example (keys come from API_KEYS="key:secret" in .env)
curl -H "X-API-Key: $KEY" -H "X-API-Secret: $SECRET" http://127.0.0.1:5002/api/check/example.com
```

## Testing

```bash
pip install -r requirements-dev.txt
ruff check .              # lint
pytest                    # offline suite; live-DNS tests: pytest -m network
pip-audit -r requirements.txt
cd frontend && npm test   # Vitest
cd frontend && npm run typecheck
```

## Reproducing the evaluation

The measurements in `docs/report/main.tex` are regenerated by three scripts.
Run them from the repository root.

```bash
# Testbed B - message classification, SpamAssassin corpus (offline, deterministic)
tar xjf data/20050311_spam_2.tar.bz2 -C data/
tar xjf data/20030228_easy_ham_2.tar.bz2 -C data/
python eval.py            # -> eval_results.json

# Testbed A - domain posture vs presence-only baseline (needs live DNS)
python eval_dns.py        # -> eval_dns.json

# Testbed A - concurrent-path latency (needs live DNS)
python eval_lat.py        # -> eval_lat.json
```

`eval.py` is fully offline and reproduces bit-for-bit. `eval_dns.py` and
`eval_lat.py` query live third-party DNS records, so absolute numbers drift as
those domains change their configuration; the committed `.json` files are the
run the report tables were built from.

## Report

The IEEE-format project report lives in `docs/report/main.tex`. It is
self-contained (TikZ/pgfplots figures, embedded bibliography) and compiles with
pdfLaTeX on Overleaf with no extra files.

## Ethics

All measurements are passive lookups of publicly published DNS records. The
tool sends no mail, attempts no authentication, and contains no attack or
penetration-testing code. Because it issues DNS queries against user-supplied
names, it validates input against RFC label rules, rejects names resolving to
private or reserved address space (DNS-rebinding mitigation), and rate-limits
both per client IP and per target domain.

