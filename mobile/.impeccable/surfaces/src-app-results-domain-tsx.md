---
version: 1
slug: "src-app-results-domain-tsx"
primary_target: "src/app/results/[domain].tsx"
related_targets: []
---

# Surface brief: domain report (results screen)

Scope: `src/app/results/[domain].tsx` with `src/components/ReportHero.tsx`, `FixRecords.tsx`, `WatchCard.tsx`. Mode: Operate (a founder checking "can someone send email as me?", then fixing it).
Audience and job: founders / small-business owners, non-experts, on a phone; secondary reader is the developer the fixes are sent to.
Approved comp: `.impeccable/mocks/comp-a.png` (sidecar approved). Stated wording changes vs the comp: "Simulated SMTP Attack · 2m ago" → "Example forged email / What Gmail would do" (MailGuard sends no mail); "4 gaps still let some through" → "N gaps are still open" (not every gap lets forged mail through); counts and outcomes are live data.
Decisions: system face (SF Pro / Roboto) carries all UI text per the platform guidance — the browserless font ranker returned unusable catalog guesses (Khula, Mirza); JetBrains Mono only for addresses and DNS values. Wide screens / iPad: same design as a centred 620pt column (user: "Yes, skip it" to the desktop-match check).
Written late: this contract was recorded after the hero was built, not before; disclosed in the finish report.

## Direction contract
THESIS: Flagship-fintech report — one number, one plain sentence, then the attack and its fix. Refuses the category's protocol pass/fail table as the first thing you see.
OWN-WORLD: True black ground, graphite #0f1115 grouped surfaces with hairline borders and 18pt radii, one electric blue #2f6bff accent (glow #7aa2ff), system green/red for state, a glossy chrome 3D shield lit in blue as the only painted object; SF Pro / Roboto, tabular numerals, JetBrains Mono for data.
STORY: The owner sees their score and grade, reads what happens when someone forges mail as them (from their real DMARC policy), sees the gaps in plain language with points, and publishes exact records or sends them to their developer; they can ask to be emailed when anything changes.
FIRST VIEWPORT: Custom nav (round back, domain pill with lock and live dot, round share), full-width hairline; chrome shield ~206pt centred over a blue light; 96pt score, OUT OF 100, grade pill; two-line verdict; "If someone pretends to be you" card with an example forged email and the real outcome bar; "Close the gaps +N pts" grouped list; full-width electric-blue "Fix N gaps" pill.
FORM: Category convention at flagship craft (the standing exit after two re-rolled rounds), ordered as the user's references Revolut / Arc / Apple Wallet / Robinhood; seed d8b43cde, kind canon.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
