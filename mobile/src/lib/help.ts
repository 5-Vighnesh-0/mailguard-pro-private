// Plain-words explanations behind the (i) tips. Keep each to what a non-expert needs.
export const HELP = {
  score: {
    title: "The score",
    body: "A number from 0 to 100 for how well this domain stops people from sending email in its name. SPF, DKIM, DMARC and MX each add points. Higher is safer.",
  },
  grade: {
    title: "The grade",
    body: "The score as a letter: A is strong, F is at risk. A serious flaw (for example no DMARC at all) caps the grade, whatever the points add up to.",
  },
  forgery: {
    title: "If someone pretends to be you",
    body: "What a receiver like Gmail does with a fake email that claims to come from this domain. It follows the domain’s published DMARC policy: reject, spam folder, or let it through.",
  },
  gaps: {
    title: "Gaps",
    body: "Layers that are missing or only partly set up, with the points each one would add. Tap a gap to learn how it works, or use Fix to get the records.",
  },
  records: {
    title: "Records to publish",
    body: "Ready-made DNS records for this domain. Copy one and add it at your DNS host (where you bought the domain, or Cloudflare and similar). Changes usually show up within an hour.",
  },
  layers: {
    title: "Scored layers",
    body: "The four checks that make up the score. Tap a row to see the record we found, what is wrong with it and how to fix it.",
  },
  health: {
    title: "Health checks",
    body: "Extra checks that don’t add points but can still hurt delivery, such as your mail server being on a spam blocklist.",
  },
  spf: {
    title: "SPF",
    body: "A list of the servers allowed to send email for this domain. Receivers compare the sending server against it.",
    learn: "spf",
  },
  dkim: {
    title: "DKIM",
    body: "A digital signature on every outgoing email. It proves the message really came from the domain and wasn’t changed on the way.",
    learn: "dkim",
  },
  dmarc: {
    title: "DMARC",
    body: "The domain’s instruction to receivers for email that fails SPF and DKIM: do nothing, send it to spam, or reject it. It also asks for reports.",
    learn: "dmarc",
  },
  mx: {
    title: "MX",
    body: "The servers that receive email for this domain. Without them, nobody can reply to you.",
    learn: "mx",
  },
  blacklist: {
    title: "Blocklists",
    body: "Public lists of servers known for spam. If your mail server is on one, your email may be rejected or filtered.",
    learn: "blacklist",
  },
} as const;

export type HelpKey = keyof typeof HELP;
