# PDF scan report (print) — design + plan

**Goal:** let a user download the Results page as a clean PDF to share with their team.

**Approach (approved):** browser print. An Export-menu item calls `window.print()`; `@media print` CSS turns the dark, animated page into a white, paged report. No new dependencies, no server work.

## Contents
- Print-only header: "MailGuard Pro · Email authentication report", domain, scan date/time, score + grade.
- Score panel, 11-protocol breakdown, severity strip, **every** fix (on-screen "show 5" limit lifted in print), DMARC rollout, suggested records.
- Print-only footer: "Generated from public DNS on {date}. DNS changes after this date aren't reflected."
- Hidden in print: nav, footer, shader, buttons/actions, toasts, back-to-top, Live DNS check, per-protocol inspection panels.

## Implementation
1. `frontend/src/index.css` `@media print`: remap color tokens to dark-on-white, white glass cards without blur/shadow, no animation, force `opacity:1` / `transform:none` on everything but SVGs (scroll reveals would otherwise print blank), `break-inside: avoid` on cards.
2. `components/ui.tsx` `Bar`: expose `--pct` so print can draw bars that never animated in.
3. `components/Layout.tsx`: `print:hidden` on header, footer, back-to-top; toasts in `ui.tsx` too; `ShaderBackground` too.
4. `pages/Results.tsx`: Export menu item "PDF report (print)"; header actions `print:hidden`; print-only header + footer; Fixes renders all recs with the extras `hidden print:block`; Inspection + Propagation wrapped `print:hidden`.

## Test (Playwright, e2e/site.spec.ts)
Emulate print media on `/results/stripe.com`: nav hidden, print header shows the domain, every fix card visible with opacity 1, breakdown bars have width, and `page.pdf()` yields a multi-page PDF. Written first; must fail before the change.

Uncommitted until the user says otherwise.
