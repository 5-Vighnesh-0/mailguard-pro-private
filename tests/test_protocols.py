"""
test_protocols.py — DANE, DNSSEC validation states, null MX, SPF void lookups (offline).
"""

from email_checker import dane_analyzer, dnssec_analyzer, mx_analyzer, spf_analyzer


def dns(table):
    return lambda name, rtype="TXT", **k: table.get((name, rtype), [])


class TestDane:
    MX = {("example.com", "MX"): ["10 mx1.example.com.", "20 mx2.example.com."]}

    def run(self, monkeypatch, statuses):
        monkeypatch.setattr(dane_analyzer, "safe_dns_query", dns(self.MX))

        def validate(name, rtype):
            host = name.split("._tcp.")[1]
            status, has = statuses[host]
            return {"status": status, "answers": ["3 1 1 abcd"] if has else []}

        return dane_analyzer.analyze_dane("example.com", validate=validate)

    def test_all_hosts_validated(self, monkeypatch):
        assert self.run(monkeypatch, {"mx1.example.com": ("secure", True), "mx2.example.com": ("secure", True)})["score"] == 5

    def test_partial(self, monkeypatch):
        r = self.run(monkeypatch, {"mx1.example.com": ("secure", True), "mx2.example.com": ("secure", False)})
        assert r["score"] == 3 and r["issues"][0]["type"] == "dane_partial"

    def test_unsigned_tlsa_is_ignored_by_senders(self, monkeypatch):
        r = self.run(monkeypatch, {"mx1.example.com": ("insecure", True), "mx2.example.com": ("insecure", True)})
        assert r["score"] == 1 and r["issues"][0]["type"] == "dane_unsigned"

    def test_no_tlsa(self, monkeypatch):
        r = self.run(monkeypatch, {"mx1.example.com": ("secure", False), "mx2.example.com": ("secure", False)})
        assert not r["exists"] and r["score"] == 0


class TestDnssecValidation:
    def run(self, monkeypatch, status, ds=True):
        monkeypatch.setattr(dnssec_analyzer, "validating_query", lambda n, t: {"status": status, "validator": "1.1.1.1", "answers": []})

        class RR:
            rrset = True

            def __iter__(self):
                return iter([type("D", (), {"to_text": lambda s: "12345 13 2 ABCD"})()] if ds else [])

        monkeypatch.setattr(dnssec_analyzer.dns.resolver, "resolve", lambda *a, **k: RR() if ds else type("E", (), {"rrset": None})())
        return dnssec_analyzer.analyze_dnssec("example.com")

    def test_secure(self, monkeypatch):
        assert self.run(monkeypatch, "secure")["score"] == 10

    def test_bogus_is_critical(self, monkeypatch):
        r = self.run(monkeypatch, "bogus")
        assert r["score"] == 0 and r["issues"][0]["severity"] == "critical"

    def test_ds_but_unconfirmed(self, monkeypatch):
        assert self.run(monkeypatch, "error")["score"] == 8


class TestNullMx:
    def test_null_mx_is_valid_configuration(self, monkeypatch):
        class Rd:
            preference = 0
            exchange = "."

        monkeypatch.setattr(mx_analyzer.dns.resolver, "resolve", lambda *a, **k: [Rd()])
        r = mx_analyzer.analyze_mx("parked.example")
        assert r["score"] == 10 and r["analysis"]["null_mx"] and r["issues"][0]["type"] == "null_mx"


