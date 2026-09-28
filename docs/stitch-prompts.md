# Google Stitch prompts — MailGuard Pro frontend

How to use: paste **[STYLE]** + **[SCREEN]** together as one prompt. Keep the same
[STYLE] block across every screen so the set looks like one product. Swap the
art direction to explore alternatives. Use Experimental mode for the dense
screens (Results, Benchmark).

---

## A. STYLE BLOCK — pick ONE direction, reuse it everywhere

### Direction 1 — Security Console (data-dense, operator tool)
```
Design a desktop web app for security professionals. Visual style: dark
operator console, near-black background (#0B0E14) with elevated panels
(#151922) and hairline borders (#232936). Accent colors used only for
meaning, never decoration: green #3FB950 = pass, amber #D29922 = warning,
red #F85149 = fail, blue #58A6FF = informational. Typography: Inter for UI
text, JetBrains Mono for all DNS records, domain names, and numeric values.
Tight 8px spacing grid, high information density, small text (13-14px body).
Sharp 6px corners, no shadows, no gradients, no glassmorphism. Think Grafana
or Datadog: every pixel earns its place.
```

### Direction 2 — Enterprise SaaS (clean, light, trustworthy)
```
Design a desktop web app with a clean enterprise SaaS aesthetic. Light theme:
white surfaces on a subtle grey canvas (#FAFAFA), 1px borders (#E5E7EB),
generous whitespace. Single indigo accent (#4F46E5) with a restrained
semantic set: emerald #059669, amber #D97706, red #DC2626. Typography: Inter
throughout, clear hierarchy, 15px body, semibold headings. 10px rounded
corners, very soft shadows, calm and uncluttered. Think Linear or Stripe
Dashboard: confident, quiet, professional.
```

### Direction 3 — Editorial Report (print-inspired, authoritative)
```
Design a desktop web app that reads like a published security audit. Warm
paper background (#FBFAF7), deep ink text (#1A1A1A), a single crimson accent
(#9B1C1C) for alerts. Typography: a serif for headings (large, tight
leading) paired with a clean sans for body and a mono for records. Strong
horizontal rules, numbered sections, wide margins, figure-style captions
under every chart and table. Minimal color, maximum typographic hierarchy.
Think The Economist or a printed penetration-test report.
```

### Direction 4 — Neo-Brutalist (bold, high-contrast, memorable)
```
Design a desktop web app with a neo-brutalist aesthetic. Off-white canvas
(#F5F5F0), thick 2-3px solid black borders on every card, hard offset drop
shadows (4px 4px 0 black), no border radius. Loud flat accent blocks: yellow
#FFD600, electric blue #2563EB, red #EF4444, black. Typography: a heavy
grotesk for headings in ALL CAPS, mono for data. Blocky, unapologetic,
grid-driven. Think Gumroad or Figma's brand site.
```

### Direction 5 — Refined version of your current look
```
Design a desktop web app with a modern dark glassmorphism aesthetic. Deep
navy-black background (#0A0A0F) with two large soft blurred gradient orbs
(violet #6C63FF and pink #F472B6) drifting behind the content. Frosted glass
cards: rgba(255,255,255,0.03) fill, 1px rgba(255,255,255,0.08) border, 24px
radius, 20px backdrop blur. Typography: Space Grotesk for headings, Inter for
body. Gradient text on the main headline only. Restrained hover lift on
cards. Keep the glass effect subtle — content legibility over effect.
```

---

## B. SCREEN PROMPTS

