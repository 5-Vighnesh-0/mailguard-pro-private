// Turns a scan report into the rows shown on the results screen.
// Mirrors buildRows/PointsToGain in frontend/src/pages/Results.tsx.
import type { ComponentKey, ScanReport } from "./types";

export type Tone = "pass" | "info" | "warn" | "fail" | "neutral";

export interface CheckRow {
  key: string;
  name: string;
  desc: string;
  pct: number;
  value: string;
  /** Replaces desc when the check isn't passing */
  state?: string;
  tone: Tone;
  ok: boolean;
  /** recommendation.source values that belong to this row */
  sources: string[];
  /** Learn screen id */
  learn: string;
}

export const LAYERS: { key: ComponentKey; name: string; desc: string }[] = [
  { key: "spf", name: "SPF", desc: "Sender Policy Framework" },
  { key: "dkim", name: "DKIM", desc: "Cryptographic signatures" },
  { key: "dmarc", name: "DMARC", desc: "Policy & reporting" },
  { key: "mx", name: "MX", desc: "Mail exchangers" },
  { key: "dnssec", name: "DNSSEC", desc: "Signed DNS zone" },
  { key: "tlsrpt", name: "TLS-RPT", desc: "SMTP TLS reporting" },
  { key: "bimi", name: "BIMI", desc: "Brand indicators" },
  { key: "mtasts", name: "MTA-STS / DANE", desc: "Enforced TLS for inbound mail" },
];

export const toneFor = (pct: number): Tone => (pct >= 85 ? "pass" : pct >= 60 ? "info" : pct > 0 ? "warn" : "fail");

export function buildRows(report: ScanReport): { scored: CheckRow[]; health: CheckRow[] } {
  const { components: comps, breakdown, excluded = [] } = report.overall;
  const res = report.results;
  const pctOf = (r?: { score: number; max_score: number }) => (r && r.max_score ? (r.score / r.max_score) * 100 : 0);
  const scored: CheckRow[] = [];

  for (const l of LAYERS) {
    const unverified = l.key === "dkim" && !!report.overall.dkim_unverified;
    const unavailable = !unverified && excluded.includes(l.key);
    const pts = unverified ? "Unverified" : unavailable ? "Unavailable" : breakdown ? `${breakdown[l.key].earned} / ${breakdown[l.key].weight} pts` : `${Math.round(comps[l.key].percentage)}%`;
    const state = unverified ? "Selector not found" : unavailable ? "Check didn't complete" : "Not configured";

    if (l.key !== "mtasts") {
      const pct = comps[l.key].percentage;
      scored.push({ key: l.key, name: l.name, desc: l.desc, pct, value: pts, state: pct > 0 ? undefined : state, tone: pct > 0 ? toneFor(pct) : unverified ? "info" : "neutral", ok: pct > 0, sources: [l.key], learn: l.key });
      continue;
    }

    // MTA-STS and DANE share one 5-point slot; the stronger one earns it
    const mts = pctOf(res.mtasts);
    const dane = pctOf(res.dane);
    const winner = dane > mts ? "dane" : "mtasts";
    for (const [key, name, desc, pct] of [
      ["mtasts", "MTA-STS", "Enforced TLS via HTTPS policy", mts],
      ["dane", "DANE", "Enforced TLS via DNSSEC TLSA", dane],
    ] as const) {
      const shared = key !== winner && comps.mtasts.percentage > 0;
      scored.push({
        key,
        name,
        desc,
        pct,
        value: unavailable ? "Unavailable" : key === winner ? pts : shared ? `slot via ${winner === "dane" ? "DANE" : "MTA-STS"}` : `0 / ${breakdown?.mtasts.weight ?? 5} pts`,
        state: pct > 0 ? undefined : unavailable ? state : "Not configured",
        tone: pct > 0 ? toneFor(pct) : "neutral",
        ok: pct > 0,
        sources: [key],
        learn: key,
      });
    }
  }

  const health: CheckRow[] = [];
  const bl = res.blacklist;
  if (bl) {
    const listed = bl.analysis.blacklisted?.length ?? 0;
    const err = !!bl.analysis.error;
    health.push({
      key: "blacklist",
      name: "Blocklists",
      desc: `${bl.analysis.ips_checked ?? 0} MX IPs vs ${bl.analysis.lists_checked?.length ?? 4} DNSBLs`,
      pct: err ? 0 : 100,
      value: err ? "Unavailable" : listed ? `Listed (${listed})` : "Clean",
      state: err ? "Check didn't complete" : listed ? "Mail server on a blocklist · caps grade" : undefined,
      tone: err ? "neutral" : listed ? "fail" : "pass",
      ok: !err && !listed,
      sources: ["blacklist"],
      learn: "blacklist",
    });
  }
  const ptr = res.ptr;
  if (ptr) {
    const err = !!ptr.analysis.error;
    const pct = err || !ptr.exists ? 0 : pctOf(ptr);
    health.push({
      key: "ptr",
      name: "PTR",
      desc: "Reverse DNS for mail servers",
      pct,
      value: err ? "Unavailable" : !ptr.exists ? "No MX IPs" : `${ptr.score} / ${ptr.max_score} confirmed`,
      state: err ? "Check didn't complete" : !ptr.exists ? "Not applicable" : pct < 100 ? "Reverse DNS doesn't match" : undefined,
      tone: pct > 0 ? toneFor(pct) : "neutral",
      ok: pct > 0,
      sources: ["ptr"],
      learn: "ptr",
    });
  }
  return { scored, health };
}

