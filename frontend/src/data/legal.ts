// Privacy Policy and Terms, shared by the website (/privacy, /terms) and the mobile app.
// Every statement describes what the code actually does (checked against app.py,
// accounts.py, audit.py, history.py, monitor.py, logos.py, mailer.py, rate_limiter.py,
// the backup workflow, the website and the app; last audited 13 Oct 2026).
// Change the code, change this text. Have a lawyer review it before release.

export const EFFECTIVE = "13 October 2026";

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
      "Email codes: verification and password-reset codes are stored only as hashes and expire after 15 minutes. Wrong guesses at a code are counted with a one-way hash of the IP address, never the address itself, and cleared within a day.",
      "Abuse limits: to stop floods, we count requests per IP address (kept at most a day), wrong passwords per email address (cleared when you sign in or reset your password, or after a day without failures), and every email we send, recorded with a one-way hash of the recipient address and deleted after 24 hours.",
      "Result reports: if you tell us a result looks wrong, we keep the domain, which part you chose, your optional note, the score you saw and the time, so we can check and fix it. No account, email or IP address is kept with it.",
      "Usage counts: to learn which features are used, we count anonymous events per day, such as “a scan was run” or “the Results page was opened”. Only the page type is counted (never which domain you looked up), and the counts aren’t linked to you, your device or your IP address. No cookies or third-party analytics are used.",
      "Crash reports: if the website or app hits an error, it sends us the error message, a technical stack trace, the page path and the browser or device type. No page content, scan results, pasted messages or account details are included.",
      "Backups: once a week an encrypted copy of our database is made and kept for 30 days, so accounts and watches can be restored after a failure. A deleted account can remain in these encrypted backups until they expire.",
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
      "DMARC reports you upload on the Reports page are read in memory to build the summary you see, and are never stored or logged.",
      "Hosted DMARC report inboxes are different: if you create one, we keep your domain and email, and the reports sent to or uploaded into it (who sent mail as your domain: sending server addresses, message counts and SPF/DKIM/DMARC results) for up to 180 days, so they can be combined. Only the private link we email you opens it, and deleting the inbox deletes all of it at once.",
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
      "The sign-in provider you choose (Apple, Google or GitHub) handles that sign-in under its own privacy policy.",
      "These companies run parts of MailGuard for us and only process data to do that: Render (hosting, including its request logs), Neon (the database), Upstash (the short-lived abuse counters above), Resend (sending verification codes, reset codes and alerts), Sentry (error reports, without IP addresses, pasted messages or passwords) and GitHub (scheduled jobs and the encrypted backups). When the bot check is switched on, Cloudflare Turnstile checks that a scan comes from a person, under Cloudflare’s privacy policy.",
      "None of them receives your scan history, and we don’t sell or share data with anyone else.",
    ],
  },
  {
    heading: "Your choices",
    body: [
      "Delete your account at any time in the mobile app (Account → Delete account). This immediately deletes your account, sign-in links, synced scan history, pending codes and sign-in counters (copies in encrypted backups expire within 30 days). Domain watches are separate: stop them with the link in any alert email.",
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
