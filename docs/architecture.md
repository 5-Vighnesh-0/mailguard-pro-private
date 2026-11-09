# Architecture

## Diagram

For a simpler overview, see the Architecture section of the [README](../README.md).

```mermaid
flowchart LR
  U[User browser] -->|HTTPS| WEB

  subgraph DEPLOY[Docker image on Render]
    WEB[React + Vite + Tailwind web app<br/>served from frontend/dist]
    API[Flask API, app.py<br/>gunicorn: 2 workers x 8 threads]
    WEB -->|JSON| API

    subgraph GUARD[Request guards]
      VAL[validators.py<br/>domain validation]
      RL[rate_limiter.py + domain_limiter.py]
    end
    API --> GUARD

    subgraph ENGINE[Scan engine: concurrent, 20 s deadline]
      SPF[SPF analyzer<br/>recursive includes, 10-lookup limit]
      DKIM[DKIM analyzer<br/>~80 selectors]
      DMARC[DMARC analyzer<br/>policy, alignment, rua]
      MX[MX analyzer]
      BL[Blocklist analyzer<br/>Spamhaus, SpamCop, Barracuda, PSBL]
      EXTRA[DNSSEC, MTA-STS, TLS-RPT,<br/>BIMI, DANE, PTR]
    end
    GUARD --> ENGINE

    SCORE[scoring.py<br/>weights + grade caps]
    ADV[advisor.py + generator.py<br/>fix list, DMARC rollout plan, records]
    ENGINE --> SCORE --> ADV --> API

    MSG[email_analyzer.py<br/>pasted-message check]
    API --> MSG

    DNSC[dns_collecter.py + cache.py<br/>cached DNS queries]
    RES[resolvers.py<br/>resolver failover]
    ENGINE --> DNSC --> RES
  end

  RES -->|DNS queries| DNS[(Public DNS<br/>and DNSBL servers)]

  API --> STORE[(Redis<br/>shared cache)]
  API --> DB[(SQLite or Postgres<br/>scan history, monitoring)]
  MON[monitor.py<br/>flask monitor-run, hourly cron] --> DB
  MON --> ENGINE
  MON --> MAIL[mailer.py<br/>change alerts]
```

## Layers

| Layer | What it is | Files |
|---|---|---|
| **Client** | React, Vite and Tailwind single-page web app, built into `frontend/dist` and served by Flask | `frontend/` |
| **API** | Flask app running under gunicorn. Endpoints: `/api/scan`, `/api/check/<domain>`, `/api/history/<domain>`, `/api/analyze-email`, `/api/dmarc-report`, `/api/propagation`, `/api/benchmark`, `/api/monitor…`, `/api/health`, `/api/ready`, `/api/metrics` | `app.py`, `wsgi.py`, `gunicorn.conf.py` |
| **Guards** | Domain validation, per-IP and per-domain rate limits, security headers | `validators.py`, `domains.py`, `rate_limiter.py`, `domain_limiter.py`, `auth.py` |
| **Scan engine** | One analyzer per check, all run concurrently (a thread pool awaited by asyncio) under a 20-second deadline. Each check is isolated, so one failing check never breaks the report | `*_analyzer.py` |
| **DNS layer** | Cached DNS queries with resolver selection and failover. Blocklist lookups are deliberately not cached | `dns_collecter.py`, `cache.py`, `resolvers.py` |
| **Scoring and advice** | Weighted score (SPF 30, DMARC 30, DKIM 25, MX 15) with grade caps. Checks that time out are left out of the score, not counted as zero. Produces the fix list, the DMARC rollout plan and generated DNS records | `scoring.py`, `advisor.py`, `generator.py` |
| **Message check** | Triages a pasted email: authentication results, look-alike domains, disguised links, credential forms, attachments | `email_analyzer.py` |
| **Storage** | Redis for the shared cache. SQLite, or Postgres when `DATABASE_URL` is set, for scan history and monitoring watches | `store.py`, `db.py`, `history.py` |
| **Monitoring** | Double opt-in watches. An hourly `monitor-run` rescans watched domains and emails an alert when their records change. Partial scans never trigger an alert | `monitor.py`, `mailer.py` |
| **Ops** | Docker image, a Render blueprint, docker-compose, CI tests on every push, `/api/metrics` | `Dockerfile`, `render.yaml`, `docker-compose.yml` |

## What happens during one scan

1. The browser sends `POST /api/scan` with a domain.
2. The guards validate the domain and check rate limits. If the scan is cached, the result is returned immediately.
3. The scan engine runs SPF, DKIM, DMARC, MX, the blocklist check and the extra checks in parallel. Each check makes DNS queries through the cached resolver layer.
4. Scoring combines the results into a 0–100 score and a grade, then applies the grade caps.
5. The advisor attaches a fix, a severity and an effort rating to every issue, and builds the DMARC rollout plan.
6. The result is saved to scan history, cached, and returned as JSON. The web app renders the report.
