"""
test_senders.py — Naming the IPs in DMARC reports, without being fooled by a PTR record (offline).
"""

import pytest
from email_checker import senders


def dns(table):
    def query(name, rtype):
        if (name, rtype) == ("error.example", "A"):
            raise RuntimeError("SERVFAIL")
        return table.get((name, rtype), [])
    return query


@pytest.fixture
def fake(monkeypatch):
    def use(table):
        monkeypatch.setattr(senders, "safe_dns_query", dns(table))
    return use


def test_confirmed_reverse_dns_names_the_provider(fake):
    fake({("41.220.85.209.in-addr.arpa", "PTR"): ["mail-sor-f41.google.com."],
          ("mail-sor-f41.google.com", "A"): ["209.85.220.41"]})
    assert senders.identify("209.85.220.41") == {"name": "Google", "host": "mail-sor-f41.google.com", "how": "reverse DNS"}


def test_a_ptr_that_does_not_point_back_is_not_trusted(fake):
    # A spoofer can name their own IP mail.google.com; google.com's DNS won't point back at it
    fake({("7.113.0.203.in-addr.arpa", "PTR"): ["mail.google.com."], ("mail.google.com", "A"): ["142.250.0.1"]})
    assert senders.identify("203.0.113.7") == {"name": None, "host": None, "how": None}


def test_ipv6_is_confirmed_with_aaaa(fake):
    ip = "2a00:1450:4864:20::130"
    import ipaddress
    fake({(ipaddress.ip_address(ip).reverse_pointer, "PTR"): ["mail-lj1-x130.google.com."],
          ("mail-lj1-x130.google.com", "AAAA"): [ip]})
    assert senders.identify(ip)["name"] == "Google"


def test_passing_dkim_from_a_provider_names_it(fake):
    fake({})
    detail = {"auth_results": {"dkim": [{"domain": "example.com", "result": "pass"}, {"domain": "sendgrid.net", "result": "pass"}]}}
    assert senders.identify("198.51.100.9", detail) == {"name": "SendGrid", "host": None, "how": "DKIM"}
    detail["auth_results"]["dkim"][1]["result"] = "fail"  # a failing signature proves nothing
    assert senders.identify("198.51.100.9", detail)["name"] is None


def test_unknown_host_is_shown_only_when_confirmed(fake):
    fake({("9.100.51.198.in-addr.arpa", "PTR"): ["mx1.small-isp.example."], ("mx1.small-isp.example", "A"): ["198.51.100.9"]})
    assert senders.identify("198.51.100.9") == {"name": None, "host": "mx1.small-isp.example", "how": None}


def test_lookup_failures_and_bad_input_are_just_unnamed(fake):
    fake({("5.100.51.198.in-addr.arpa", "PTR"): ["error.example."]})
    assert senders.identify("198.51.100.5")["name"] is None
    assert senders.identify("unknown")["name"] is None  # reports use "unknown" when an IP is missing


def test_identify_all_looks_each_ip_up_once(fake, monkeypatch):
    calls = []
    monkeypatch.setattr(senders, "identify", lambda ip, detail=None: calls.append(ip) or {"name": None, "host": None, "how": None})
    out = senders.identify_all([{"source_ip": "192.0.2.1"}, {"source_ip": "192.0.2.1"}, {"source_ip": "192.0.2.2"}])
    assert sorted(out) == ["192.0.2.1", "192.0.2.2"] and sorted(calls) == ["192.0.2.1", "192.0.2.2"]
