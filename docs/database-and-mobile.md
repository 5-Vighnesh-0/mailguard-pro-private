# Backend, database and mobile app

Status as of 28 Sep 2026. Covers what the backend has, what was added, and
the remaining steps to ship MailGuard as a website **and** an iOS/Android app.

## 1. Backend at a glance

| Part | What it is |
|---|---|
| API | Flask (`app.py`), served by gunicorn. `/api/scan`, `/api/check/<domain>` (API key), `/api/history/<domain>`, `/api/benchmark`, `/api/monitor/*`, `/api/analyze-email` |
| Scan engine | One analyzer per check in `email_checker/*_analyzer.py`, run concurrently with a 20 s deadline and one retry for failed checks |
| Scoring | `email_checker/scoring.py`: weighted score + hard grade caps. Checks that can't be verified are left out instead of scored 0 |
| Shared state | Redis (optional, `REDIS_URL`) for rate limits and caches across workers |
| Database | See section 2 |
| Accuracy check | `eval_reference.py` compares live scans with checkdmarc; 100% agreement on the 20 benchmark domains |

### Checks in a scan

SPF, DKIM, DMARC, MX, DNSSEC, TLS-RPT, BIMI, MTA-STS, DANE, blocklists, and
now **reverse DNS (PTR)** and **DMARC external report authorization**.

Changes in this round:

- **Added `ptr_analyzer.py`.** PTR + forward-confirmed reverse DNS for each MX
  IP. The homepage already claimed a PTR check; the old one (inside
  `spam_analyzer.py`) queried PTR on the *hostname* instead of the IP's
  `in-addr.arpa` name, so it reported "missing PTR" for almost every domain.
- **Added DMARC external reporting check** (RFC 7489 §7.1). When `rua=` points
  at another organization, that domain must publish
  `<yourdomain>._report._dmarc.<theirdomain> TXT "v=DMARC1"` or receivers drop
  the reports silently.
- **Removed `spam_analyzer.py`.** Everything it checked (MX, SPF, DKIM, PTR) is
  done correctly by the dedicated analyzers; it only produced duplicate or
  wrong findings and its score was never used.
- **Not connected on purpose: `ml_spam_classifier.py`.** It is trained on 16
  hand-written sentences, so its verdicts would be noise. Either delete it or
  train it on a real corpus (e.g. SpamAssassin public corpus) and evaluate it
  before exposing it. Note `eval_results.json` also shows the *deployed*
  message-check heuristic flags 100% of legitimate mail at its current
  threshold; that needs its own fix.

## 2. Database

**Do we have one?** Yes. Before this change, SQLite at `instance/monitor.db`
stored monitoring subscriptions (`watches`) and their change log (`events`).
Scan results themselves were not stored anywhere.

**What was added**

- `email_checker/db.py`: one database layer (SQLAlchemy Core) for everything.
  - `DATABASE_URL` unset → SQLite at `MONITOR_DB` (existing data keeps working, no migration).
  - `DATABASE_URL=postgresql://user:pass@host:5432/mailguard` → Postgres.
- `scans` table + `email_checker/history.py`: every complete scan is recorded
  (score, grade, per-protocol percentages, key facts). Partial scans are
  skipped. Keeps the latest 200 per domain.
- `GET /api/history/<domain>` → newest-first score history. The mobile app
  draws it as a trend chart; the website can use it the same way.
- `flask --app wsgi monitor-backup` still backs up SQLite; for Postgres use
  `pg_dump` or the provider's snapshots.

