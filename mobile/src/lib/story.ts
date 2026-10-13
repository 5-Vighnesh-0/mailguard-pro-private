/**
 * The Scan tab's passport story: the website's recorded example and checkpoint
 * logic (frontend/src/lib/forgery.ts), trimmed to what the phone tells. The
 * records were captured from MailGuard's own results page on 12 October 2026.
 */

export const RECORDED_ON = "12 October 2026";

export const EXAMPLE = {
  domain: "github.com",
  spf: "v=spf1 ip4:192.30.252.0/22 include:spf.protection.outlook.com include:_netblocks.google.com include:_netblocks2.google.com include:mail.zendesk.com include:_spf.salesforce.com include:servers.mcsv.net include:mktomail.com include:sendgrid.net ip4:62.253.227.114 ip4:166.78.69.169 ip4:166.78.69.170 ip4:166.78.71.131 ~all",
  dmarc: "v=DMARC1; p=quarantine; sp=reject; pct=100; rua=mailto:dmarc@github.com; ruf=mailto:dmarc@github.com; fo=1",
  dkim: "7 selectors (selector1, k1, k2, k3…) · 2048-bit",
  mx: "0 github-com.mail.protection.outlook.com",
  score: 89,
  grade: "B",
};

export type SpfResult = "fail" | "softfail" | "neutral" | "pass";
export type Policy = "none" | "quarantine" | "reject";
export type Sender = "forger" | "forwarded";

/** What an SPF record says about a server it doesn't list. */
export function spfForUnlisted(record: string): SpfResult {
  const m = record.match(/(?:^|\s)([-~?+]?)all(?:\s|$)/i);
  const q = m ? m[1] || "+" : "?";
  return ({ "-": "fail", "~": "softfail", "?": "neutral", "+": "pass" } as const)[q as "-" | "~" | "?" | "+"];
}

export function dmarcPolicy(record: string): Policy | null {
  const p = record.match(/(?:^|;)\s*p=(\w+)/i)?.[1]?.toLowerCase();
  return p === "none" || p === "quarantine" || p === "reject" ? p : null;
}

/**
 * The three checkpoint stamps. Neither sender's server is in SPF; only the genuine
 * (forwarded) message carries the domain's DKIM signature. DMARC passes on aligned
 * SPF OR aligned DKIM (RFC 7489 section 4.2), otherwise the policy decides.
 */
export function gates(record: { spf: string; dmarc: string }, sender: Sender) {
  const spf = spfForUnlisted(record.spf);
  const dkim = sender === "forwarded" ? ("pass" as const) : ("none" as const);
  const dmarc = spf === "pass" || dkim === "pass";
  const p = dmarcPolicy(record.dmarc);
  const outcome = dmarc ? "inbox" : p === "reject" ? "rejected" : p === "quarantine" ? "spam" : "inbox";
  return { spf, dkim, dmarc, outcome } as const;
}

export const ROLLOUT: { policy: Policy; verb: string; gate: string | null }[] = [
  { policy: "none", verb: "Watch", gate: "Every real sender shows up in the rua reports, passing SPF or DKIM aligned." },
  { policy: "quarantine", verb: "Catch", gate: "A few weeks of clean reports: MailGuard's rollout suggests 2 to 4 weeks at quarantine." },
  { policy: "reject", verb: "Stop", gate: null },
];

if (__DEV__) {
  // shortcut: inline self-check instead of a test runner (the app has none); move to a test file if one is added
  const forger = gates(EXAMPLE, "forger");
  const fwd = gates(EXAMPLE, "forwarded");
  console.assert(forger.spf === "softfail" && !forger.dmarc && forger.outcome === "spam", "story: forger gates");
  console.assert(fwd.dmarc && fwd.outcome === "inbox", "story: forwarded passes on aligned DKIM");
  console.assert(spfForUnlisted("v=spf1 -all") === "fail" && dmarcPolicy("v=DMARC1; p=reject") === "reject", "story: parsers");
}
