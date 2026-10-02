---
name: MailGuard
description: A flagship-fintech email-security report for founders, on a phone.
colors:
  void: "#000000"
  surface: "#0f1115"
  surface-high: "#16191f"
  well: "#0a0b0e"
  line: "rgba(255,255,255,0.08)"
  line-strong: "rgba(255,255,255,0.12)"
  ink: "#ffffff"
  ink-muted: "#c7c7cc"
  ink-dim: "#8e8e93"
  accent: "#2f6bff"
  accent-top: "#3a74ff"
  accent-soft: "#7aa2ff"
  sky: "#64d2ff"
  pass: "#34c759"
  warn: "#ffd60a"
  grade-d: "#ff9f0a"
  fail: "#ff453a"
typography:
  display:
    fontFamily: "SF Pro (iOS System), Roboto (Android sans-serif), system-ui"
    fontSize: "96px"
    fontWeight: 700
    lineHeight: "100px"
    letterSpacing: "-3.5px"
    fontFeature: "tnum"
  headline:
    fontFamily: "SF Pro (iOS System), Roboto (Android sans-serif), system-ui"
    fontSize: "40px"
    fontWeight: 700
    lineHeight: "44px"
    letterSpacing: "-1px"
  title:
    fontFamily: "SF Pro (iOS System), Roboto (Android sans-serif), system-ui"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: "35px"
    letterSpacing: "-0.6px"
  heading:
    fontFamily: "SF Pro (iOS System), Roboto (Android sans-serif), system-ui"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: "25px"
    letterSpacing: "-0.3px"
  card-title:
    fontFamily: "SF Pro (iOS System), Roboto (Android sans-serif), system-ui"
    fontSize: "17.5px"
    fontWeight: 600
    letterSpacing: "-0.2px"
  body:
    fontFamily: "SF Pro (iOS System), Roboto (Android sans-serif), system-ui"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "22px"
  small:
    fontFamily: "SF Pro (iOS System), Roboto (Android sans-serif), system-ui"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "19px"
  caption:
    fontFamily: "SF Pro (iOS System), Roboto (Android sans-serif), system-ui"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: "16px"
  label:
    fontFamily: "SF Pro (iOS System), Roboto (Android sans-serif), system-ui"
    fontSize: "11.5px"
    fontWeight: 600
    letterSpacing: "1.4px"
  data:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    fontFeature: "tnum"
rounded:
  tile: "11px"
  control: "12px"
  card: "18px"
  pill: "999px"
spacing:
  row: "14px"
  card: "16px"
  gutter: "18px"
  section: "34px"
  column: "620px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "0 22px"
    height: "54px"
  button-analyze:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "48px"
  button-ghost:
    backgroundColor: "{colors.void}"
    textColor: "{colors.accent-soft}"
    rounded: "{rounded.pill}"
    padding: "0 18px"
    height: "44px"
  button-round:
    backgroundColor: "{colors.surface-high}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    size: "33px"
  card-grouped:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "16px"
  input-field:
    backgroundColor: "{colors.well}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "48px"
  chip-grade:
    backgroundColor: "{colors.surface-high}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 14px"
    height: "29px"
  chip-points:
    backgroundColor: "rgba(47,107,255,0.14)"
    textColor: "{colors.accent-soft}"
    rounded: "{rounded.pill}"
    padding: "0 10px"
    height: "22px"
  icon-tile:
    backgroundColor: "rgba(47,107,255,0.14)"
    textColor: "{colors.accent-soft}"
    rounded: "{rounded.tile}"
    size: "36px"
---

# Design System: MailGuard

## Overview

**Creative North Star: "The Lit Vault"**

A flagship-fintech report in the register of Revolut, Arc, Apple Wallet and Robinhood: true black ground, graphite grouped surfaces edged by hairlines, and one electric blue that behaves like light rather than paint. The screen leads with one number and one plain sentence, then the attack and its fix. Density is phone-native and calm: a single centred column, grouped lists with dividers, generous vertical rhythm between sections.