**Which database to run in production** (hosting isn't decided yet):

| Hosting | Use | Why |
|---|---|---|
| One VM / `docker compose` with the `monitor-data` volume | SQLite (default) | Single machine, persistent disk. Nothing to set up |
| Cloud Run, Render, Fly without volumes, or more than one VM | **Postgres** (Cloud SQL, Neon or Supabase free tier) | These platforms wipe local disk on restart and run several instances; SQLite data would be lost or split |

Switching is one environment variable; tables are created on first start.

**Before the schema changes again:** add Alembic migrations. Today the tables
are created with `create_all`, which adds new tables but never alters existing
ones.

Not verified here: the test suite ran on SQLite only (no Postgres available in
this environment). The schema compiles cleanly for the Postgres dialect and
the SQL is standard, but run the tests once against a real Postgres before
going live:

```
DATABASE_URL=postgresql://... venv/bin/python -m pytest tests/test_history.py tests/test_monitor.py
```

(Remove the `delenv("DATABASE_URL")` line in `tests/conftest.py` for that run.)

## 3. Website + mobile app

Both front ends talk to the same Flask API, so a scoring fix ships to both.

```
frontend/   React + Vite website (unchanged, served by Flask)
mobile/     React Native app (Expo, TypeScript, Expo Router)
```

### What the app does today

- Domain input with validation, example domains, recent domains (stored on device)
- Report: grade, score, "Partial score" and grade-cap notes, per-protocol bars
  (including "Unverified" DKIM and "Unavailable" checks), score history chart,
  prioritized fixes with one-tap copy, pull-to-refresh rescan
- Verified: type-checks, `expo-doctor` 21/21, and an end-to-end run
  (home → scan github.com → report → back to recent list) against the API

### Steps to get it into the stores

1. **Deploy the backend on HTTPS with a public domain.** Phones can't reach
   `localhost`, and release builds block plain HTTP (iOS App Transport
   Security, Android cleartext policy). Set `EXPO_PUBLIC_API_URL` in
   `mobile/.env` to that URL.
2. **Pick your identity.** In `mobile/app.json` replace the placeholder
   `com.mailguard.app` (iOS `bundleIdentifier`, Android `package`) with a
   reverse domain you own; it can't be changed after the first store release.
   Replace the template icon and splash images in `mobile/assets/`.
3. **Accounts.** Expo (free, for EAS builds), Apple Developer Program
   ($99/year), Google Play Console ($25 once). No Mac is needed: EAS builds iOS
   in the cloud.
4. **Build and test on real phones.**
   ```
   cd mobile
   npx eas-cli@latest login
   npx eas-cli@latest build:configure
   npx eas-cli@latest build -p android --profile preview   # installable APK
   npx eas-cli@latest build -p ios --profile preview       # TestFlight / ad hoc
   ```
5. **Store listing requirements.** A privacy policy URL (the app sends the
   domains people type to your server; no accounts, no personal data),
   Google's Data safety form, Apple's privacy "nutrition label", screenshots
   for each phone size, a short and long description.
6. **Submit.** `npx eas-cli@latest submit -p ios` / `-p android`. Apple
   review typically takes 1–3 days.
7. **Updates.** JavaScript-only changes can ship instantly with
   `eas update`; native changes need a new store build.

### Recommended before launch

- **Version the API** (`/api/v1/...`). Website users always get the latest
  frontend; phones keep old app versions for months, so breaking an API
  response breaks installed apps.
- **Rate limits vs mobile networks.** `/api/scan` allows 20 requests/minute
  per IP. Carriers put many phones behind one IP (CGNAT), so heavy use could
  hit the limit for everyone on that carrier. If that shows up, add a per-install
  key header and limit on that instead.
- **Crash reporting** (e.g. Sentry's Expo SDK) so you see failures from real devices.

### Next feature: push alerts for monitoring

Monitoring currently emails on changes. For push notifications:

1. `npx expo install expo-notifications`, ask for permission, get the Expo push token.
2. Add a `devices` table (push token, watch id, created_at) in `db.py`.
3. Endpoint to attach a token to a watch, authorized with the watch's existing
   manage token, so no user accounts are needed.
4. In `monitor.check_watch`, alongside `send_mail`, POST the change summary to
   Expo's push API for each attached token; delete tokens the API reports as
   invalid.

## 4. Running everything locally

```
venv/bin/python app.py                          # API on :5002
npm --prefix frontend run dev                   # website on :5173
cd mobile && npx expo start                     # app (Expo Go / emulator)
venv/bin/python eval_reference.py               # accuracy check vs checkdmarc
```