### Screen 1 — Home / Scan
```
Screen: landing and domain scan entry point for "MailGuard Pro", an email
authentication analyzer.

Layout top to bottom:
- Slim top nav: shield logo + "MailGuard Pro" wordmark on the left; links
  "Analyze", "Message Check", "Benchmark", "Learn" on the right.
- Hero: headline "Is your domain actually protected?" and subhead "Publishing
  an SPF record is not the same as being protected. MailGuard Pro checks 9
  protocol layers and tells you exactly what to fix."
- A single prominent domain input with placeholder "example.com" and a primary
  button "Analyze domain". Small helper text below: "Public DNS records only.
  No login, no mailbox access."
- A row of 4 small stat cards with real figures: "20 domains tested",
  "87 defects found", "100% had issues a basic checker misses",
  "1.3s average scan".
- A 3-up feature row explaining what makes it different:
  "Semantic, not syntactic — we resolve include: chains and count real DNS
  lookups against the RFC 7208 limit of 10";
  "A work queue, not a report — every defect ships with a fix and an effort
  estimate";
  "Self-hosted — no vendor, no credentials, no data leaves your network".
- Footer with a link to the API docs.
```

### Screen 2 — Results (the primary screen)
```
Screen: domain analysis results dashboard for "github.com".

Layout top to bottom:
- Header bar: domain "github.com" in mono, a "Rescan" button, and text
  "Analyzed in 1.24s".
- Score hero, two columns:
  LEFT: a large circular gauge showing "63" out of 100 with the letter grade
  "D" beneath it, colored amber.
  RIGHT: eight horizontal component bars, each with a label, a percentage
  fill, and a score fraction on the right:
  SPF 75%, DKIM 83%, DMARC 67%, MX 80%, DNSSEC 0%, TLS-RPT 0%, BIMI 0%,
  MTA-STS 0%.
- A severity summary strip: 4 pill counters reading
  "0 Critical", "2 High", "4 Medium", "1 Low".
- "Priority fixes" — a ranked list of remediation cards, each showing: a
  rank number, a severity badge, the source protocol tag (SPF/DKIM/DMARC), a
  description, a highlighted fix line in mono, and an effort chip
  (Easy/Medium/Hard). Use these three real rows:
  1. HIGH · SPF · "SPF requires 10 DNS lookups (limit: 10). One more include:
     will break SPF entirely." Fix: "Reduce DNS lookups below 10" · Hard
  2. MEDIUM · DMARC · "Policy is p=quarantine, not full enforcement."
     Fix: "Move to p=reject" · Easy
  3. MEDIUM · DNSSEC · "DNSSEC is not enabled for this domain."
     Fix: "Enable DNSSEC at your registrar" · Medium
- "DMARC rollout plan" — a horizontal 2-step timeline:
  Phase 1 "Stay at p=quarantine for 2-4 weeks" / goal "Monitor reports for
  legitimate mail being quarantined";
  Phase 2 "Move to p=reject" / goal "Fully enforce DMARC".
- Per-protocol accordion sections, one per protocol (SPF, DKIM, DMARC, MX,
  DNSSEC, TLS-RPT, BIMI, Blacklist). Each collapsed row shows the protocol
  name, a pass/warn/fail status dot, and its score. Show the SPF one expanded,
  containing: the raw record in a mono code block with a copy button, a
  "DNS lookups: 10 / 10" meter rendered in red, and a table of parsed SPF
  mechanisms with columns Qualifier, Type, Value.
```

### Screen 3 — Message Check (input)
```
Screen: paste-a-message analysis form.

- Same top nav.
- Title "Check a suspicious message" and subhead "Paste the full raw source
  including headers. Nothing is stored."
- A large mono textarea, roughly 16 rows, with placeholder text showing
  example headers: "Return-Path: <...>  Received: from ...  From: ...
  Subject: ...".
- Helper link "How do I get raw headers?" opening a small hint panel with
  three short lines for Gmail, Outlook and Apple Mail.
- Primary button "Analyze message".
- Below, a muted disclaimer card: "Heuristic triage only. This is not a
  replacement for your mail filter."
```

### Screen 4 — Message Verdict
```
Screen: result of analyzing a pasted email message.

- A large verdict banner reading "SUSPICIOUS" with a risk score "52 / 100"
  and an amber treatment.
- Three authentication status tiles in a row: "SPF — no result",
  "DKIM — no result", "DMARC — no result", each greyed with a neutral dash
  icon and small caption "header not present".
- A "Why we flagged this" list of detected indicators, each a row with an
  icon, a severity dot and text:
  "Spam keyword in subject: 'urgent'" (High);
  "URL shortener detected: bit.ly/3xK9p" (High);
  "Suspicious TLD in link: .top" (Medium);
  "Sender domain not recognized" (Low).
- A collapsible "Parsed headers" panel showing From, To, Subject and Date in
  a mono two-column key-value layout.
```

