# Backup and restore runbook

MailGuard keeps everything in one Postgres database on Neon: accounts, sessions, monitor
watches and their history, saved scans, the mail log. Losing it means users lose their
accounts and watches. This page is what to do when that happens.

## What protects the data

| Layer | What it gives you | Where |
|---|---|---|
| Neon point-in-time restore | Roll back to any moment in Neon's history window (free plan: about the last day) | Neon console → Branches → Restore |
| Weekly encrypted dump | A full copy every Monday, kept 30 days | GitHub → Actions → **Database backup** → a run → Artifacts |
| Restore test | Each backup is restored into a scratch database and its tables counted | Same run, step **Restore test** |

The backup job fails loudly (a red run and GitHub's email) if the dump, the restore test or
the encryption fails. A failed run means **no new backup that week**: fix it the same week.

## One-time setup

1. Generate a passphrase (32+ random characters) and save it in your password manager.
   It is the only way to open the backups; GitHub can't recover it.
2. GitHub → repository → Settings → Secrets and variables → Actions:
   - `BACKUP_PASSPHRASE`: the passphrase
   - `DATABASE_URL`: already there for the monitor job
3. Actions → **Database backup** → **Run workflow** once, and check it goes green.

## Restore a weekly backup

You need: Docker, `gpg`, the passphrase, and a database to restore into.

1. **Download** the artifact (Actions → Database backup → the run → Artifacts) and unzip it.
2. **Decrypt**:
   ```bash
   gpg --decrypt mailguard-db-YYYY-MM-DD.dump.gpg > db.dump
   ```
3. **Make a target database.** Prefer a *new* Neon branch or database over writing into the
   broken one, so nothing is lost twice. Copy its connection string (the plain
   `postgresql://…` form, without `+psycopg`).
4. **Restore**:
   ```bash
   docker run --rm -v "$PWD":/w -w /w postgres:18 \
     pg_restore --no-owner --no-privileges --exit-on-error --dbname="postgresql://USER:PASS@HOST/DB?sslmode=require" /w/db.dump
   ```
   Restoring into a database that already has the tables: add `--clean --if-exists`.
5. **Check** the counts look right:
   ```bash
   docker run --rm postgres:18 psql "postgresql://…" -c "SELECT count(*) FROM users; SELECT count(*) FROM watches;"
   ```
6. **Point the app at it**: Render → mailguard → Environment → `DATABASE_URL` =
   `postgresql+psycopg://…` (the app's form), Save and deploy. Update the GitHub
   `DATABASE_URL` secret too, or the monitor and backup jobs keep using the old one.
7. **Confirm**: `https://<site>/api/health?deep=1` shows `"database": "ok"`; sign in with a
   known account.
8. **Delete** the decrypted `db.dump` from your machine (`shred -u db.dump`).

## What a restore loses

Everything written after the backup: sign-ups, new watches, saved scans and monitor events
since that Monday. Sessions created after it stop working, so users sign in again. Prefer
Neon's point-in-time restore when the problem is recent (within its history window).

## If the backup job breaks

- `pg_dump: server version mismatch`: Neon moved to a newer Postgres major. Change both
  `postgres:18` images in `.github/workflows/backup.yml` to the new version.
- `BACKUP_PASSPHRASE secret is missing`: add it (setup step 2).
- Restore test fails on a table: a schema change broke something; run the same restore
  locally (step 4) to see the error.
