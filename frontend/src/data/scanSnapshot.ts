import type { BenchmarkRow } from "../lib/types";

// Real scans (repo root eval_reference.json, cross-checked against checkdmarc
// with 100% agreement), used when the live benchmark API is unavailable.
// Refresh: venv/bin/python eval_reference.py, then update the rows below.
export const SNAPSHOT_DATE = "7 Oct 2026";
// Median full scan / cached re-check from eval_dns.py (24 Sep 2026)
export const SNAPSHOT_MEDIAN_MS = { cold: 2245, warm: 18 };

type Row = Pick<BenchmarkRow, "domain" | "score" | "grade" | "dmarc_policy">;

export const SNAPSHOT: Row[] = (
  [
    ["adobe.com", 100, "A", "reject"],
    ["discord.com", 100, "A", "reject"],
    ["netflix.com", 100, "A", "reject"],
    ["slack.com", 100, "A", "reject"],
    ["youtube.com", 100, "A", "reject"],
    ["google.com", 96, "A", "reject"],
    ["instagram.com", 96, "A", "reject"],
    ["microsoft.com", 96, "A", "reject"],
    ["paypal.com", 96, "A", "reject"],
    ["salesforce.com", 96, "A", "reject"],
    ["shopify.com", 96, "A", "reject"],
    ["zoom.us", 96, "A", "reject"],
    ["wikipedia.org", 95, "A", "reject"],
    ["facebook.com", 94, "A", "reject"],
    ["dropbox.com", 92, "A", "reject"],
    ["linkedin.com", 92, "A", "reject"],
    ["github.com", 89, "B", "quarantine"],
    ["amazon.com", 85, "B", "quarantine"],
    ["apple.com", 85, "B", "quarantine"],
    ["twitter.com", 75, "C", "reject"],
  ] as const
).map(([domain, score, grade, dmarc_policy]) => ({ domain, score, grade, dmarc_policy }));
