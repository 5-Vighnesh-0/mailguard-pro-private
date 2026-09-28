"""
PTR / FCrDNS for mail servers, and DMARC external report authorization (RFC 7489 §7.1).
"""

from email_checker import dmarc_analyzer, ptr_analyzer
from email_checker.errors import DNSTimeoutError


def fake_dns(table):
    def query(name, rtype):
        value = table.get((name, rtype), [])
        if isinstance(value, Exception):
            raise value
        return value
    return query


# --- PTR ---

def test_ptr_matching_and_missing(monkeypatch):
    monkeypatch.setattr(ptr_analyzer, "safe_dns_query", fake_dns({
        ("example.com", "MX"): ["10 mx1.example.com.", "20 mx2.example.com."],
        ("mx1.example.com", "A"): ["192.0.2.1"],
        ("mx2.example.com", "A"): ["192.0.2.2"],
        ("1.2.0.192.in-addr.arpa", "PTR"): ["mx1.example.com."],
    }))
    r = ptr_analyzer.analyze_ptr("example.com")
    hosts = {h["ip"]: h for h in r["analysis"]["hosts"]}
    assert hosts["192.0.2.1"]["status"] == "match" and hosts["192.0.2.1"]["ptr"] == "mx1.example.com"
    assert hosts["192.0.2.2"]["status"] == "missing"
    assert [i["type"] for i in r["issues"]] == ["no_ptr"]
    assert r["exists"] is True and r["score"] == 1 and r["max_score"] == 2


def test_ptr_that_does_not_resolve_back_is_a_mismatch(monkeypatch):
    monkeypatch.setattr(ptr_analyzer, "safe_dns_query", fake_dns({
        ("example.com", "MX"): ["10 mx1.example.com."],
        ("mx1.example.com", "A"): ["192.0.2.1"],
        ("1.2.0.192.in-addr.arpa", "PTR"): ["host.isp.example.net."],
        ("host.isp.example.net", "A"): ["198.51.100.9"],
    }))
    r = ptr_analyzer.analyze_ptr("example.com")
    assert r["analysis"]["hosts"][0]["status"] == "mismatch"
    assert [i["type"] for i in r["issues"]] == ["ptr_mismatch"]


def test_ptr_without_mx_is_not_applicable(monkeypatch):
    monkeypatch.setattr(ptr_analyzer, "safe_dns_query", fake_dns({}))
    r = ptr_analyzer.analyze_ptr("example.com")
    assert r["exists"] is False and r["issues"] == [] and r["analysis"]["hosts"] == []


def test_ptr_timeout_is_unknown(monkeypatch):
    monkeypatch.setattr(ptr_analyzer, "safe_dns_query", fake_dns({("example.com", "MX"): DNSTimeoutError("timeout")}))
    assert ptr_analyzer.analyze_ptr("example.com")["analysis"].get("error")


# --- DMARC external reporting ---

def test_external_rua_needs_authorization(monkeypatch):
    monkeypatch.setattr(dmarc_analyzer, "safe_dns_query", fake_dns({
        ("example.com._report._dmarc.reports.vendor.net", "TXT"): [],
        ("example.com._report._dmarc.dmarc.partner.org", "TXT"): ["v=DMARC1"],
    }))
    issues, found = dmarc_analyzer.check_external_reporting(
        "example.com", ["mailto:dmarc@example.com", "mailto:x@reports.vendor.net", "mailto:y@dmarc.partner.org!10m"]
    )
    assert {f["domain"]: f["authorized"] for f in found} == {"reports.vendor.net": False, "dmarc.partner.org": True}
    assert [i["type"] for i in issues] == ["unauthorized_external_rua"]
    assert "reports.vendor.net" in issues[0]["description"]


def test_external_rua_lookup_timeout_is_unknown(monkeypatch):
    monkeypatch.setattr(dmarc_analyzer, "safe_dns_query", fake_dns({
        ("example.com._report._dmarc.vendor.net", "TXT"): DNSTimeoutError("timeout"),
    }))
    issues, found = dmarc_analyzer.check_external_reporting("example.com", ["mailto:a@vendor.net"])
    assert issues == [] and found[0]["authorized"] is None
