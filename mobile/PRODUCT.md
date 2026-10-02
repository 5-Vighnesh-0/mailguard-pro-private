# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

One Expo / React Native codebase shipping to iOS and Android. It already uses
each OS's own icon set (SF Symbols / Material Symbols), haptics, and header
materials; structure and navigation follow each platform's conventions.

## Users

Founders and small-business owners who own a domain and send email from it,
and who fear someone impersonating them (fake invoices, phishing their
customers, their mail landing in spam). They are not email or DNS experts.
They open the app to answer one question — "can someone send email pretending
to be me?" — and then to fix it, usually by handing records to whoever runs
their DNS. (Confirmed by the user, 28 Sep 2026.)

Secondary: the technical person they forward the report to, who needs the raw
records, protocol names and exact fixes.

## Product Purpose

Check a domain's public email-authentication setup in seconds, explain in
plain language what an attacker could do with the gaps, and give the exact
records to fix them. Success: the owner understands their risk without jargon,
fixes it, and keeps it fixed (monitoring alerts when DNS changes).

## Positioning

Most checkers (MXToolbox, dmarcian, EasyDMARC) show a list of protocol
pass/fails. MailGuard's mechanism is a graded verdict with hard grade caps
(SSL Labs–style: an unenforced DMARC can't score above 69, a blocklisted mail
server can't score above 59), 11 checks in one pass, and a second tool that
reads a suspicious *message* and says whether it's phishing. Every score is
explained and every gap comes with a copyable fix.

## Operating Context

- Used on a phone, often right after a scare (a customer got a fake invoice)
  or before a launch; also forwarded as a report to a developer or IT contact.
- Scans read public DNS only: no login, no mailbox access, nothing sent to the
  scanned domain.
- The same Flask backend serves the website (frontend/) and this app.

## Capabilities and Constraints

- 11 checks: SPF, DKIM, DMARC, MX, DNSSEC, TLS-RPT, BIMI, MTA-STS, DANE
  (scored; MTA-STS and DANE share one slot), reverse DNS (PTR) and DNS
  blocklists (health checks, unweighted; a listing caps the grade at 59).
- Score 0–100 with letter grade A–F; weights SPF 25, DKIM 20, DMARC 25, MX 10,
  DNSSEC 5, TLS-RPT 5, BIMI 5, MTA-STS/DANE 5.
- Message Check: paste a raw email, get a verdict (Likely spam / Suspicious /
  Caution / Likely genuine), trusted authentication results, and signals.
- Scan history per domain (`/api/history/<domain>`).
- Monitoring exists in the backend: `/api/monitor` (email double opt-in,
  alerts on SPF/DKIM/DMARC/MX/DNSSEC/MTA-STS/DANE/TLS-RPT/BIMI/blocklist
  changes, checked every 24 h). Not yet exposed in the app.
- Suggested records (`generated_records` in the scan report) exist in the
  backend; not yet exposed in the app.
- No user accounts, payments, or push-notification service exist yet.
- Rate limits: `/api/scan` 20/min per client.

## Brand Commitments

- Name: MailGuard (the website brands it "MailGuard Pro").
- The website uses violet (#6c63ff) / pink (#f472b6); the app now has its
  own palette (below).
- The user has asked for the app to feel like a premium, multi-million-dollar
  product, with a cinematic "threat story" identity: show the attack and its
  defeat rather than only a score. (User choice, 28 Sep 2026.)
- Standing preference (28 Sep 2026, after two re-rolled direction rounds):
  no clever metaphor worlds. Execute the category convention at flagship
  craft, sitting alongside Revolut / Monzo, Arc / Linear / Raycast, Apple
  Wallet / Fitness and Robinhood / Cash App: expensive, instantly legible,
  3D objects and motion.
- Palette for the app (user choice, 28 Sep 2026): true black #000000 ground,
  graphite #0f1115 surfaces, one electric blue #2f6bff accent (glow #7aa2ff),
  system green #34c759 / red #ff453a for state, a glossy chrome 3D shield in
  blue light. This intentionally departs from the website's violet/pink.

## Evidence on Hand

- Accuracy: on 28 Sep 2026 the scanner matched the checkdmarc reference on
  100% of facts across 20 benchmark domains (README "Accuracy",
  `eval_reference.json`).
- Benchmark of well-known domains: `/api/benchmark`.
- No customers, testimonials, press, pricing, or user counts exist. Do not
  invent any.
- No brand assets beyond the name and colours: the app icon and splash are
  still Expo's template (`mobile/assets/`).

## Product Principles

1. Outcome before protocol: say what an attacker can do, then name the record.
2. Every problem ships with its fix, ready to copy or send.
3. Honest scores: unknown is never shown as failed, partial scans say so.
4. Passive and private: public DNS only, nothing stored from pasted messages.
5. Built to be forwarded: a report must make sense to the owner and the
   engineer who fixes it.

## Accessibility & Inclusion

Honor Dynamic Type / font scale, Reduce Motion, and platform touch-target
minimums (44 pt iOS, 48 dp Android). No product-specific standard beyond that
was established.
