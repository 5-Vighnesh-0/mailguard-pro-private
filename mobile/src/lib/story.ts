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
  recordedOn: RECORDED_ON,
};

export type Example = typeof EXAMPLE;

/** Recorded examples the story rotates through (same capture as the website's RECORDED). */
export const EXAMPLES: Example[] = [
  EXAMPLE,
  {
    domain: "stripe.com",
    spf: "v=spf1 ip4:198.2.180.60/32 ip4:13.111.2.227/32 include:spf1.stripe.com include:greenhouse-outbound-mail.stripe.com include:_spf.qualtrics.com ~all",
    dmarc: "v=DMARC1; p=reject; pct=100; fo=1; rua=mailto:dmarc-reports@stripe.com; ruf=mailto:dmarc-forensics@stripe.com;",
    dkim: "6 selectors (s1, s2, mandrill, cm…) · 2048-bit",
    mx: "10 aspmx.l.google.com",
    score: 96,
    grade: "A",
    recordedOn: RECORDED_ON,
  },
  // scanned with MailGuard's own scanner (app.py /api/scan)
  {
    domain: "paypal.com",
    spf: "v=spf1 include:pp._spf.paypal.com include:3ph1._spf.paypal.com include:3ph2._spf.paypal.com include:3ph3._spf.paypal.com include:3ph4._spf.paypal.com include:sendgrid.net include:aspmx.pardot.com ~all",
    dmarc: "v=DMARC1; p=reject; rua=mailto:d@rua.agari.com,mailto:dmarc_agg@vali.email; ruf=mailto:d@ruf.agari.com,mailto:MTc4Mzcw@ruf.vali.email",
    dkim: "2 selectors (s1, s2) \u00b7 2048-bit",
    mx: "10 mx1.paypalcorp.com",
    score: 96,
    grade: "A",
    recordedOn: "13 October 2026",
  },
  {
    domain: "google.com",
    spf: "v=spf1 include:_spf.google.com ~all",
    dmarc: "v=DMARC1; p=reject; rua=mailto:mailauth-reports@google.com",
    dkim: "1 selector (20251104) \u00b7 2048-bit",
    mx: "10 smtp.google.com",
    score: 96,
    grade: "A",
    recordedOn: "13 October 2026",
  },
  {
    domain: "microsoft.com",
    spf: "v=spf1 include:_spf-a.microsoft.com include:_spf-b.microsoft.com include:_spf-c.microsoft.com include:_spf-ssg-a.msft.net include:_spf1-meo.microsoft.com -all",
    dmarc: "v=DMARC1; p=reject; pct=100; rua=mailto:itex-rua@microsoft.com; ruf=mailto:itex-ruf@microsoft.com; fo=1",
    dkim: "2 selectors (selector2, s1024) \u00b7 1024-bit",
    mx: "10 microsoft-com.mail.protection.outlook.com",
    score: 96,
    grade: "A",
    recordedOn: "13 October 2026",
  },
  {
    domain: "apple.com",
    spf: "v=spf1 include:_spf.apple.com include:_spf-txn.apple.com ~all",
    dmarc: "v=DMARC1; p=quarantine; sp=reject; rua=mailto:d@rua.agari.com; ruf=mailto:d@ruf.agari.com;",
    dkim: "2 selectors (selector1, selector2) \u00b7 1024-bit",
    mx: "10 mx-in.g.apple.com",
    score: 85,
    grade: "B",
    recordedOn: "13 October 2026",
  },
  {
    domain: "cloudflare.com",
    spf: "v=spf1 ip4:199.15.212.0/22 ip4:173.245.48.0/20 include:_spf.google.com include:spf1.mcsv.net include:spf.mandrillapp.com include:mail.zendesk.com include:stspg-customer.com include:_spf.salesforce.com -all",
    dmarc: "v=DMARC1; p=reject; sp=reject; adkim=r; aspf=r; pct=100; rua=mailto:a1c47f179bc04efd8ee4dcd4d85dfc65@dmarc-reports.cloudflare.net,mailto:rua@cloudflare.com",
    dkim: "4 selectors (k1, s1, smtpapi, mandrill) \u00b7 2048-bit",
    mx: "5 mxa-canary.global.inbound.cf-emailsecurity.net",
    score: 100,
    grade: "A",
    recordedOn: "13 October 2026",
  },
  {
    domain: "linkedin.com",
    spf: "v=spf1 ip4:199.101.162.0/25 ip4:108.174.3.0/24 ip4:108.174.6.0/24 ip4:108.174.0.0/24 ip6:2620:109:c00d:104::/64 ip6:2620:109:c006:104::/64 ip6:2620:109:c003:104::/64 ip6:2620:119:50c0:207::/64 ip4:199.101.161.130 mx mx:docusign.net ~all",
    dmarc: "v=DMARC1; p=reject; rua=mailto:d@rua.agari.com,mailto:yfy3q-9359@rua.dmarc.emailanalyst.com; ruf=mailto:d@ruf.agari.com",
    dkim: "1 selector (google) \u00b7 1024-bit",
    mx: "10 mail-a.linkedin.com",
    score: 92,
    grade: "A",
    recordedOn: "13 October 2026",
  },
  {
    domain: "netflix.com",
    spf: "v=spf1 include:_spf_ipv4.netflix.com include:_spf.google.com include:amazonses.com include:servers.mcsv.net include:_spf.salesforce.com include:_spf.createsend.com -all",
    dmarc: "v=DMARC1; p=reject; fo=1; rua=mailto:netflix@rua.netcraft.com,mailto:dmarcreports@netflix.com,mailto:dmarc_agg@dmarc.250ok.net;ruf=mailto:netflix@ruf.netcraft.com,mailto:dmarcreports@netflix.com,mailto:dmarc_fr@dmarc.250ok.net",
    dkim: "4 selectors (k1, cm, zendesk1, zendesk2) \u00b7 2048-bit",
    mx: "1 aspmx.l.google.com",
    score: 100,
    grade: "A",
    recordedOn: "13 October 2026",
  },
  {
    domain: "amazon.com",
    spf: "v=spf1 include:spf1.amazon.com include:spf2.amazon.com include:amazonses.com -all",
    dmarc: "v=DMARC1;p=quarantine;pct=100;rua=mailto:report@dmarc.amazon.com;ruf=mailto:report@dmarc.amazon.com",
    dkim: "no common selector found",
    mx: "5 amazon-smtp.amazon.com",
    score: 85,
    grade: "B",
    recordedOn: "13 October 2026",
  },
];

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
