/**
 * The landing story's checkpoint test and rollout ladder. Pure data and logic, no
 * network: the example records were captured from MailGuard's own scans
 * (12 and 13 October 2026, see each recordedOn) and are baked in.
 */

export const RECORDED_ON = "12 October 2026";

export interface RecordedExample {
  domain: string;
  spf: string;
  dmarc: string;
  dkim: string;
  dkimSelectors: string[];
  mx: string[];
  /** Score and grade MailGuard showed for this domain on the capture date. */
  score: number;
  grade: string;
  recordedOn: string;
}

export const RECORDED: RecordedExample[] = [
  {
    domain: "github.com",
    spf: "v=spf1 ip4:192.30.252.0/22 include:spf.protection.outlook.com include:_netblocks.google.com include:_netblocks2.google.com include:mail.zendesk.com include:_spf.salesforce.com include:servers.mcsv.net include:mktomail.com include:sendgrid.net ip4:62.253.227.114 ip4:166.78.69.169 ip4:166.78.69.170 ip4:166.78.71.131 ~all",
    dmarc: "v=DMARC1; p=quarantine; sp=reject; pct=100; rua=mailto:dmarc@github.com; ruf=mailto:dmarc@github.com; fo=1",
    dkim: "7 selectors, 2048-bit key",
    dkimSelectors: ["selector1", "k1", "k2", "k3", "s1", "s2", "smtpapi"],
    mx: ["0 github-com.mail.protection.outlook.com"],
    score: 89,
    grade: "B",
    recordedOn: RECORDED_ON,
  },
  {
    domain: "stripe.com",
    spf: "v=spf1 ip4:198.2.180.60/32 ip4:13.111.2.227/32 include:spf1.stripe.com include:greenhouse-outbound-mail.stripe.com include:_spf.qualtrics.com ~all",
    dmarc: "v=DMARC1; p=reject; pct=100; fo=1; rua=mailto:dmarc-reports@stripe.com; ruf=mailto:dmarc-forensics@stripe.com;",
    dkim: "6 selectors, 2048-bit key",
    dkimSelectors: ["s1", "s2", "mandrill", "cm", "zendesk1", "zendesk2"],
    mx: ["10 aspmx.l.google.com", "20 alt1.aspmx.l.google.com", "20 alt2.aspmx.l.google.com", "30 aspmx2.googlemail.com", "30 aspmx3.googlemail.com"],
    score: 96,
    grade: "A",
    recordedOn: RECORDED_ON,
  },
  // the Home story opens the next of these on every visit; scanned with MailGuard (app.py /api/scan)
  {
    domain: "paypal.com",
    spf: "v=spf1 include:pp._spf.paypal.com include:3ph1._spf.paypal.com include:3ph2._spf.paypal.com include:3ph3._spf.paypal.com include:3ph4._spf.paypal.com include:sendgrid.net include:aspmx.pardot.com ~all",
    dmarc: "v=DMARC1; p=reject; rua=mailto:d@rua.agari.com,mailto:dmarc_agg@vali.email; ruf=mailto:d@ruf.agari.com,mailto:MTc4Mzcw@ruf.vali.email",
    dkim: "2 selectors, 2048-bit key",
    dkimSelectors: ["s1", "s2"],
    mx: ["10 mx1.paypalcorp.com", "10 mx2.paypalcorp.com"],
    score: 96,
    grade: "A",
    recordedOn: "13 October 2026",
  },
  {
    domain: "google.com",
    spf: "v=spf1 include:_spf.google.com ~all",
    dmarc: "v=DMARC1; p=reject; rua=mailto:mailauth-reports@google.com",
    dkim: "1 selector, 2048-bit key",
    dkimSelectors: ["20251104"],
    mx: ["10 smtp.google.com"],
    score: 96,
    grade: "A",
    recordedOn: "13 October 2026",
  },
  {
    domain: "microsoft.com",
    spf: "v=spf1 include:_spf-a.microsoft.com include:_spf-b.microsoft.com include:_spf-c.microsoft.com include:_spf-ssg-a.msft.net include:_spf1-meo.microsoft.com -all",
    dmarc: "v=DMARC1; p=reject; pct=100; rua=mailto:itex-rua@microsoft.com; ruf=mailto:itex-ruf@microsoft.com; fo=1",
    dkim: "2 selectors, 1024-bit key",
    dkimSelectors: ["selector2", "s1024"],
    mx: ["10 microsoft-com.mail.protection.outlook.com"],
    score: 96,
    grade: "A",
    recordedOn: "13 October 2026",
  },
  {
    domain: "apple.com",
    spf: "v=spf1 include:_spf.apple.com include:_spf-txn.apple.com ~all",
    dmarc: "v=DMARC1; p=quarantine; sp=reject; rua=mailto:d@rua.agari.com; ruf=mailto:d@ruf.agari.com;",
    dkim: "2 selectors, 1024-bit key",
    dkimSelectors: ["selector1", "selector2"],
    mx: ["10 mx-in.g.apple.com", "20 mx-in-hfd.apple.com", "20 mx-in-ma.apple.com", "20 mx-in-rn.apple.com", "20 mx-in-sg.apple.com", "20 mx-in-vib.apple.com"],
    score: 85,
    grade: "B",
    recordedOn: "13 October 2026",
  },
  {
    domain: "cloudflare.com",
    spf: "v=spf1 ip4:199.15.212.0/22 ip4:173.245.48.0/20 include:_spf.google.com include:spf1.mcsv.net include:spf.mandrillapp.com include:mail.zendesk.com include:stspg-customer.com include:_spf.salesforce.com -all",
    dmarc: "v=DMARC1; p=reject; sp=reject; adkim=r; aspf=r; pct=100; rua=mailto:a1c47f179bc04efd8ee4dcd4d85dfc65@dmarc-reports.cloudflare.net,mailto:rua@cloudflare.com",
    dkim: "4 selectors, 2048-bit key",
    dkimSelectors: ["k1", "s1", "smtpapi", "mandrill"],
    mx: ["5 mxa-canary.global.inbound.cf-emailsecurity.net", "5 mxb-canary.global.inbound.cf-emailsecurity.net", "10 mxa.global.inbound.cf-emailsecurity.net", "10 mxb.global.inbound.cf-emailsecurity.net"],
    score: 100,
    grade: "A",
    recordedOn: "13 October 2026",
  },
  {
    domain: "linkedin.com",
    spf: "v=spf1 ip4:199.101.162.0/25 ip4:108.174.3.0/24 ip4:108.174.6.0/24 ip4:108.174.0.0/24 ip6:2620:109:c00d:104::/64 ip6:2620:109:c006:104::/64 ip6:2620:109:c003:104::/64 ip6:2620:119:50c0:207::/64 ip4:199.101.161.130 mx mx:docusign.net ~all",
    dmarc: "v=DMARC1; p=reject; rua=mailto:d@rua.agari.com,mailto:yfy3q-9359@rua.dmarc.emailanalyst.com; ruf=mailto:d@ruf.agari.com",
    dkim: "1 selector, 1024-bit key",
    dkimSelectors: ["google"],
    mx: ["10 mail-a.linkedin.com", "10 mail-c.linkedin.com", "10 mail-d.linkedin.com", "20 mail.linkedin.com"],
    score: 92,
    grade: "A",
    recordedOn: "13 October 2026",
  },
  {
    domain: "netflix.com",
    spf: "v=spf1 include:_spf_ipv4.netflix.com include:_spf.google.com include:amazonses.com include:servers.mcsv.net include:_spf.salesforce.com include:_spf.createsend.com -all",
    dmarc: "v=DMARC1; p=reject; fo=1; rua=mailto:netflix@rua.netcraft.com,mailto:dmarcreports@netflix.com,mailto:dmarc_agg@dmarc.250ok.net;ruf=mailto:netflix@ruf.netcraft.com,mailto:dmarcreports@netflix.com,mailto:dmarc_fr@dmarc.250ok.net",
    dkim: "4 selectors, 2048-bit key",
    dkimSelectors: ["k1", "cm", "zendesk1", "zendesk2"],
    mx: ["1 aspmx.l.google.com", "5 alt1.aspmx.l.google.com", "5 alt2.aspmx.l.google.com", "10 aspmx2.googlemail.com", "10 aspmx3.googlemail.com"],
    score: 100,
    grade: "A",
    recordedOn: "13 October 2026",
  },
  {
    domain: "amazon.com",
    spf: "v=spf1 include:spf1.amazon.com include:spf2.amazon.com include:amazonses.com -all",
    dmarc: "v=DMARC1;p=quarantine;pct=100;rua=mailto:report@dmarc.amazon.com;ruf=mailto:report@dmarc.amazon.com",
    dkim: "no selector found among common names",
    dkimSelectors: [],
    mx: ["5 amazon-smtp.amazon.com"],
    score: 85,
    grade: "B",
    recordedOn: "13 October 2026",
  },
];

