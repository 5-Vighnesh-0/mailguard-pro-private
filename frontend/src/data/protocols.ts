export type TokenKind = "prefix" | "mechanism" | "qualifier" | "tag";

export interface Protocol {
  id: string;
  short: string;
  name: string;
  rfc: string;
  rfcUrl: string;
  layer: string;
  host: string;
  tagline: string;
  intro: string[];
  analogy: string;
  facts: [string, string][];
  tokens: { text: string; kind: TokenKind; label: string; desc: string }[];
  table?: { title: string; cols: string[]; rows: string[][] };
  outcomes: { name: string; tone: "pass" | "fail" | "warn" | "info" | "neutral" }[];
  mistakes: { level: "critical" | "high" | "medium"; title: string; tag: string; body: string; fix: string }[];
  checklist: string[];
  example: string;
  keywords: string;
}

export const PROTOCOLS: Protocol[] = [
  {
    id: "spf",
    short: "SPF",
    name: "Sender Policy Framework",
    rfc: "RFC 7208",
    rfcUrl: "https://www.rfc-editor.org/rfc/rfc7208",
    layer: "Transport perimeter",
    host: "@ (domain apex) TXT",
    tagline: "A DNS-published list of the servers allowed to send mail for your domain.",
    intro: [
      "When a receiving mail server (MTA) accepts a message, it looks at the envelope sender from the SMTP MAIL FROM command (also called the Return-Path) and fetches that domain's SPF record from DNS.",
      "The record lists IP ranges (ip4:, ip6:) and other domains to trust (include:). The receiver checks whether the connecting IP matches, then applies the qualifier on the final all mechanism to anything that doesn't.",
    ],
    analogy: "A guest list at the door. Only servers on the list get in under your name.",
    facts: [
      ["RFC", "7208 (2014)"],
      ["DNS record", "TXT at apex"],
      ["Evaluates", "RFC5321.MailFrom"],
      ["Max DNS lookups", "10"],
      ["Max void lookups", "2"],
    ],
    tokens: [
      { text: "v=spf1", kind: "prefix", label: "Prefix", desc: "Version tag. Must come first; two v=spf1 records on one name is a PermError." },
      { text: "include:_spf.google.com", kind: "mechanism", label: "Mechanism", desc: "Delegates to another domain's SPF. Costs 1 lookup plus everything that record needs." },
      { text: "ip4:198.51.100.0/24", kind: "mechanism", label: "Mechanism", desc: "Authorizes an IPv4 range directly. Costs no DNS lookups." },
      { text: "-all", kind: "qualifier", label: "Qualifier", desc: "Hard fail. Anything not matched above should be rejected." },
    ],
    table: {
      title: "Qualifier reference",
      cols: ["Qualifier", "Result", "Receiver action", "Guidance"],
      rows: [
        ["+", "Pass", "Deliver", "The default if no qualifier is written (ip4: = +ip4:). Never use +all."],
        ["-", "Fail", "Reject at SMTP", "Recommended on all once every sender is listed."],
        ["~", "SoftFail", "Accept, mark as spam", "OK while you inventory senders; weak as a permanent setting."],
        ["?", "Neutral", "No assertion", "Offers no protection. Avoid."],
      ],
    },
    outcomes: [
      { name: "Pass", tone: "pass" },
      { name: "Fail", tone: "fail" },
      { name: "SoftFail", tone: "warn" },
      { name: "Neutral", tone: "info" },
      { name: "PermError", tone: "fail" },
      { name: "TempError", tone: "neutral" },
    ],
    mistakes: [
      { level: "high", tag: "PermError", title: "Exceeding the 10 DNS lookup limit (§ 4.6.4)", body: "Every include:, a, mx, ptr, exists and redirect counts toward a budget of 10, including nested ones. On the 11th, receivers must stop and return PermError, which fails SPF for all your mail.", fix: "Flatten includes into ip4:/ip6: ranges, or drop senders you no longer use." },
      { level: "medium", tag: "Policy leak", title: "Leaving ~all in place indefinitely", body: "SoftFail is fine while you discover senders, but left permanently it lets spoofed mail land in junk folders instead of being rejected.", fix: "Switch to -all once all outbound mail streams are listed." },
      { level: "critical", tag: "PermError", title: "Publishing multiple SPF records", body: "A domain must not have more than one TXT record starting with v=spf1. With two, receivers return PermError immediately.", fix: "Merge all mechanisms into one record." },
    ],
    checklist: ["List every service that sends mail as you (workspace, CRM, ESPs)", "Flatten nested includes to stay under 10 lookups", "Test with a recursive SPF checker", "Change the qualifier from ~all to -all", "Align Return-Path with your From domain (for DMARC)"],
    example: "v=spf1 include:_spf.google.com ip4:198.51.100.0/24 -all",
    keywords: "spf sender policy include ip4 ip6 all lookup permerror softfail mailfrom return-path",
  },
  {
    id: "dkim",
    short: "DKIM",
    name: "DomainKeys Identified Mail",
    rfc: "RFC 6376",
    rfcUrl: "https://www.rfc-editor.org/rfc/rfc6376",
    layer: "Payload integrity",
    host: "<selector>._domainkey TXT",
    tagline: "A cryptographic signature proving a message came from your domain and wasn't altered.",
    intro: [
      "Your outbound mail server signs selected headers and the body with a private key and adds a DKIM-Signature header. The s= tag names a selector and d= names the signing domain.",
      "The receiver fetches the public key from <selector>._domainkey.<domain> and verifies the signature. Because it's tied to the message rather than the path, DKIM usually survives forwarding, unlike SPF.",
    ],
    analogy: "A wax seal on a letter. If it's intact and matches your crest, nobody tampered with it.",
    facts: [
      ["RFC", "6376 (2011)"],
      ["DNS record", "TXT at selector"],
      ["Recommended key", "RSA 2048-bit"],
      ["Hash", "SHA-256"],
      ["Rotation", "Every 6–12 months"],
    ],
    tokens: [
      { text: "v=DKIM1", kind: "prefix", label: "Prefix", desc: "Version tag. Optional but recommended; must come first if present." },
      { text: "k=rsa", kind: "tag", label: "Key type", desc: "Key algorithm. rsa is universal; ed25519 is newer and not supported everywhere." },
      { text: "p=MIIBIjANBgkq…", kind: "tag", label: "Public key", desc: "Base64 public key. An empty p= revokes the key." },
      { text: "t=y", kind: "qualifier", label: "Flag", desc: "Testing mode. Receivers may ignore failures. Remove it in production." },
    ],
    table: {
      title: "Signature tags (DKIM-Signature header)",
      cols: ["Tag", "Meaning", "Example", "Notes"],
      rows: [
        ["d=", "Signing domain", "d=example.com", "Must align with From for DMARC."],
        ["s=", "Selector", "s=google", "Points to the DNS key record."],
        ["a=", "Algorithm", "a=rsa-sha256", "rsa-sha1 is deprecated."],
        ["h=", "Signed headers", "h=from:to:subject", "Must include From."],
      ],
    },
    outcomes: [
      { name: "Pass", tone: "pass" },
      { name: "Fail", tone: "fail" },
      { name: "Neutral", tone: "info" },
      { name: "None", tone: "neutral" },
      { name: "PermError", tone: "fail" },
      { name: "TempError", tone: "neutral" },
    ],
    mistakes: [
      { level: "high", tag: "Weak crypto", title: "Using 1024-bit or smaller keys", body: "1024-bit RSA is within reach of well-resourced attackers, and some receivers already treat it as weak.", fix: "Generate a 2048-bit key under a new selector, publish it, then switch signing over." },
      { level: "medium", tag: "Testing", title: "Leaving t=y in production", body: "Testing mode tells receivers not to treat verification failures seriously, so the protection doesn't count.", fix: "Remove t=y once signatures verify reliably." },
      { level: "medium", tag: "Alignment", title: "Third-party senders signing with their own domain", body: "If your ESP signs with d=esp.com instead of your domain, DKIM passes but doesn't align with your From for DMARC.", fix: "Set up custom-domain DKIM in each ESP so d= is your domain." },
    ],
    checklist: ["Enable DKIM signing on every sending platform", "Use 2048-bit RSA keys", "Sign with your own domain (d= aligned)", "Remove t=y testing flag", "Plan key rotation with overlapping selectors"],
    example: "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA…",
    keywords: "dkim domainkeys signature selector public key rsa ed25519 rotation",
  },
  {
    id: "dmarc",
    short: "DMARC",
    name: "Domain-based Message Authentication, Reporting & Conformance",
    rfc: "RFC 7489",
    rfcUrl: "https://www.rfc-editor.org/rfc/rfc7489",
    layer: "Policy & alignment",
    host: "_dmarc TXT",
    tagline: "Ties SPF and DKIM to the From address people actually see, and tells receivers what to do on failure.",
    intro: [
      "DMARC passes only if SPF or DKIM passes and the authenticated domain aligns with the domain in the visible From header. That closes the gap where an attacker passes SPF with their own domain while showing yours.",
      "The p= policy tells receivers what to do with failures: none (just report), quarantine (junk folder) or reject (bounce). The rua= address receives daily aggregate reports so you can see who sends as you.",
    ],
    analogy: "The bouncer's instructions: if someone isn't on the list, turn them away, or let them in and keep an eye on them.",
    facts: [
      ["RFC", "7489 (2015)"],
      ["DNS record", "TXT at _dmarc"],
      ["Evaluates", "RFC5322.From"],
      ["Target policy", "p=reject"],
      ["Reports", "rua= aggregate"],
    ],
    tokens: [
      { text: "v=DMARC1", kind: "prefix", label: "Prefix", desc: "Version tag. Must come first." },
      { text: "p=reject", kind: "qualifier", label: "Policy", desc: "What to do with failing mail: none, quarantine or reject." },
      { text: "rua=mailto:dmarc@example.com", kind: "tag", label: "Reporting", desc: "Where daily aggregate XML reports are sent." },
      { text: "sp=reject", kind: "tag", label: "Subdomains", desc: "Policy for subdomains. Inherits p= if omitted." },
    ],
    table: {
      title: "Policy progression",
      cols: ["Policy", "Effect", "When", "Risk"],
      rows: [
        ["p=none", "Monitor only", "Weeks 0–4", "No protection. Spoofs still delivered."],
        ["p=quarantine", "Failures to junk", "After clean reports", "Spoofs reach junk folders."],
        ["p=reject", "Failures bounced", "Target state", "Full protection."],
        ["pct=", "Partial rollout", "During ramp-up", "Only applies policy to pct% of mail."],
      ],
    },
    outcomes: [
      { name: "Pass", tone: "pass" },
      { name: "Fail", tone: "fail" },
      { name: "None", tone: "neutral" },
      { name: "Quarantine", tone: "warn" },
      { name: "Reject", tone: "fail" },
      { name: "TempError", tone: "neutral" },
    ],
    mistakes: [
      { level: "critical", tag: "Spoofable", title: "No DMARC record at all", body: "Without DMARC, receivers have no instruction to reject mail that spoofs your From address, even if SPF and DKIM are perfect.", fix: "Publish v=DMARC1; p=none; rua=mailto:… today, then tighten." },
      { level: "high", tag: "Monitoring", title: "Staying on p=none forever", body: "p=none only collects reports. Many domains publish it and never move on, which gives the look of protection without any enforcement.", fix: "Review reports for 2–4 weeks, then move to quarantine and then reject." },
      { level: "medium", tag: "Blind spot", title: "No rua= reporting address", body: "Without aggregate reports you can't see which legitimate services are failing, so tightening the policy is guesswork.", fix: "Add rua=mailto:dmarc@yourdomain (or a DMARC report service)." },
    ],
    checklist: ["Publish DMARC with p=none and rua=", "Review aggregate reports for 2–4 weeks", "Fix alignment for every legitimate sender", "Move to p=quarantine", "Move to p=reject with sp=reject"],
    example: "v=DMARC1; p=reject; sp=reject; rua=mailto:dmarc@example.com; adkim=s; aspf=s",
    keywords: "dmarc policy reject quarantine none alignment rua ruf pct from",
  },
  {
    id: "mx",
    short: "MX & SMTP",
    name: "Mail Exchange Routing",
    rfc: "RFC 5321",
    rfcUrl: "https://www.rfc-editor.org/rfc/rfc5321",
    layer: "Inbound routing",
    host: "@ MX",
    tagline: "Tells the world which servers accept mail for your domain, in priority order.",
    intro: [
      "Sending servers look up your MX records and try the host with the lowest preference number first, falling back to higher numbers if it's unreachable.",
      "Each MX host must be a hostname with A/AAAA records (not an IP or CNAME).",
    ],
    analogy: "Your mailing address. Without it, nobody knows where to deliver.",
    facts: [
      ["RFC", "5321 (2008)"],
      ["DNS record", "MX at apex"],
      ["Lower value", "Higher priority"],
      ["Target", "Hostname, not IP"],
      ["Redundancy", "2+ hosts"],
    ],
    tokens: [
      { text: "10", kind: "prefix", label: "Preference", desc: "Lower numbers are tried first." },
      { text: "mx1.example.com.", kind: "mechanism", label: "Exchange", desc: "Hostname of the receiving server. Must resolve to A/AAAA." },
      { text: "20", kind: "prefix", label: "Preference", desc: "Backup host, used if the primary is down." },
      { text: "mx2.example.com.", kind: "mechanism", label: "Exchange", desc: "Secondary receiver for redundancy." },
    ],
    outcomes: [
      { name: "Delivered", tone: "pass" },
      { name: "Deferred", tone: "warn" },
      { name: "Bounced", tone: "fail" },
      { name: "Null MX", tone: "neutral" },
    ],
    mistakes: [
      { level: "medium", tag: "Availability", title: "Only one MX host", body: "If your single receiver is down, senders queue and retry, and mail may bounce after the retry window ends.", fix: "Add a second MX at a higher preference value." },
      { level: "high", tag: "RFC violation", title: "MX pointing to a CNAME or IP address", body: "RFC 5321 requires MX targets to be hostnames with address records. Some senders will refuse to deliver otherwise.", fix: "Point MX at a hostname with A/AAAA records." },
    ],
    checklist: ["Publish at least two MX hosts", "Ensure every MX target has A/AAAA records", "Publish a null MX (0 .) on non-mail domains"],
    example: "10 mx1.example.com.\n20 mx2.example.com.",
    keywords: "mx mail exchange smtp routing priority null mx",
  },
  {
    id: "blacklist",
    short: "Blocklists",
    name: "DNS-based Blocklists (DNSBL)",
    rfc: "RFC 5782",
    rfcUrl: "https://www.rfc-editor.org/rfc/rfc5782",
    layer: "Reputation",
    host: "<reversed-ip>.zen.spamhaus.org A",
    tagline: "Public lists of IPs caught sending spam, which receivers consult on every connection.",
    intro: [
      "A DNSBL publishes IP addresses seen sending spam or hosting malware. A receiver reverses the connecting IP and looks it up under the list's zone: an answer (usually 127.0.0.x) means listed, NXDOMAIN means clean.",
      "A listing can get all of your mail rejected even with perfect SPF, DKIM and DMARC, so MailGuard caps the grade at 59 while any MX IP is listed. It checks Spamhaus ZEN, SpamCop, Barracuda and PSBL.",
    ],
    analogy: "A shared no-fly list that every mail server checks before letting a sender board.",
    facts: [
      ["Spec", "RFC 5782"],
      ["Query", "A record at reversed IP + list zone"],
      ["Listed answer", "127.0.0.2 – 127.0.0.255"],
      ["Lists checked", "Spamhaus, SpamCop, Barracuda, PSBL"],
      ["Grade effect", "Any listing caps the grade at 59"],
      ["Scored", "Not weighted; shown as a health check"],
    ],
    tokens: [
      { text: "25.2.0.192", kind: "prefix", label: "Reversed IP", desc: "192.0.2.25 with its octets in reverse order." },
      { text: ".zen.spamhaus.org", kind: "mechanism", label: "List zone", desc: "Which blocklist is being asked." },
      { text: "A 127.0.0.2", kind: "tag", label: "Answer", desc: "Listed. The last octet says why (e.g. 127.0.0.2 = spam source on SBL). NXDOMAIN means clean." },
    ],
    outcomes: [
      { name: "Clean", tone: "pass" },
      { name: "Listed", tone: "fail" },
      { name: "Query refused", tone: "neutral" },
    ],
    mistakes: [
      { level: "critical", tag: "Listed", title: "A mail server IP is on a blocklist", body: "Receivers that use the list will reject or junk everything from that IP.", fix: "Find and stop the cause (compromised account, open relay, bad list), then request delisting from the list's website." },
      { level: "medium", tag: "Shared IP", title: "Sending from a shared IP with a bad neighbour", body: "On shared hosting or a cheap ESP, another customer's spam can list the IP you send from.", fix: "Move to a provider with managed reputation or a dedicated IP." },
      { level: "medium", tag: "False clean", title: "Checking Spamhaus through a public resolver", body: "Spamhaus refuses queries relayed through 8.8.8.8 or 1.1.1.1, so every lookup looks clean or errors.", fix: "Query DNSBLs through your own resolver (MailGuard does this by default)." },
    ],
    checklist: ["Know every IP that sends mail for the domain", "Check them against the major DNSBLs", "Fix the root cause of any listing", "Request delisting and keep monitoring"],
    example: "$ dig +short 25.2.0.192.zen.spamhaus.org A\n127.0.0.2   # listed",
    keywords: "blocklist blacklist dnsbl rbl spamhaus spamcop barracuda psbl reputation delist",
  },
];
