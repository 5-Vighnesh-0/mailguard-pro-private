"""
test_dns_host.py — Telling which provider hosts a domain's DNS from its nameservers (offline).
"""

from email_checker import dns_host


def test_known_hosts_are_recognised():
    assert dns_host.match(["ashton.ns.cloudflare.com."])["id"] == "cloudflare"
    assert dns_host.match(["ns51.domaincontrol.com"])["name"] == "GoDaddy"
    assert dns_host.match(["dns1.registrar-servers.com"])["id"] == "namecheap"
    assert dns_host.match(["ns-1087.awsdns-07.org"])["id"] == "route53"
    assert dns_host.match(["ns-cloud-a1.googledomains.com"])["id"] == "google"
    assert dns_host.match(["ns1.example-isp.net"]) is None


def test_looks_up_the_zone_not_the_subdomain(monkeypatch):
    asked = []
    monkeypatch.setattr(dns_host, "safe_dns_query", lambda name, rtype: asked.append(name) or ["ullis.ns.cloudflare.com."])
    r = dns_host.detect("mail.example.co.uk")
    assert asked == ["example.co.uk"] and r["zone"] == "example.co.uk" and r["host"]["name"] == "Cloudflare"


def test_lookup_failure_is_just_unknown(monkeypatch):
    def boom(name, rtype):
        raise RuntimeError("SERVFAIL")
    monkeypatch.setattr(dns_host, "safe_dns_query", boom)
    assert dns_host.detect("example.com") == {"zone": "example.com", "nameservers": [], "host": None}