export type SpfResult = "fail" | "softfail" | "neutral" | "pass";
export type Policy = "none" | "quarantine" | "reject";

/** What an SPF record says about a server it doesn't list (the forger's 198.51.100.42). */
export function spfForUnlisted(record: string): SpfResult {
  const m = record.match(/(?:^|\s)([-~?+]?)all(?:\s|$)/i);
  const q = m ? m[1] || "+" : "?";
  return ({ "-": "fail", "~": "softfail", "?": "neutral", "+": "pass" } as const)[q as "-" | "~" | "?" | "+"];
}

export function dmarcTags(record: string): Record<string, string> {
  const tags: Record<string, string> = {};
  for (const kv of record.split(";")) {
    const i = kv.indexOf("=");
    if (i > 0) tags[kv.slice(0, i).trim().toLowerCase()] = kv.slice(i + 1).trim().toLowerCase();
  }
  return tags;
}

export function dmarcPolicy(record: string): Policy | null {
  if (!/^v=DMARC1\s*(;|$)/i.test(record.trim())) return null;
  const p = dmarcTags(record).p;
  return p === "none" || p === "quarantine" || p === "reject" ? p : null;
}

export type Outcome = "rejected" | "spam" | "inbox";

/**
 * Where a forged message from the domain ends up, as the published policy asks.
 * The forgery can't pass aligned SPF or DKIM, so DMARC fails and the policy decides.
 */
