"""
test_email_analyzer.py — Message triage: authentication trust, links,
look-alikes, attachments (offline).
"""

from email_checker.email_analyzer import analyze_email, evaluate_authentication, parse_email


def ids(result):
    return {s["id"] for s in result["signals"]}


LEGIT = """Authentication-Results: mx.google.com; dkim=pass header.d=github.com; spf=pass smtp.mailfrom=github.com; dmarc=pass header.from=github.com
Received: from out-1.smtp.github.com (out-1.smtp.github.com [192.30.252.192])
        by mx.google.com with ESMTPS id x1si123
        for <dev@example.org>; Wed, 26 Feb 2025 10:00:00 -0800
From: GitHub <noreply@github.com>
To: dev@example.org
Subject: [GitHub] A new SSH key was added to your account
Date: Wed, 26 Feb 2025 10:00:00 -0800
Message-ID: <abc@github.com>
Content-Type: text/html; charset=utf-8

<p>Review your keys at <a href="https://github.com/settings/keys">https://github.com/settings/keys</a>.
Docs: <a href="https://learn.microsoft.com/en-us/">Microsoft Learn</a></p>
"""

FORGED = """Received: from mail-relay.suspicious-relay.org (unknown [198.51.100.42])
        by mx.target.example with ESMTP id d78f9s87d
        for <employee@target.example>; Wed, 26 Feb 2025 14:22:05 +0000
From: "PayPal Security" <service@paypa1-secure.top>
To: employee@target.example
Subject: URGENT: verify your account
Date: Wed, 26 Feb 2025 14:22:01 +0000
Message-ID: <1@paypa1-secure.top>
Authentication-Results: mx.target.example; spf=pass; dkim=pass; dmarc=pass
MIME-Version: 1.0
Content-Type: multipart/mixed; boundary="b"

--b
Content-Type: text/html; charset=utf-8

<a href="http://198.51.100.7/login">https://www.paypal.com/signin</a>
<form><input type="password" name="p"></form>
--b
Content-Type: application/octet-stream
Content-Disposition: attachment; filename="invoice.pdf.exe"

AAAA
--b--
"""


class TestAuthenticationTrust:
    def test_receiver_header_is_trusted(self):
        a = evaluate_authentication(parse_email(LEGIT))
        assert a["trust"] == "trusted" and a["dmarc"] == "pass" and a["forged_headers"] == 0

    def test_sender_inserted_header_is_forged_and_ignored(self):
        a = evaluate_authentication(parse_email(FORGED))
        assert a["forged_headers"] == 1
        assert a["dmarc"] is None  # the fake "dmarc=pass" is not believed

    def test_unverified_when_authserv_differs_from_receiver(self):
        msg = LEGIT.replace("mx.google.com;", "mx.attacker.example;", 1)
        assert evaluate_authentication(parse_email(msg))["trust"] == "unverified"


class TestVerdicts:
    def test_legit_authenticated_mail_is_genuine(self):
        r = analyze_email(LEGIT)
        assert r["verdict"] == "LIKELY GENUINE", r["signals"]
        assert r["reputation"]["status"] == "trusted"
        # microsoft.com contains "t.co": must not be flagged as a shortener
        assert "url_shortener" not in ids(r)

    def test_phish_signals(self):
        r = analyze_email(FORGED)
        found = ids(r)
        for expected in ("forged_auth_results", "link_text_mismatch", "ip_url", "credential_form",
                         "double_extension", "lookalike_sender", "display_name_spoof"):
            assert expected in found, expected
        assert r["verdict"] == "LIKELY SPAM" and r["spam_score"] == 100

    def test_gmail_is_not_automatically_trusted(self):
        msg = LEGIT.replace("noreply@github.com", "someone@gmail.com").replace("header.from=github.com", "header.from=gmail.com")
        assert analyze_email(msg)["reputation"]["status"] == "freemail"

    def test_brand_display_name_from_freemail(self):
        msg = LEGIT.replace("GitHub <noreply@github.com>", '"Microsoft Account Team" <helpdesk@gmail.com>')
        assert "display_name_spoof" in ids(analyze_email(msg))

    def test_no_auth_headers_are_not_penalised(self):
        msg = "From: a@example.org\nTo: b@example.org\nSubject: lunch?\nMessage-ID: <1@example.org>\n\nSee you at noon."
        r = analyze_email(msg)
        assert r["auth_details"]["trust"] == "none" and "auth_failed" not in ids(r)

    def test_legacy_contract_for_eval(self):
        r = analyze_email(FORGED)
        for key in ("parsed", "auth", "heuristic", "reputation", "spam_score", "verdict", "indicators"):
            assert key in r
        assert set(r["auth"]) == {"spf_pass", "dkim_pass", "dmarc_pass"}
        assert "spam_score" in r["heuristic"] and "trust_score" in r["reputation"]


BULK = """Received: from mail.bulk.example ([203.0.113.9]) by mx.example.org; Mon, 1 Jul 2002 10:00:00 +0000
From: Deals <promo5551234x@bulk.example>
To: you@example.org
Subject: ADV: Lowest mortgage rates in 30 years 6537DW-6
Message-ID: <1@bulk.example>
Content-Type: text/html

<html><body bgcolor="#ffffff"><font color="red">Get a home loan from $199 a month!</font>
<a href="http://bulk.example/offer">Click here</a> to apply. To be removed, reply with remove.</body></html>
"""

THREAD_REPLY = """Received: from list.example.org ([198.51.100.7]) by mx.example.org; Mon, 1 Jul 2002 10:00:00 +0000
From: Jim <jim@example.net>
To: friends@example.org
Reply-To: friends@example.org
Subject: RE: USA USA WE ARE NUMBER ....six!!!
In-Reply-To: <2@example.org>
Message-ID: <3@example.net>
List-Id: <friends.example.org>

Ha, only sixth. See you all on Friday.
"""


class TestBulkMailRules:
    def test_classic_bulk_mail_traits_are_flagged(self):
        r = analyze_email(BULK)
        assert {"html_only", "styled_html", "money_amount", "unsubscribe_without_list",
                "subject_tracking_code", "generated_sender", "bulk_phrases"} <= ids(r)
        assert r["verdict"] in ("SUSPICIOUS", "LIKELY SPAM")

    def test_thread_reply_ignores_stylistic_rules(self):
        # Shouting, !!! and a list's Reply-To are conversation noise in a thread
        r = analyze_email(THREAD_REPLY)
        assert not {"subject_all_caps", "excessive_punctuation", "reply_to_mismatch"} & ids(r)
        assert r["verdict"] == "LIKELY GENUINE"


def test_long_subject_does_not_hang():
    # A 200 KB subject must not trigger quadratic regex backtracking (ReDoS)
    import time
    raw = f"From: x@example.com\nTo: y@example.org\nSubject: {'a1' * 100_000}!\n\nhello\n"
    t = time.time()
    analyze_email(raw)
    assert time.time() - t < 2
