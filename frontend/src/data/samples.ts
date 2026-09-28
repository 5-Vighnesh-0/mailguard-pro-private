// Fictional phishing message for demos. Uses reserved documentation
// ranges (198.51.100.0/24) and example domains.
export const SAMPLE_PHISH = `Return-Path: <spoofed-notify@security-alert-verify.top>
Received: from mail-relay.suspicious-relay.org (unknown [198.51.100.42])
    by mx.destination-host.example with ESMTP id d78f9s87d
    for <employee@target-enterprise.example>; Wed, 26 Feb 2025 14:22:05 +0000
Authentication-Results: mx.destination-host.example; dkim=none; spf=fail (sender IP is 198.51.100.42) smtp.mailfrom=security-alert-verify.top; dmarc=fail
From: "IT Helpdesk Notice" <helpdesk@company-internal.net>
Reply-To: <recovery@security-alert-verify.top>
To: employee@target-enterprise.example
Subject: URGENT: Verify your account - password expired
Date: Wed, 26 Feb 2025 14:22:01 +0000
Message-ID: <84729104.99283@security-alert-verify.top>
MIME-Version: 1.0
Content-Type: text/plain; charset="utf-8"

Dear employee,

We detected unusual activity on your mailbox. Your password expired and
your account suspended status will apply within 4 hours.

Click here to verify your account immediately:
https://bit.ly/3xK9pQ

Backup portal: https://notification-portal.top/sync

Act now to avoid losing access.

IT Helpdesk`;

export const HEADER_HELP = [
  { client: "Gmail", steps: "Open the message → ⋮ (More) → Show original → Copy to clipboard." },
  { client: "Outlook (web)", steps: "Open the message → … → View → View message source." },
  { client: "Outlook (desktop)", steps: "File → Properties → copy the Internet headers box." },
  { client: "Apple Mail", steps: "View → Message → Raw Source (⌥⌘U), then Select All and copy." },
  { client: "Thunderbird", steps: "View → Message Source (Ctrl+U), or File → Save As to get a .eml file." },
];