class TestSpfVoidLookups:
    def test_three_void_lookups_is_permerror(self, monkeypatch):
        monkeypatch.setattr(spf_analyzer, "safe_dns_query", dns({
            ("example.com", "TXT"): ["v=spf1 include:gone1.example include:gone2.example include:gone3.example -all"],
        }))
        r = spf_analyzer.analyze_spf("example.com")
        assert r["analysis"]["void_lookups"] == 3 and r["analysis"]["permerror"]
        assert any(i["type"] == "too_many_void_lookups" for i in r["issues"])
        assert r["score"] <= 10

    def test_long_record_is_fine_below_udp_limit(self, monkeypatch):
        rec = "v=spf1 " + " ".join(f"ip4:192.0.2.{i}" for i in range(20)) + " -all"
        monkeypatch.setattr(spf_analyzer, "safe_dns_query", dns({("example.com", "TXT"): [rec]}))
        r = spf_analyzer.analyze_spf("example.com")
        assert 255 < len(rec) <= 450 and r["score"] == 40

    def test_unknown_mechanism_in_an_include_is_permerror(self, monkeypatch):
        # Yandex's _spf-ipv4-x.yandex.ru really publishes "ipv4:" (checkdmarc caught it, we didn't)
        monkeypatch.setattr(spf_analyzer, "safe_dns_query", dns({
            ("example.com", "TXT"): ["v=spf1 include:_spf.example.net -all"],
            ("_spf.example.net", "TXT"): ["v=spf1 ipv4:192.0.2.0/24 ip4:198.51.100.0/24 ~all"],
        }))
        r = spf_analyzer.analyze_spf("example.com")
        assert r["analysis"]["permerror"]
        issue = next(i for i in r["issues"] if i["type"] == "include_invalid_spf")
        assert "ipv4:192.0.2.0/24" in issue["description"]

    def test_long_include_chain_is_counted_in_full(self, monkeypatch):
        # appsflyer.com: spf -> spf1 -> ... -> spf5; a depth cap of 5 undercounted it (checkdmarc caught it)
        table = {("example.com", "TXT"): ["v=spf1 include:s0.example.net -all"]}
        for i in range(7):
            table[(f"s{i}.example.net", "TXT")] = [f"v=spf1 include:s{i + 1}.example.net ~all"]
        table[("s7.example.net", "TXT")] = ["v=spf1 ip4:192.0.2.1 ~all"]
        monkeypatch.setattr(spf_analyzer, "safe_dns_query", dns(table))
        r = spf_analyzer.analyze_spf("example.com")
        assert r["analysis"]["lookup_count"] == 8 and not r["analysis"]["permerror"]

    def test_glued_verification_token_is_permerror(self, monkeypatch):
        # fanfiction.net / venturebeat.com: "-all" + "google-site-verification=..." with no space between
        for rec in (["v=spf1 ip4:192.0.2.1 -allgoogle-site-verification=abc"], ["v=spf1 ip4:192.0.2.1 ~allapple-domain-verification=x"]):
            monkeypatch.setattr(spf_analyzer, "safe_dns_query", dns({("example.com", "TXT"): rec}))
            r = spf_analyzer.analyze_spf("example.com")
            assert r["analysis"]["permerror"] and any(i["type"] == "unknown_mechanism" for i in r["issues"])

    def test_unknown_well_formed_modifier_is_ignored(self, monkeypatch):
        monkeypatch.setattr(spf_analyzer, "safe_dns_query", dns({("example.com", "TXT"): ["v=spf1 ip4:192.0.2.1 foo.bar=baz -all"]}))
        assert not spf_analyzer.analyze_spf("example.com")["analysis"]["permerror"]

    def test_include_loop_is_permerror(self, monkeypatch):
        # rule34.gg includes itself
        monkeypatch.setattr(spf_analyzer, "safe_dns_query", dns({("example.com", "TXT"): ["v=spf1 ip4:192.0.2.1 include:example.com ~all"]}))
        r = spf_analyzer.analyze_spf("example.com")
        assert r["analysis"]["permerror"] and any("loop" in i["description"] for i in r["issues"])

    def test_same_include_in_two_branches_is_not_a_loop(self, monkeypatch):
        monkeypatch.setattr(spf_analyzer, "safe_dns_query", dns({
            ("example.com", "TXT"): ["v=spf1 include:a.example.net include:b.example.net -all"],
            ("a.example.net", "TXT"): ["v=spf1 include:_spf.example.org ~all"],
            ("b.example.net", "TXT"): ["v=spf1 include:_spf.example.org ~all"],
            ("_spf.example.org", "TXT"): ["v=spf1 ip4:192.0.2.0/24 ~all"],
        }))
        assert not spf_analyzer.analyze_spf("example.com")["analysis"]["permerror"]

    def test_repeated_include_counts_its_nested_lookups_again(self, monkeypatch):
        # nitrotype.com: sendgrid.net (which includes ab.sendgrid.net) appears twice; checkdmarc counted 11, we said 10
        monkeypatch.setattr(spf_analyzer, "safe_dns_query", dns({
            ("example.com", "TXT"): ["v=spf1 include:a.example.net include:esp.example.org -all"],
            ("a.example.net", "TXT"): ["v=spf1 include:esp.example.org ~all"],
            ("esp.example.org", "TXT"): ["v=spf1 include:ab.esp.example.org ~all"],
            ("ab.esp.example.org", "TXT"): ["v=spf1 ip4:192.0.2.0/24 ~all"],
        }))
        assert spf_analyzer.analyze_spf("example.com")["analysis"]["lookup_count"] == 5  # a, esp, ab, then esp and ab again

    def test_redirect_is_ignored_when_record_has_all(self, monkeypatch):
        # headtopics.com: "redirect=_spf.yandex.net include:_spf.yandex.net ~all" costs one branch, not two
        monkeypatch.setattr(spf_analyzer, "safe_dns_query", dns({
            ("example.com", "TXT"): ["v=spf1 redirect=_spf.example.net include:_spf.example.net ~all"],
            ("_spf.example.net", "TXT"): ["v=spf1 include:a.example.net include:b.example.net ~all"],
            ("a.example.net", "TXT"): ["v=spf1 ip4:192.0.2.0/24 ~all"],
            ("b.example.net", "TXT"): ["v=spf1 ip4:198.51.100.0/24 ~all"],
        }))
        assert spf_analyzer.analyze_spf("example.com")["analysis"]["lookup_count"] == 3

    def test_bad_ip_values_are_permerror(self, monkeypatch):
        # can.az publishes "ip4:" with nothing after it
        for rec in ("v=spf1 ip4: ~all", "v=spf1 ip4:2001:db8::1 ~all", "v=spf1 ip4:192.0.2.0/28ip4:198.51.100.1 ~all"):
            monkeypatch.setattr(spf_analyzer, "safe_dns_query", dns({("example.com", "TXT"): [rec]}))
            assert spf_analyzer.analyze_spf("example.com")["analysis"]["permerror"], rec
