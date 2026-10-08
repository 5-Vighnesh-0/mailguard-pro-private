import type { ScanReport } from "./types";

// Same rules and wording as frontend/src/pages/Compare.tsx (rows / MATRIX), so both show identical verdicts
export type Tone = "good" | "warn" | "fail" | "neutral";
export type Cell = { text: string; tone: Tone; ok: boolean | null };

export const MAX_COMPARE = 4;

export const PRESETS = [
  { label: "Payments", domains: ["stripe.com", "paypal.com", "adobe.com"] },
  { label: "Dev platforms", domains: ["github.com", "discord.com", "slack.com"] },
  { label: "Big tech", domains: ["google.com", "microsoft.com", "apple.com", "amazon.com"] },
];

export const MATRIX = [
  { key: "spf", name: "SPF lookups", rfc: "RFC 7208" },
  { key: "dmarc", name: "DMARC policy", rfc: "RFC 7489" },
  { key: "dkim", name: "DKIM key", rfc: "RFC 6376" },
  { key: "mx", name: "MX redundancy", rfc: "RFC 5321" },
  { key: "blacklist", name: "Blocklists", rfc: "DNSBL" },
] as const;

export type MatrixKey = (typeof MATRIX)[number]["key"];

export function cells(r: ScanReport): Record<MatrixKey, Cell> {
  const res = r.results;
  const spf = res.spf.analysis;
  const lookups = spf.lookup_count ?? 0;
  const limit = spf.lookup_limit ?? 10;
  const pol = res.dmarc.analysis.policy;
  const listed = res.blacklist?.analysis.blacklisted?.length ?? 0;
  const bits = res.dkim.analysis.best_key_length ?? 0;
  return {
    spf: !res.spf.exists
      ? { text: "Missing", tone: "fail", ok: false }
      : { text: `${lookups} / ${limit}`, tone: lookups >= limit ? "fail" : lookups >= 8 ? "warn" : "good", ok: lookups < limit },
    dmarc: !res.dmarc.exists
      ? { text: "Missing", tone: "fail", ok: false }
      : { text: `p=${pol}${res.dmarc.analysis.percentage !== 100 ? ` ${res.dmarc.analysis.percentage}%` : ""}`, tone: pol === "reject" ? "good" : pol === "quarantine" ? "warn" : "fail", ok: pol === "reject" },
    dkim: !res.dkim.exists ? { text: "Not found", tone: "neutral", ok: false } : { text: `${bits || "?"}-bit`, tone: bits >= 2048 ? "good" : "warn", ok: bits >= 2048 },
    mx: !res.mx.exists
      ? { text: "No MX", tone: "fail", ok: false }
      : { text: `${res.mx.analysis.server_count ?? 0} host${res.mx.analysis.server_count === 1 ? "" : "s"}`, tone: res.mx.analysis.redundant ? "good" : "warn", ok: !!res.mx.analysis.redundant },
    blacklist: !res.blacklist ? { text: "—", tone: "neutral", ok: null } : listed ? { text: `Listed ${listed}`, tone: "fail", ok: false } : { text: "Clean", tone: "good", ok: true },
  };
}
