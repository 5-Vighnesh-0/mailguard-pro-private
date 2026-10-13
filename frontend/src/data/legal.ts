// Privacy Policy and Terms, shared by the website (/privacy, /terms) and the mobile app.
// Every statement describes what the code actually does (checked against app.py,
// accounts.py, audit.py, history.py, monitor.py, logos.py, the website and the app).
// Change the code, change this text. Have a lawyer review it before release.

export const EFFECTIVE = "28 September 2026";

export type Section = { heading: string; body: string[] };

export const PRIVACY: Section[] = [
  {
    heading: "The short version",
    body: [
      "MailGuard checks a domain’s public DNS records. It never reads, receives or has access to your mailbox. We don’t show ads, sell data or use third-party tracking or analytics.",
    ],
  },
  {
    heading: "What we collect",
    body: [
      "Your account: your email address and, if you use one, a password (stored only as a salted scrypt hash). If you sign in with Apple, Google or GitHub, we store that provider’s account ID and the email address it shares with us.",
      "Your scan history: when you’re signed in, the domains you scan with their score, grade and time, so your history appears on each device you sign in on.",
      "Domain results: every complete scan adds the domain’s score to a public score history for that domain, which is not linked to you. The most recent 200 scans per domain are kept.",
      "Monitoring alerts: if you watch a domain, we keep your email address and that domain until you unsubscribe. Requests you don’t confirm within 24 hours are deleted.",
      "Security logs: our server logs the IP address and domain of each scan request to prevent abuse and enforce rate limits. These logs are deleted after 30 days.",
      "Server request logs, which include IP addresses, are kept by our hosting platform for operations and rotated automatically.",
      "Email codes: verification and password-reset codes are stored only as hashes and expire after 15 minutes.",
    ],
  },
  {
    heading: "What stays on your device",
    body: [
      "Website: your recent searches and your progress on Learn checklists are kept in your browser’s local storage. The website sets no cookies.",
      "Mobile app: your recent scans and the count of free scans used are stored on your device, and your sign-in token is kept in the iOS Keychain or Android Keystore. Deleting the app removes them.",
    ],
  },
  {
    heading: "Message check",
    body: [
      "When you paste an email into Message check, it is sent to our server, analysed in memory and not stored.",
    ],
  },
  {
    heading: "Domain logos",
    body: [
      "Logos are fetched by our server directly from each domain’s own website and cached for a day. No third-party logo or favicon service ever sees which domains you look at.",
    ],
  },
  {
    heading: "Who else sees data",
    body: [
      "The sign-in provider you choose (Apple, Google or GitHub) handles that sign-in under its own privacy policy. Our email provider delivers verification codes, reset codes and alerts. Our error-monitoring provider receives technical details when the server hits an error, without IP addresses, pasted messages or passwords. None of them receives your scan history.",
    ],
  },
  {
    heading: "Your choices",
    body: [
      "Delete your account at any time in the mobile app (Account → Delete account). This deletes your account, sign-in links and synced scan history immediately.",
      "Remove single domains from your history, and unsubscribe from alerts with the link in any alert email.",
    ],
  },
  {
    heading: "Children",
    body: ["MailGuard is a tool for people who manage email domains and is not directed at children under 13."],
  },
  {
    heading: "Changes",
    body: ["If this policy changes, we’ll update the date below and, for significant changes, tell you in the app."],
  },
];

export const TERMS: Section[] = [
  {
    heading: "Using MailGuard",
    body: [
      "MailGuard analyses public DNS records and pasted email messages to help you understand email security. You may scan any domain; the information is public.",
      "Don’t use the service to overload it, to get around its limits (including the free-scan limit and rate limits), or for anything unlawful. Only paste messages you’re allowed to share.",
    ],
  },
  {
    heading: "Your account",
    body: [
      "Keep your password and devices secure; you’re responsible for activity on your account. You can delete your account at any time in the app. We may suspend accounts that abuse the service.",
    ],
  },
  {
    heading: "Results are guidance",
    body: [
      "Scores, grades and generated DNS records are informational. DNS changes can affect whether your email is delivered, so review records before you publish them. We don’t guarantee that following our recommendations will stop every spoofed or phishing email.",
    ],
  },
  {
    heading: "The service",
    body: [
      "MailGuard is provided “as is”, without warranties of any kind. To the extent the law allows, we aren’t liable for indirect or consequential losses arising from using the service. Features may change or be discontinued.",
    ],
  },
  {
    heading: "Changes",
    body: ["We may update these terms. If you keep using MailGuard after a change, the updated terms apply."],
  },
];

/** Responsible disclosure: linked from /.well-known/security.txt (RFC 9116). */
export const SECURITY: Section[] = [
  {
    heading: "Reporting a vulnerability",
    body: [
      "If you find a security problem in MailGuard (the website, the API or the mobile app), please tell us privately at the contact address below before telling anyone else. Include what you found, the steps to reproduce it and what an attacker could do with it.",
      "We’ll acknowledge your report within 3 working days, keep you updated, and credit you when the fix ships if you’d like.",
    ],
  },
  {
    heading: "Please don’t",
    body: [
      "Access, change or delete other people’s data; use more than a test account of your own; run automated scanners or load tests against the service; send spam or phishing through it; or test the email providers, DNS hosts or cloud services we rely on. Stop and report as soon as you can show the problem exists.",
    ],
  },
  {
    heading: "In scope",
    body: [
      "Account takeover, authentication or session flaws, injection, server-side request forgery, ways to read or change other users’ data, ways to send email through MailGuard to arbitrary people, and denial-of-service bugs that one request can trigger.",
      "Out of scope: findings about the domains MailGuard scans (report those to their owners), missing best-practice headers with no real impact, rate limits that are merely generous, and attacks that need a compromised device.",
    ],
  },
  {
    heading: "Safe harbour",
    body: [
      "If you act in good faith and follow this policy, we won’t pursue legal action against you for your research, and we’ll work with you to understand and fix the issue quickly.",
    ],
  },
];
