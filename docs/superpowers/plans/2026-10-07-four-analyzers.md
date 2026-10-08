# Four analyzers only — plan

**Goal:** MailGuard checks only SPF, DKIM, DMARC and MX. The team decided the other seven (DNSSEC, MTA-STS, DANE, TLS-RPT, BIMI, PTR, blocklists) are out.

**Decisions (user, 2026-10-07):**
- Score weights: SPF 30 · DKIM 25 · DMARC 30 · MX 15 (total 100).
- Learn page: remove the seven protocols.
- Old analyzer modules are **switched off, files kept** (e.g. `email_checker/dnssec_analyzer.py` stays on disk, not imported/run). Their own unit tests may stay if they test the module directly and still pass.
- Scope: **website + backend only**. The mobile app is NOT changed (but must not crash on the slimmer API — see Task C).

## Global constraints
- Do NOT commit, stage, stash, reset or switch branches. A rollback snapshot exists (`git stash list`: "SNAPSHOT before removing 7 analyzers").
- Ponytail: smallest change that leaves no trace of the removed checks in what users see; no new dependencies; match surrounding style.
- One source of truth on the backend: an `ACTIVE_CHECKS = ("spf", "dkim", "dmarc", "mx")`-style list drives which analyzers run and what the report contains.
- Report contract after the change: `results` has exactly `spf`, `dkim`, `dmarc`, `mx`; `overall.components` and `overall.breakdown` have exactly those four keys; no recommendations, generated records, caps or copy reference the removed checks.
- Copy: anything saying "11 checks" (or listing the removed protocols) now says 4 / lists only the four.
- Checks: backend `venv/bin/python -m pytest -q && venv/bin/ruff check .`; frontend `cd frontend && npx tsc -p tsconfig.json --noEmit && npx vitest run && npx vite build && npx playwright test`.

## Task A — Backend (do first)
Files: `app.py`, `email_checker/scoring.py`, `email_checker/advisor.py`, `email_checker/generator.py`, `email_checker/monitor.py`, `email_checker/history.py` (if it touches removed keys), `wsgi.py`/others only if they reference removed checks, `tests/*`, `README.md` (checks/scoring sections), `frontend/e2e/fixtures/*.json`.
1. Scan runs only the four analyzers; remove now-unused imports from `app.py` (keep the module files).
2. `scoring.py`: weights 0.30/0.25/0.30/0.15; components/breakdown only the four; drop the blocklist grade cap and the transport/DANE/MTA-STS handling; keep the error-exclusion and DKIM-unverified logic.
3. Remove removed-check fix texts/recommendation sources, generated records (TLS-RPT, MTA-STS, BIMI…), BIMI-needs-DMARC coupling, benchmark row fields for removed checks, propagation record types for removed checks (keep spf, dmarc, mx, dkim, ns), monitor diff fields for removed checks.
4. Tests: update tests that assert the 11-check report shape/weights/caps; keep direct unit tests of the old modules only if still meaningful and passing; add/adjust a test that the report contains exactly the four checks and weights sum to 100.
5. Regenerate the Playwright fixtures `frontend/e2e/fixtures/scan-stripe.com.json` and `scan-paypal.com.json` offline: keep their recorded spf/dkim/dmarc/mx results and rebuild the report with the new backend code (no network). Note the new score/grade for each in the report (website tests assert e.g. "Grade C").
6. README: "What it checks" and "How the score works" list only the four with the new weights.

## Task B1 — Website: Results (after A; parallel with B2)
Files: `frontend/src/lib/types.ts`, `frontend/src/pages/Results.tsx`, `frontend/src/components/results/*` (Propagation, SuggestedRecords, LookupTree, MonitorDialog copy), `frontend/e2e/site.spec.ts`, `frontend/e2e/anim2-results.spec.ts`.
- Types match the new contract (removed checks gone; keep it compiling).
- Results shows four protocol rows, no "Health checks" (blocklist/PTR) block, four inspection panels, Live DNS tabs for SPF/DMARC/MX/DKIM/NS only, PDF summary/appendix say 4 checks. Animations keep working (staggered rows, reorderable sections, print).
- Update tests for the new fixture scores/grades and copy.

## Task B2 — Website: other pages (after A; parallel with B1)
Files: `frontend/src/pages/Home.tsx`, `frontend/src/components/LayerStack.tsx`, `frontend/src/pages/Compare.tsx`, `frontend/src/pages/Benchmark.tsx`, `frontend/src/pages/Docs.tsx`, `frontend/src/pages/Learn.tsx`, `frontend/src/data/protocols.ts`, `frontend/src/data/scanSnapshot.ts`, `frontend/src/lib/recordLint.ts`, `index.html` meta description, their `e2e/anim*-*.spec.ts`.
- Home: layer stack and scan sequence show only the four; "11 checks" copy → 4; scoreboard ok.
- Compare matrix rows, Benchmark columns/filters, Docs examples, Learn index/chips: only the four. Keep the animations (layer stack scan, matrix wave, Learn 3D switch, etc.) working with fewer items.
- Update their tests.

## Task C — Mobile compatibility check (read-only, report only)
The mobile app reads the same API. Check `mobile/src` for code that would crash or show blanks when `results` lacks the removed keys; report findings (file:line) — do not change mobile unless the user approves.

## Debug pass (controller)
Full backend + frontend suites; live scan of real domains through `./dev.sh`-style servers (stripe.com, github.com, a domain without DMARC) checking the API response shape and the Results page; PDF via print emulation + `pdftotext`; Firefox print check; fix anything found.
