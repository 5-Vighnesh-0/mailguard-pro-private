"""
test_mtasts.py — MTA-STS parsing, MX matching, scoring and SSRF guard (offline).
"""

import pytest
from email_checker import mtasts_analyzer as m

POLICY = "version: STSv1\nmode: enforce\nmx: mx1.example.com\nmx: *.mail.example.com\nmax_age: 604800\n"


def dns(table):
    return lambda name, rtype="TXT": table.get((name, rtype), [])


@pytest.fixture
def example_dns(monkeypatch):
    table = {
        ("_mta-sts.example.com", "TXT"): ["v=STSv1; id=20250101T000000"],
        ("example.com", "MX"): ["10 mx1.example.com.", "20 a.mail.example.com."],
    }
    monkeypatch.setattr(m, "safe_dns_query", dns(table))
    return table


class TestParsing:
    def test_policy_lines(self):
        p = m.parse_policy(POLICY)
        assert p["version"] == "STSv1" and p["mode"] == "enforce" and p["max_age"] == 604800
        assert p["mx"] == ["mx1.example.com", "*.mail.example.com"]

    @pytest.mark.parametrize(
        "pattern,host,ok",
        [
            ("mx1.example.com", "MX1.example.com.", True),
            ("*.mail.example.com", "a.mail.example.com", True),
            ("*.mail.example.com", "a.b.mail.example.com", False),  # wildcard = one label only
            ("*.mail.example.com", "mail.example.com", False),
            ("mx1.example.com", "mx2.example.com", False),
        ],
    )
    def test_mx_matching(self, pattern, host, ok):
        assert m.mx_matches(pattern, host) is ok


class TestScoring:
    def test_enforce_full_marks(self, example_dns):
        r = m.analyze_mtasts("example.com", fetch=lambda d: (POLICY, None, None))
        assert r["score"] == 5 and r["issues"] == []

    def test_uncovered_mx_in_enforce_is_high(self, example_dns):
        policy = POLICY.replace("mx: *.mail.example.com\n", "")
        r = m.analyze_mtasts("example.com", fetch=lambda d: (policy, None, None))
        issue = next(i for i in r["issues"] if i["type"] == "mtasts_mx_mismatch")
        assert issue["severity"] == "high" and "a.mail.example.com" in issue["description"]
        assert r["score"] == 4

    def test_testing_mode(self, example_dns):
        r = m.analyze_mtasts("example.com", fetch=lambda d: (POLICY.replace("enforce", "testing"), None, None))
        assert r["score"] == 4 and any(i["type"] == "mtasts_testing" for i in r["issues"])

    def test_txt_without_reachable_policy(self, example_dns):
        r = m.analyze_mtasts("example.com", fetch=lambda d: (None, "policy_fetch_failed", "HTTP 404"))
        assert r["exists"] and r["score"] == 1
        assert r["issues"][0]["severity"] == "high"

    def test_absent(self, monkeypatch):
        monkeypatch.setattr(m, "safe_dns_query", dns({}))
        r = m.analyze_mtasts("example.com", fetch=lambda d: pytest.fail("must not fetch"))
        assert not r["exists"] and r["score"] == 0


class TestSsrfGuard:
    @pytest.mark.parametrize("ip", ["127.0.0.1", "10.0.0.5", "169.254.169.254", "192.168.1.1", "::1", "fd00::1"])
    def test_internal_addresses_refused(self, monkeypatch, ip):
        monkeypatch.setattr(m.socket, "getaddrinfo", lambda *a, **k: [(None, None, None, None, (ip, 443))])
        assert m.resolve_public_ip("mta-sts.evil.example") is None

    def test_mixed_answer_refused(self, monkeypatch):
        answers = [(None, None, None, None, ("93.184.216.34", 443)), (None, None, None, None, ("127.0.0.1", 443))]
        monkeypatch.setattr(m.socket, "getaddrinfo", lambda *a, **k: answers)
        assert m.resolve_public_ip("mta-sts.evil.example") is None

    def test_unresolvable_policy_host_is_reported(self, monkeypatch):
        monkeypatch.setattr(m, "resolve_public_ip", lambda host: None)
        text, err, _ = m.fetch_policy("example.com")
        assert text is None and err == "policy_host_unresolvable"