The only painted object in the world is a glossy chrome 3D shield plate (`assets/plates/hero-shield.png`), lit from behind by a radial light whose colour follows the verdict: blue when forged mail is blocked, amber when it lands in spam, red when it reaches inboxes. Everything else is flat, typographic and native: the system face (SF Pro on iOS, Roboto on Android), SF Symbols / Material Symbols, platform haptics. JetBrains Mono appears only where the content is data: addresses, DNS hosts and record values.

This world replaces the earlier violet/pink look; that look is not a reference for new work.

**Key Characteristics:**
- True black (#000) ground; graphite cards with hairline borders; no drop shadows on surfaces.
- One accent hue (electric blue) used as light, fill for the single primary action, and tint for icon tiles and points.
- State colours are the iOS system green, yellow, orange and red, used only for outcomes and grades.
- System face for all UI; mono only for data; tabular numerals on every number that changes.
- A single 3D plate as hero object, over a verdict-coloured radial light.
- Spring press-in and haptic ticks on every tappable element; reduced motion honoured on the hero.

## Colors

A near-monochrome dark palette carried by one electric blue and the platform's own state colours.

### Primary
- **Electric Blue** (accent): the single primary action (the full-width "Fix N gaps" / "Watch this domain" pill, the Analyze button), the hero light when forgery is blocked, the Aurora wash at the top of screens, the current bar in history charts. Fills are a subtle top-lit gradient from Electric Blue Top (accent-top) down to Electric Blue.
- **Blue Glow** (accent-soft): accent on dark for text and glyphs: points values ("+12"), the "N gaps" phrase in the verdict, icon-tile glyphs, Copy links, the active tab tint, the lock on the domain pill, ghost-button labels and borders at 35% alpha.

### Secondary
- **Sky** (sky): low-severity findings only.

### Neutral
- **Void** (void): the screen ground, nav bar, share card and splash / adaptive-icon background.
- **Graphite** (surface): grouped cards and lists.
- **Graphite High** (surface-high): round nav buttons, domain pill, grade pill, share-card pill.
- **Well** (well): recessed fields inside cards: the forged-email preview, text inputs, the search capsule interior, the tab bar (at 94%).
- **Hairline** (line) and **Hairline Strong** (line-strong): row dividers and card borders respectively, always at the platform hairline width.
- **Ink** (ink): titles, score, values. **Ink Muted** (ink-muted): body copy and notes. **Ink Dim** (ink-dim): captions, meta, labels, inactive tabs, placeholders.

### State
- **Pass** (pass): blocked-forgery outcome, grade A, live dot, "Copied", confirmation banners.
- **Warn** (warn): spam-folder outcome, grade C, medium severity, "Update" record tag.
- **Grade D Orange** (grade-d): grade D and the amber hero light.
- **Fail** (fail): inbox outcome, grade F, critical/high severity, validation errors.
- State colours appear as text/glyph at full strength over a 10-12% tint of the same colour with a 28-30% border (the outcome bar, the confirmation banner).

### Named Rules
**The One Light Rule.** Blue is the only hue that is not a state. Never introduce a second brand hue; if something needs emphasis, use Ink weight or Blue Glow.

**The Verdict Light Rule.** The hero light and the share-card light take their colour from the forgery outcome (blue 47,107,255 / amber 255,159,10 / red 255,69,58), never from decoration.

## Typography

**Display Font:** the platform system face (SF Pro via `System` on iOS, Roboto via `sans-serif` on Android, system-ui on web)
**Body Font:** the same system face
**Label/Mono Font:** JetBrains Mono (400 Regular, 600 SemiBold), data only

**Character:** Native, confident and quiet: tight negative tracking on large sizes gives the fintech "big number" feel; the mono face marks anything a user would copy.

### Hierarchy
- **Display** (700, 96/100, -3.5 tracking, tabular): the report score only; 84/90 on the share card.
- **Headline** (700, 40/44, -1): screen hero titles (Scan tab).
- **Title** (700, 30/35, -0.6): screen titles.
- **Heading** (600, 20/25, -0.3): section headings, optionally with a tabular aside in Ink Dim at 13.
- **Card Title** (600, 17-18, -0.2 to -0.4): card and group titles ("If someone pretends to be you", "Close the gaps").
- **Body** (400, 16/22): default copy in Ink Muted; the verdict runs at 15.5/21 centred, with the domain in 600 Ink and the gap count in 600 Blue Glow.
- **Small** (400, 14/19) and **Caption** (400, 12.5/16): secondary copy, row protocol lines, meta.
- **Label** (600, 11.5, +1.4 tracking, uppercase): the "OUT OF 100" unit under the score. It is a unit, not a section kicker.
- **Data** (JetBrains Mono 400, 12-13.5, tabular): email addresses, DNS hosts, TXT values, raw records, domain previews.

### Named Rules
**The Data Wears Mono Rule.** If the user might paste it into DNS or an address bar, set it in JetBrains Mono; everything else is the system face.

**The Tabular Rule.** Scores, points, counts and dates use tabular numerals so animated count-ups never jitter.

## Layout

One centred column, max 620 wide, with an 18 gutter on phones; iPad and web get the same column centred on black rather than a separate layout. The custom report nav (round back button, domain pill, round share button) sits on Void with a full-width hairline beneath it and the same 620 inner column at a 16 gutter.

Rhythm: 34 above section headings and 14 below; 20-22 between hero blocks and cards; 16 card padding; 12-14 inside rows and between stacked cards; list rows at least 64 tall with 14 horizontal padding and a 14 gap between icon tile, text and value. Grouped lists run their dividers edge to edge inside the card (negative card padding). The primary action is full width at the end of the group it acts on.

## Elevation & Depth

Surfaces are flat. Depth comes from tonal layering (Void → Graphite → Graphite High, with Well recessed inside cards) and hairline borders, not shadows. The only shadows are coloured glows under blue things, reading as emitted light.

### Shadow Vocabulary
- **Primary glow** (`shadowColor #2f6bff, opacity 0.4, radius 14, offset 0/6; Android elevation 6`): the primary pill button.
- **Capsule glow** (`shadowColor #2f6bff, opacity 0.45, radius 18, offset 0/8; elevation 8`): the search capsule on the Scan tab.
- **Hero light** (`radial-gradient(circle 170px, rgba(tone,0.34) → rgba(tone,0.10) 55% → 0)` on a 360 square, plus a 150 ring at 16% alpha): behind the shield plate.
- **Aurora** (`radial-gradient(ellipse 110% 38% at 50% 0%, rgba(47,107,255,0.22+) → 0)`): a faint blue light falling from the top edge of tab screens.

### Named Rules
**The Light-Not-Shadow Rule.** Nothing casts a neutral black shadow. If an element needs lift, it is either a tonal step up or it glows blue because it is the action.

## Shapes

Soft, continuous rounding throughout. Grouped cards and lists at 18; controls, wells, outcome bars and inputs at 12; icon tiles at 11 (36 square); everything that is a single action or a status is a full pill (primary button, grade pill, points badge, record tags, domain pill, ghost rescan button) or a circle (33 round nav buttons, status dots). Borders are platform hairlines; only tinted state containers and focused/errored inputs use a 1px border.

## Components

### Buttons
Tactile and certain: every button springs to 0.97 on press and ticks a selection haptic.
- **Shape:** full pill (999).
- **Primary:** Electric Blue top-lit gradient fill, Ink label at 600 15.5, 54 tall, 22 horizontal padding, optional trailing glyph, Primary glow. Busy state swaps the label for a white spinner at 75% opacity. One per group, full width.
- **Analyze (inside search capsule):** same fill, 12 radius, 48 tall, label plus arrow glyph.
- **Ghost / Rescan:** transparent, 1px Blue Glow border at 35%, Blue Glow label at 600 15, 44 tall.
- **Round:** 33 circles in Graphite High with a white 16-17 glyph (back, share).

### Chips
- **Grade pill:** Graphite High pill, 29 tall, a grade-coloured 8 dot, "Grade B · Posture" in 500 14 Ink.
- **Points badge:** Blue at 14% fill, 60% border, Blue Glow 600 13 tabular ("+18 pts").
- **Record tag:** "New record" in Blue Glow on blue tint, "Update" in Warn on yellow tint, 22 tall.
- **Grade chip (history):** rounded square (32% of size), 1.5 border and 8% tint in the grade colour, bold letter.

### Cards / Containers
- **Corner Style:** 18.
- **Background:** Graphite with a hairline Hairline Strong border.
- **Shadow Strategy:** none (see Elevation & Depth).
- **Internal Padding:** 16; grouped lists are padding-less with hairline row dividers and `overflow: hidden`.
- **Well:** recessed Well panel at 12 radius with a Hairline border for previews (the forged email).
- **Outcome bar:** 12 radius, 1px border, state tint; state glyph, result in 500 14 and DMARC evidence in mono 12 at 85%, wrapping as whole phrases.

### Inputs / Fields
- **Style:** Well fill, 12 radius, 1px Hairline Strong border, 48 tall, 16 text, Ink Dim placeholder.
- **Search capsule:** 60-tall Well interior inside an 18-radius shell whose 1.5 ring is lit by a slowly orbiting blue light (6s per turn); focus raises the light from 60% to full.
- **Error:** border (or capsule shell) turns Fail; message in Fail 13 below; an error haptic fires.

### Navigation
- **Report nav:** round back, centred domain pill (Graphite High, lock glyph in Blue Glow, domain in 600 16.5, green live dot), round share; hairline under the bar.
- **Tab bar:** Well at 94%, hairline top border, SF Symbols / Material Symbols at 22, labels 600 11; active Blue Glow, inactive Ink Dim.

### Gap Row (signature)
A grouped-list row: 36 blue icon tile, title in 500 15.5 Ink with the protocol line in 500 12 Ink Dim beneath, "+N" in 600 15 Blue Glow tabular, then a chevron. Tapping opens the lesson for that gap.

### Record Row (signature)
Label in 500 12 Ink Dim, value in mono 12.5/18 Ink, with a "Copy" affordance (glyph + 600 12 Blue Glow) that flips to a green "Copied" for 1.4s with a success haptic. Displayed values use non-breaking hyphens and joint break points; the copied value is always exact.

### Shield Hero (signature)
The 206 chrome shield plate on a 192 stage over the Verdict light, rising 24 and scaling from 0.9 over 900ms (expo out) then floating 6 on a 2.6s sine loop; the score counts up over 900ms (cubic out) and lands with a medium impact haptic. With Reduce Motion on, both are skipped and the final state shows immediately.

### Share Card
A 4:5 card (360×450, exported at 1080×1350) on Void: MailGuard wordmark, 150 shield over the Verdict light, domain, 84 score, grade pill, the outcome sentence in its state colour, and a "Public DNS only" foot.

## Do's and Don'ts

### Do:
- **Do** keep the ground true black (#000000) and step up to Graphite (#0f1115) and Graphite High (#16191f) for surfaces.
- **Do** reserve Electric Blue (#2f6bff) fills for the one primary action per group; use Blue Glow (#7aa2ff) for accent text and glyphs.
- **Do** set addresses, hosts and record values in JetBrains Mono with tabular numerals.
- **Do** use the platform system face and SF Symbols / Material Symbols via the shared Icon component.
- **Do** round cards at 18, controls at 12, and single actions and statuses as full pills.
- **Do** wrap every tappable element in the spring-and-haptic Tap, and honour Reduce Motion for looping or reveal motion.
- **Do** colour the hero light from the forgery outcome.

### Don't:
- **Don't** bring back the old violet/pink gradients or any second brand hue.
- **Don't** use neutral drop shadows on cards; depth is tonal plus hairline.
- **Don't** use state colours (green, yellow, orange, red) for decoration or branding.
- **Don't** add a web or display typeface for UI text; the system face carries it.
- **Don't** add more painted 3D objects; the shield plate is the only one.
