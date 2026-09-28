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