### Screen 5 — Benchmark
```
Screen: live benchmark of top domains.

- Title "How the top 20 domains score" with a caption "Measured against
  public DNS records. Refreshed on load."
- Four summary stat cards: "SPF present 100%", "DMARC present 100%",
  "At p=reject 85%", "DNSSEC 20%".
- A grade distribution bar chart with five bars: A=1, B=4, C=7, D=4, F=4.
- A sortable data table, one row per domain, columns: Domain (mono),
  Score, Grade (colored pill), DMARC policy (pill: reject / quarantine /
  none), SPF lookups (shown as "10/10" in red when at the limit), Issues.
  Populate with real rows: discord.com 90 A reject 5 2; adobe.com 85 B
  reject 3 3; paypal.com 84 B reject 9 3; linkedin.com 80 B reject 10 3;
  github.com 63 D quarantine 10 7; amazon.com 50 F none 4 5.
- Highlight the "10/10" SPF lookup cells and the "none" DMARC policy cell in
  red as the notable findings.
```

### Screen 6 — Learn
```
Screen: reference pages explaining the email authentication protocols.

- Left sidebar with a sticky vertical nav: SPF, DKIM, DMARC, MX, DNSSEC,
  MTA-STS, TLS-RPT, BIMI.
- Main column showing the SPF entry: a title "SPF — Sender Policy Framework",
  a one-line summary, an "What it does" paragraph, a mono example record
  "v=spf1 include:_spf.google.com -all" with each part annotated by a small
  callout, and a "Common mistakes" list with three items (using ~all instead
  of -all, exceeding 10 DNS lookups, publishing two SPF records).
- A right-hand "Quick facts" rail with the RFC number, the DNS record type,
  and a link "Read RFC 7208".
```

---

## C. EXTRA SCREENS / FEATURES WORTH ADDING

Prompt these separately once the core set looks right.

1. **Scan progress state** — nine analyzer rows streaming from pending to
   done with per-check timing, instead of a single spinner. Makes a 1.3s
   wait feel transparent.
2. **Compare domains** — side-by-side scorecards for 2-3 domains, aimed at
   the vendor-assessment use case.
3. **History / watchlist** — saved domains with a sparkline of score over
   time and a "changed since last scan" badge. Pairs with drift monitoring.
4. **Shareable report / export** — a print-styled read-only page plus
   "Export PDF" and "Copy JSON" actions.
5. **Fix-it drawer** — click any recommendation to slide out a panel with the
   exact DNS record to publish, a copy button, and registrar-specific steps.
6. **API playground** — the /api/check endpoint with an API key field, a live
   curl snippet and a collapsible JSON response viewer.
7. **Empty / error states** — invalid domain, DNS timeout, rate limited
   (429), and domain not found. Currently these are plain red text.
8. **Inconclusive state** — a distinct visual for "no DKIM found at the
   selectors we probed", which is NOT the same as "no DKIM". Worth designing
   properly; it is a real source of misleading output.
9. **Mobile layout** — Stitch generates mobile natively; ask for the Results
   screen as a mobile view with the gauge stacked above collapsed accordions.
10. **Light/dark toggle** — ask Stitch for both themes of the same screen.

---

## D. STITCH WORKING TIPS

- One screen per prompt. Long multi-screen prompts get flattened.
- Always re-paste the [STYLE] block; Stitch does not persist style between
  generations reliably.
- Use Experimental mode for Results and Benchmark (dense, many components).
- Iterate with small targeted follow-ups: "make the score gauge larger and
  move the component bars into two columns" beats regenerating.
- Generate the Results screen first. It is the hardest and the rest of the
  system falls out of whatever it establishes.
- Export to Figma for tweaks; the exported HTML/CSS is a starting point, not
  production code — you will rebuild it as Jinja2 templates.
