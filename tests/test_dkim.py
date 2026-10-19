"""
test_dkim.py — DKIM selector discovery from the domain's own senders (offline).
"""

import pytest
from email_checker import dkim_analyzer
from eval_labeled import K2048


def fake_dns(spf: str = "", mx: str = "", keys: dict | None = None, asked: list | None = None):
    """A tiny DNS: the domain's SPF and MX, and DKIM keys by selector."""
    keys = keys or {}

    def query(name, rtype):
        if asked is not None:
            asked.append(name)
        if rtype == "TXT" and name == "example.com":
            return [spf] if spf else []
        if rtype == "MX" and name == "example.com":
            return [mx] if mx else []
        selector = name.split("._domainkey.")[0]
        return [keys[selector]] if selector in keys else []

    return query


@pytest.fixture(autouse=True)
def zone_present(monkeypatch):
    monkeypatch.setattr(dkim_analyzer, "_domainkey_absent", lambda d: False)


def test_detects_senders_from_spf_and_mx(monkeypatch):
    monkeypatch.setattr(dkim_analyzer, "safe_dns_query", fake_dns(
        spf="v=spf1 include:sendgrid.net include:amazonses.com ~all", mx="10 example-com.mail.protection.outlook.com."))
    assert [n for n, _ in dkim_analyzer.detect_providers("example.com")] == ["Microsoft 365", "SendGrid", "Amazon SES"]


def test_provider_selector_is_found_in_the_first_batch(monkeypatch):
    # 'hs2' isn't in the generic guess list at all: only the HubSpot hint finds it
    monkeypatch.setattr(dkim_analyzer, "safe_dns_query", fake_dns(
        spf="v=spf1 include:12345.spf01.hubspotemail.net -all", keys={"hs2": f"v=DKIM1; k=rsa; p={K2048}"}))
    r = dkim_analyzer.analyze_dkim("example.com")
    assert r["exists"] is True and r["analysis"]["selectors_found"] == ["hs2"]
    assert r["analysis"]["providers"] == ["HubSpot"] and r["analysis"]["selectors_checked"] <= 16


def test_random_selector_sender_is_explained(monkeypatch):
    monkeypatch.setattr(dkim_analyzer, "safe_dns_query", fake_dns(spf="v=spf1 include:amazonses.com -all"))
    r = dkim_analyzer.analyze_dkim("example.com")
    assert r["exists"] is False and r["analysis"]["providers"] == ["Amazon SES"]
    issue = next(i for i in r["issues"] if i["type"] == "dkim_selector_unknown")
    assert "Amazon SES" in issue["description"] and "can't be guessed" in issue["description"]


def test_explicit_selectors_skip_detection(monkeypatch):
    asked = []
    monkeypatch.setattr(dkim_analyzer, "safe_dns_query", fake_dns(spf="v=spf1 include:sendgrid.net -all", asked=asked))
    dkim_analyzer.analyze_dkim("example.com", selectors=["google"])
    assert asked == ["google._domainkey.example.com"]


def test_random_selector_sender_is_explained_next_to_revoked_keys(monkeypatch):
    # amazon.com: old revoked keys under common names, live keys under Amazon SES's random ones
    monkeypatch.setattr(dkim_analyzer, "safe_dns_query", fake_dns(spf="v=spf1 include:amazonses.com -all", keys={"s1": "v=DKIM1; k=rsa; p="}))
    r = dkim_analyzer.analyze_dkim("example.com")
    issue = next(i for i in r["issues"] if i["type"] == "only_revoked_dkim")
    assert "Amazon SES" in issue["description"] and r["analysis"]["providers"] == ["Amazon SES"]


def test_cloudflare_email_routing_and_resend_keys_are_found(monkeypatch):
    # mailguardpro.site itself: Cloudflare Email Routing receives, Resend sends (from send.<domain>)
    key = f"v=DKIM1; k=rsa; p={K2048}"
    monkeypatch.setattr(dkim_analyzer, "safe_dns_query", fake_dns(
        spf="v=spf1 include:_spf.mx.cloudflare.net ~all", mx="17 route1.mx.cloudflare.net.", keys={"cf2024-1": key, "resend": key}))
    r = dkim_analyzer.analyze_dkim("example.com")
    assert r["analysis"]["providers"] == ["Cloudflare Email Routing"] and "cf2024-1" in r["analysis"]["selectors_found"]


def test_resend_key_is_found_without_a_provider_hint(monkeypatch):
    # Resend's SPF lives on send.<domain>, so nothing at the domain names it; the selector is probed anyway
    monkeypatch.setattr(dkim_analyzer, "safe_dns_query", fake_dns(spf="v=spf1 -all", keys={"resend": f"v=DKIM1; k=rsa; p={K2048}"}))
    r = dkim_analyzer.analyze_dkim("example.com")
    assert r["exists"] and r["analysis"]["selectors_found"] == ["resend"]
