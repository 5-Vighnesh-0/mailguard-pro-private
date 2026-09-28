import type { BenchmarkRow } from "../lib/types";

// Real scans (repo root eval_reference.json, cross-checked against checkdmarc
// with 100% agreement), used when the live benchmark API is unavailable.
// Refresh: venv/bin/python eval_reference.py, then update the rows below.
export const SNAPSHOT_DATE = "28 Sep 2026";
// Median full scan / cached re-check from eval_dns.py (24 Sep 2026)
export const SNAPSHOT_MEDIAN_MS = { cold: 2245, warm: 18 };

type Row = Pick<BenchmarkRow, "domain" | "score" | "grade" | "dmarc_policy" | "dnssec">;

export const SNAPSHOT: Row[] = (
  [
    ["discord.com", 89, "B", "reject", true],
    ["google.com", 87, "B", "reject", false],
    ["microsoft.com", 87, "B", "reject", false],
    ["paypal.com", 87, "B", "reject", true],
    ["salesforce.com", 86, "B", "reject", true],
    ["adobe.com", 85, "B", "reject", false],
    ["slack.com", 85, "B", "reject", true],
    ["linkedin.com", 84, "B", "reject", false],
    ["facebook.com", 82, "B", "reject", false],
    ["shopify.com", 82, "B", "reject", false],
    ["zoom.us", 82, "B", "reject", false],
    ["youtube.com", 80, "B", "reject", false],
    ["netflix.com", 80, "B", "reject", false],
    ["dropbox.com", 79, "C", "reject", false],
    ["instagram.com", 77, "C", "reject", false],
    ["apple.com", 73, "C", "quarantine", false],
    ["github.com", 71, "C", "quarantine", false],
    ["wikipedia.org", 71, "C", "reject", false],
    ["amazon.com", 70, "C", "quarantine", false],
    ["twitter.com", 60, "D", "reject", false],
  ] as const
).map(([domain, score, grade, dmarc_policy, dnssec]) => ({ domain, score, grade, dmarc_policy, dnssec }));