export function forgeryOutcome(dmarc: string): Outcome {
  const p = dmarcPolicy(dmarc);
  return p === "reject" ? "rejected" : p === "quarantine" ? "spam" : "inbox";
}

export interface RolloutStep {
  policy: Policy;
  verb: string;
  what: string;
  forged: string;
  /** What has to be true before moving to the next step. */
  gate: string | null;
}

/**
 * DMARC passes when SPF or DKIM passes *aligned* with the From domain. A forger
 * sending from an unlisted server without the domain's key gets neither.
 */
export function dmarcPasses(alignedSpfPass: boolean, alignedDkimPass: boolean): boolean {
  return alignedSpfPass || alignedDkimPass;
}

export const ROLLOUT: RolloutStep[] = [
  {
    policy: "none",
    verb: "Watch",
    what: "Aggregate (rua) reports start arriving. Nothing is blocked yet.",
    forged: "Forged mail is still delivered.",
    gate: "Every real sender you rely on shows up in the reports, passing SPF or DKIM aligned.",
  },
  {
    policy: "quarantine",
    verb: "Catch",
    what: "Mail that fails DMARC goes to spam while you keep reading reports.",
    forged: "Forged mail lands in the spam folder.",
    gate: "A few weeks of clean reports. MailGuard's rollout suggests 2 to 4 weeks at quarantine.",
  },
  {
    policy: "reject",
    verb: "Stop",
    what: "Receivers refuse mail that fails DMARC.",
    forged: "Forged mail is refused at the door.",
    gate: null,
  },
];

/** Index of the next step after `policy`, or -1 when already at reject. */
export function nextStep(policy: Policy): number {
  const i = ROLLOUT.findIndex((s) => s.policy === policy);
  return i < ROLLOUT.length - 1 ? i + 1 : -1;
}

/** Who actually sent the message that claims billing@<domain>. */
export type Sender = "forger" | "forwarded";

export const SENDERS: Record<Sender, { label: string; detail: string }> = {
  forger: { label: "Forger", detail: "sends from 198.51.100.42 with no signing key" },
  forwarded: { label: "Genuine, forwarded", detail: "a real message relayed by a forwarder: the relay isn't in SPF, the DKIM signature survives" },
};

export interface Gates {
  spf: SpfResult;
  dkim: "pass" | "none";
  dmarc: boolean;
  outcome: Outcome;
}

/**
 * The three checkpoint stamps. Neither sender's server is listed in SPF, so SPF
 * gives the record's qualifier for an unlisted host. Only the genuine message
 * carries the domain's DKIM signature, and DMARC passes on aligned SPF OR
 * aligned DKIM (RFC 7489 section 4.2).
 */
export function gates(ex: RecordedExample, sender: Sender): Gates {
  const spf = spfForUnlisted(ex.spf);
  const dkim = sender === "forwarded" ? "pass" : "none";
  const dmarc = dmarcPasses(spf === "pass", dkim === "pass");
  return { spf, dkim, dmarc, outcome: dmarc ? "inbox" : forgeryOutcome(ex.dmarc) };
}
