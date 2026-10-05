// Fictional demo messages, one per kind of verdict. They use reserved
// documentation IPs (198.51.100.0/24, 203.0.113.0/24) and example domains;
// the genuine one is shaped like a real GitHub notification.
const PHISH = `Return-Path: <spoofed-notify@security-alert-verify.top>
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

const GENUINE = `Authentication-Results: mx.google.com;
       dkim=pass header.i=@github.com header.s=pf2023;
       spf=pass (google.com: domain of noreply@github.com designates 192.30.252.201 as permitted sender) smtp.mailfrom=noreply@github.com;
       dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=github.com
Received: from out-18.smtp.github.com (out-18.smtp.github.com. [192.30.252.201])
        by mx.google.com with ESMTPS id a1si123456qkb.42
        for <dev@example.com>; Tue, 30 Sep 2026 09:14:02 -0700 (PDT)
From: GitHub <noreply@github.com>
To: dev@example.com
Subject: [example-org/website] Pull request #142 merged
Date: Tue, 30 Sep 2026 09:14:01 -0700
Message-ID: <example-org/website/pull/142/merged@github.com>
MIME-Version: 1.0
Content-Type: text/plain; charset="utf-8"

Merged #142 into main.

  Fix footer links on the pricing page

1 commit, 3 files changed.

View it on GitHub:
https://github.com/example-org/website/pull/142

You are receiving this because you authored the thread.`;

const NEWSLETTER = `Authentication-Results: mx.example.com;
       dkim=pass header.d=news.northwind-outdoor.example header.s=s1;
       spf=pass smtp.mailfrom=bounce@news.northwind-outdoor.example;
       dmarc=pass header.from=northwind-outdoor.example
Received: from mta-07.news.northwind-outdoor.example ([203.0.113.17])
        by mx.example.com with ESMTPS id 7f3k2
        for <alex@example.com>; Thu, 02 Oct 2026 07:00:12 +0000
From: Northwind Outdoor <hello@northwind-outdoor.example>
To: alex@example.com
Subject: Autumn sale: 30% off jackets this weekend
Date: Thu, 02 Oct 2026 07:00:10 +0000
Message-ID: <autumn-2026.88213@news.northwind-outdoor.example>
List-Unsubscribe: <https://northwind-outdoor.example/unsubscribe?u=88213>
MIME-Version: 1.0
Content-Type: text/plain; charset="utf-8"

Hi Alex,

Our autumn sale starts Friday. Take 30% off all jackets and
fleeces until Sunday night, online and in store.

Special offer for members: order now and get free delivery
too. Shop the sale:
https://northwind-outdoor.example/sale

Thanks for being a member.
Northwind Outdoor

Unsubscribe: https://northwind-outdoor.example/unsubscribe?u=88213`;

const BEC = `Received: from mail-sor-f41.google.com (mail-sor-f41.google.com [209.85.220.41])
        by mx.acme-corp.example with ESMTPS id h4j5k6
        for <finance@acme-corp.example>; Wed, 01 Oct 2026 08:47:12 +0000
From: "Daniel Reyes daniel.reyes@acme-corp.example" <d.reyes.office@gmail.com>
Reply-To: <daniel.reyes.ceo@outlook.com>
To: finance@acme-corp.example
Subject: Urgent request
Date: Wed, 01 Oct 2026 08:47:10 +0000
Message-ID: <CAF3x9k2LpQ@mail.gmail.com>
MIME-Version: 1.0
Content-Type: text/plain; charset="utf-8"

Hi,

Are you at your desk? I need a quick favour before my 10am
meeting. This is urgent: we need to pay a new supplier today
to close the acquisition. Please arrange a wire transfer of
$48,500 and I will send the bank details in my next email.

Keep this confidential until we announce it.

Sent from my iPhone`;

