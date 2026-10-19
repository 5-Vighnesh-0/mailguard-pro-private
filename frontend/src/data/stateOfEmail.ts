/**
 * "State of email security, October 2026": the Tranco top 100,000 scan (17–19 Oct 2026).
 * Every figure comes from scripts/scan_stats.py on that scan; the full write-up with method and
 * caveats is docs/state-of-email-security-2026.md. Percentages are of the 72,720 mail domains
 * (a real MX) unless noted.
 */

export const REPORT = {
  scanned: 100_000,
  answered: 99_630,
  mailDomains: 72_720,
  scanDates: "17–19 October 2026",
  impersonable: 54.7,
  fullyProtected: 34.0,
  spfBroken: 5.4,
  noDmarc: 24.4,
  parkedLockedDown: 9.1, // non-mail domains with v=spf1 -all and p=reject
} as const;

/** Mail domains by Tranco rank band */
export const BY_RANK = [
  { band: "Top 100", n: 67, impersonable: 23.9, protected: 52.2, reject: 58.2 },
  { band: "101–1,000", n: 620, impersonable: 26.6, protected: 55.5, reject: 50.2 },
  { band: "1,001–10,000", n: 6_614, impersonable: 42.7, protected: 41.0, reject: 33.5 },
  { band: "10,001–100,000", n: 65_419, impersonable: 56.3, protected: 33.1, reject: 23.6 },
] as const;

/** DMARC policy of the mail domains; sums to 100 (the 18 unreadable policies round away) */
export const DMARC_MIX = [
  { key: "none-record", label: "No DMARC record", pct: 24.4 },
  { key: "p-none", label: "p=none (watching only)", pct: 28.3 },
  { key: "quarantine", label: "p=quarantine", pct: 22.5 },
  { key: "reject", label: "p=reject", pct: 24.8 },
] as const;

/** Beyond the basics: share of all mail domains vs the top 100 */
export const EXTRAS = [
  { label: "BIMI logo published", all: 6.7, top: 26.9 },
  { label: "DNSSEC signed", all: 9.7, top: 6.0 },
  { label: "TLS-RPT reports", all: 3.4, top: 14.9 },
  { label: "MTA-STS published", all: 2.8, top: 11.9 },
  { label: "MTA-STS enforced", all: 1.3, top: 6.0 },
] as const;

/** Counts across all 99,630 answered domains */
export const MISTAKES = [
  { count: 2_018, title: "SPF over 10 lookups", body: "Too many include: senders. Past 10 DNS lookups the whole record fails." },
  { count: 921, title: "Includes that point nowhere", body: "An include: of a domain with no SPF record, often a sender they stopped using." },
  { count: 801, title: "Two SPF records", body: "The standard allows one. With two, neither counts." },
  { count: 307, title: "Two DMARC records", body: "Receivers then apply no policy at all." },
  { count: 247, title: "Glued-together records", body: "A verification code pasted on with no space: -allgoogle-site-verification=… breaks the record." },
  { count: 186, title: "Broken records inside an include", body: "Like Yandex's shared record, which says ipv4: instead of ip4:. Every includer inherits the error." },
  { count: 18, title: "DMARC typos", body: "quarentine, quarantaine, rnone, p=100: a policy no inbox can read is ignored." },
] as const;