/** Scored layers still missing points, biggest gain first. */
export function pointsToGain(report: ScanReport) {
  const { breakdown, excluded = [] } = report.overall;
  if (!breakdown) return [];
  return LAYERS.filter((l) => !excluded.includes(l.key))
    .map((l) => ({ ...l, gain: Math.round((breakdown[l.key].weight - breakdown[l.key].earned) * 10) / 10, partly: breakdown[l.key].earned > 0 }))
    .filter((l) => l.gain >= 0.5)
    .sort((a, b) => b.gain - a.gain);
}

// Same wording as postureLabel in frontend/src/lib/format.ts
export function postureLabel(grade: string): { label: string; blurb: string } {
  switch (grade) {
    case "A":
      return { label: "Strong protection", blurb: "Enforced policies across the core protocols. Keep monitoring reports." };
    case "B":
      return { label: "Good protection", blurb: "Core protocols are in place. A few hardening steps remain." };
    case "C":
      return { label: "Moderate protection", blurb: "The basics exist, but gaps leave room for spoofing or delivery problems." };
    case "D":
      return { label: "Needs attention", blurb: "Important protections are missing or only partly enforced." };
    default:
      return { label: "At risk", blurb: "Your domain can likely be spoofed. Start with the priority fixes below." };
  }
}

export const SCAN_STEPS = ["SPF", "DKIM", "DMARC", "MX", "DNSSEC", "TLS-RPT", "BIMI", "MTA-STS", "DANE", "Reverse DNS", "Blocklists"];

/** Outcome-first names for the "Close the gaps" list (protocol shown as the subtitle). */
export const GAP_COPY: Record<string, { title: string; protocol: string; ios: string; material: string }> = {
  spf: { title: "Tighten your sender list", protocol: "SPF", ios: "list.bullet.rectangle", material: "list_alt" },
  dkim: { title: "Sign your outgoing mail", protocol: "DKIM", ios: "signature", material: "draw" },
  dmarc: { title: "Tell inboxes to reject fakes", protocol: "DMARC", ios: "hand.raised", material: "block" },
  mx: { title: "Fix your mail servers", protocol: "MX", ios: "server.rack", material: "dns" },
  dnssec: { title: "Sign your DNS", protocol: "DNSSEC", ios: "externaldrive.badge.checkmark", material: "storage" },
  tlsrpt: { title: "Get TLS failure reports", protocol: "TLS-RPT", ios: "doc.text.magnifyingglass", material: "summarize" },
  bimi: { title: "Show your logo in inboxes", protocol: "BIMI", ios: "seal", material: "verified" },
  mtasts: { title: "Force encrypted delivery", protocol: "MTA-STS / DANE", ios: "lock.shield", material: "encrypted" },
};

export type Tone3 = "pass" | "warn" | "fail";

/**
 * What a receiver like Gmail does with mail forged as this domain, read from
 * the domain's real DMARC record (receivers follow the published policy).
 */
export function forgeryOutcome(report: ScanReport): { tone: Tone3; result: string; detail: string; verdict: string } {
  const d = report.results.dmarc;
  const policy = (d.exists ? d.analysis.policy : null) ?? null;
  const pct = d.analysis.percentage ?? 100;
  const dom = report.domain;
  if (policy === "reject" && pct >= 100) return { tone: "pass", result: "Gmail rejects it", detail: "DMARC p=reject", verdict: `Most emails forged as ${dom} get rejected.` };
  if (policy === "reject" || policy === "quarantine")
    return {
      tone: "warn",
      result: policy === "reject" ? "Gmail rejects most of it" : "Gmail sends it to spam",
      detail: `DMARC p=${policy}${pct < 100 ? ` pct=${pct}` : ""}`,
      verdict: policy === "reject" ? `Most emails forged as ${dom} get rejected, but not all.` : `Emails forged as ${dom} land in spam, not the inbox.`,
    };
  return {
    tone: "fail",
    result: "It can reach the inbox",
    detail: d.exists ? `DMARC p=${policy ?? "none"}` : "No DMARC record",
    verdict: `Emails forged as ${dom} can reach people’s inboxes.`,
  };
}

/** "just now", "3 min ago", "5 h ago", "2 days ago" */
export function timeAgo(epochSeconds: number): string {
  const s = Math.max(0, Date.now() / 1000 - epochSeconds);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/** Plain-text report a founder can forward (score, what forgery does, the open gaps). */
export function shareSummary(report: ScanReport): string {
  const o = report.overall;
  const out = forgeryOutcome(report);
  const gains = pointsToGain(report);
  const lines = [
    `${report.domain}: MailGuard score ${o.overall_score}/100 (Grade ${o.grade}, ${postureLabel(o.grade).label})`,
    `If someone forges an email as ${report.domain}: ${out.result} (${out.detail}).`,
  ];
  if (gains.length) {
    lines.push("", `${gains.length} gap${gains.length === 1 ? "" : "s"} to close (+${Math.round(gains.reduce((n, g) => n + g.gain, 0))} pts):`);
    for (const g of gains) lines.push(`• ${GAP_COPY[g.key].title} (${GAP_COPY[g.key].protocol}) +${g.gain}`);
  }
  lines.push("", "Checked with MailGuard (public DNS only).");
  return lines.join("\n");
}