const PRIZE = `Received: from [198.51.100.77] (unknown [198.51.100.77])
        by mx.example.com with SMTP id q9w8e7
        for <winner@example.com>; Fri, 03 Oct 2026 02:41:55 +0000
From: "Prize Department" <claims.office2026@gmail.com>
To: winner@example.com
Subject: CONGRATULATIONS!!! YOU HAVE WON $1,000,000
Date: Fri, 03 Oct 2026 02:41:50 +0000
MIME-Version: 1.0
Content-Type: text/plain; charset="utf-8"

Dear Lucky Winner,

Congratulations!!! Your email address was selected in our
international lottery draw. You have won $1,000,000 USD!!!

To claim your prize, act now and send your full name, bank
account details and a processing fee of $250.

This offer expires in 24 hours. 100% free, no risk, guaranteed.

Claim here: http://198.51.100.77/claim

Prize Department`;

const LOOKALIKE = `Authentication-Results: mx.example.com;
       dkim=none;
       spf=softfail smtp.mailfrom=paypa1-support.com;
       dmarc=fail header.from=paypa1-support.com
Received: from mail.paypa1-support.com ([198.51.100.23])
        by mx.example.com with ESMTP id 4k2j1
        for <customer@example.com>; Sat, 04 Oct 2026 11:05:31 +0000
From: "PayPal" <service@paypa1-support.com>
Reply-To: <billing@account-review.example>
To: customer@example.com
Subject: Your account has been limited
Date: Sat, 04 Oct 2026 11:05:29 +0000
Message-ID: <limit-2291@paypa1-support.com>
MIME-Version: 1.0
Content-Type: text/html; charset="utf-8"

<p>Dear customer,</p>
<p>We noticed unusual activity and have temporarily limited your account.</p>
<p>Please confirm your identity: <a href="http://paypa1-support.com/login">https://www.paypal.com/signin</a></p>
<p>PayPal Customer Service</p>`;

const ATTACH = `Authentication-Results: mx.example.com;
       dkim=none;
       spf=none smtp.mailfrom=billing-dept.example;
       dmarc=none header.from=billing-dept.example
Received: from smtp.billing-dept.example ([203.0.113.90])
        by mx.example.com with ESMTP id 9s8d7
        for <accounts@example.com>; Mon, 29 Sep 2026 16:20:04 +0000
From: Accounts Payable <invoices@billing-dept.example>
To: accounts@example.com
Subject: Overdue invoice INV-20931
Date: Mon, 29 Sep 2026 16:20:01 +0000
Message-ID: <inv-20931@billing-dept.example>
MIME-Version: 1.0
Content-Type: multipart/mixed; boundary="b1"

--b1
Content-Type: text/plain; charset="utf-8"

Hello,

Please find attached the overdue invoice. Payment is due today.

Accounts Payable

--b1
Content-Type: application/octet-stream; name="INV-20931.pdf.exe"
Content-Disposition: attachment; filename="INV-20931.pdf.exe"
Content-Transfer-Encoding: base64

TVqQAAMAAAAEAAAA//8AALgAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
--b1--`;

export const SAMPLES: { label: string; hint: string; raw: string }[] = [
  { label: "Phishing", hint: "Credential phishing with a forged auth header", raw: PHISH },
  { label: "Genuine", hint: "Real GitHub notification, SPF/DKIM/DMARC pass", raw: GENUINE },
  { label: "Newsletter", hint: "Legitimate marketing email", raw: NEWSLETTER },
  { label: "CEO fraud", hint: "Wire-transfer request from a look-alike boss", raw: BEC },
  { label: "Prize scam", hint: "Lottery spam from a free mailbox", raw: PRIZE },
  { label: "Look-alike", hint: "Fake PayPal on a look-alike domain", raw: LOOKALIKE },
  { label: "Malware", hint: "Invoice with a disguised .exe attachment", raw: ATTACH },
];

export const SAMPLE_PHISH = PHISH;

export const HEADER_HELP = [
  { client: "Gmail", steps: "Open the message → ⋮ (More) → Show original → Copy to clipboard." },
  { client: "Outlook (web)", steps: "Open the message → … → View → View message source." },
  { client: "Outlook (desktop)", steps: "File → Properties → copy the Internet headers box." },
  { client: "Apple Mail", steps: "View → Message → Raw Source (⌥⌘U), then Select All and copy." },
  { client: "Thunderbird", steps: "View → Message Source (Ctrl+U), or File → Save As to get a .eml file." },
];
