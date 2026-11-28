"""
test_parsers.py — Offline regression tests for record parsing (no network).

DNS is monkeypatched so these run deterministically in CI.
"""

import base64

import pytest
from email_checker import blacklist_analyzer, dkim_analyzer, dmarc_analyzer, spf_analyzer
from email_checker.dkim_analyzer import detect_dkim_issues, extract_key_length, key_strength
from email_checker.spf_analyzer import count_dns_lookups, detect_spf_issues, parse_mechanism


# ---------------------------------------------------------------- helpers


def _der(tag: int, content: bytes) -> bytes:
    n = len(content)
    if n < 0x80:
        length = bytes([n])
    else:
        raw = n.to_bytes((n.bit_length() + 7) // 8, "big")
        length = bytes([0x80 | len(raw)]) + raw
    return bytes([tag]) + length + content


def rsa_key_b64(bits: int, spki: bool = True) -> str:
    """Base64 DKIM p= value for an RSA key whose modulus is exactly `bits` long."""
    modulus = b"\x00" + b"\xc0" + b"\x00" * (bits // 8 - 1)
    pkcs1 = _der(0x30, _der(0x02, modulus) + _der(0x02, b"\x01\x00\x01"))
    if not spki:
        return base64.b64encode(pkcs1).decode()
    rsa_oid = bytes.fromhex("2a864886f70d010101")
    algo = _der(0x30, _der(0x06, rsa_oid) + _der(0x05, b""))
    return base64.b64encode(_der(0x30, algo + _der(0x03, b"\x00" + pkcs1))).decode()


def fake_dns(table: dict):
    def query(name, rtype="TXT"):
        return table.get((name, rtype), [])

    return query


# ---------------------------------------------------------------- SPF


class TestSpfParsing:
    def test_redirect_is_a_modifier(self):
        m = parse_mechanism("redirect=_spf.example.com")
        assert m["type"] == "redirect" and m["value"] == "_spf.example.com"

    def test_cidr_suffix_keeps_mechanism_type(self):
        assert parse_mechanism("a/24")["type"] == "a"
        assert parse_mechanism("-mx/26")["type"] == "mx"

    def test_mx_counts_as_one_lookup(self):
        parsed = [parse_mechanism(x) for x in ["mx", "-all"]]
        assert count_dns_lookups(parsed, "example.com") == 1

    def test_redirect_is_followed(self, monkeypatch):
        monkeypatch.setattr(
            spf_analyzer,
            "safe_dns_query",
            fake_dns({("_spf.example.com", "TXT"): ["v=spf1 include:a.example include:b.example -all"]}),
        )
        parsed = [parse_mechanism("redirect=_spf.example.com")]
        # redirect itself + two includes inside the target
        assert count_dns_lookups(parsed, "example.com") == 3

    def test_redirect_satisfies_all_requirement(self):
        parsed = [parse_mechanism(x) for x in ["ip4:192.0.2.1", "redirect=_spf.example.com"]]
        types = [i["type"] for i in detect_spf_issues("", parsed)]
        assert "no_all_mechanism" not in types

    def test_exp_after_all_still_detects_softfail(self):
        parsed = [parse_mechanism(x) for x in ["ip4:192.0.2.1", "~all", "exp=why.example.com"]]
        types = [i["type"] for i in detect_spf_issues("", parsed)]
        assert "softfail_all" in types and "no_all_mechanism" not in types

    def test_unknown_mechanism_is_permerror(self):
        # RFC 7208 §5: an unknown mechanism makes evaluation a PermError;
        # unknown modifiers (name=value) are ignored
        parsed = [parse_mechanism(x) for x in ["ip4:192.0.2.1", "foo:bar", "bogus=1", "-all"]]
        issues = [i for i in detect_spf_issues("", parsed) if i["type"] == "unknown_mechanism"]
        assert len(issues) == 1 and issues[0]["severity"] == "high" and "foo" in issues[0]["description"]

    def test_neutral_all_is_flagged(self):
        parsed = [parse_mechanism(x) for x in ["ip4:192.0.2.1", "?all"]]
        assert "neutral_all" in [i["type"] for i in detect_spf_issues("", parsed)]


# ---------------------------------------------------------------- DKIM


class TestDkimKeys:
    @pytest.mark.parametrize("bits", [1024, 2048, 3072, 4096])
    def test_rsa_modulus_length(self, bits):
        assert extract_key_length(rsa_key_b64(bits)) == bits

    def test_pkcs1_key(self):
        assert extract_key_length(rsa_key_b64(2048, spki=False)) == 2048

    def test_ed25519_is_strong(self):
        key = base64.b64encode(b"\x01" * 32).decode()
        assert extract_key_length(key, "ed25519") == 256
        assert key_strength(256, "ed25519") >= 2048

    def test_missing_version_tag_is_allowed(self):
        tags = {"k": "rsa", "p": rsa_key_b64(2048)}
        issues = detect_dkim_issues(tags, 2048, "s1")
        assert not any(i["type"] == "invalid_dkim_version" for i in issues)

    def test_wrong_version_is_flagged(self):
        tags = {"v": "DKIM2", "p": rsa_key_b64(2048)}
        assert any(i["type"] == "invalid_dkim_version" for i in detect_dkim_issues(tags, 2048, "s1"))

    def test_empty_p_is_revoked_not_invalid(self):
        types = [i["type"] for i in detect_dkim_issues({"v": "DKIM1", "p": ""}, 0, "old")]
        assert types == ["revoked_key"]

    def test_raw_record_matches_strongest_selector(self, monkeypatch):
        monkeypatch.setattr(
            dkim_analyzer,
            "safe_dns_query",
            fake_dns(
                {
                    ("default._domainkey.example.com", "TXT"): [f"v=DKIM1; p={rsa_key_b64(1024)}"],
                    ("google._domainkey.example.com", "TXT"): [f"v=DKIM1; p={rsa_key_b64(2048)}"],
                }
            ),
        )
        r = dkim_analyzer.analyze_dkim("example.com")
        assert r["analysis"]["strongest_selector"] == "google"
        assert rsa_key_b64(2048) in r["raw_record"]
        assert r["analysis"]["best_key_length"] == 2048


# ---------------------------------------------------------------- DMARC


class TestDmarcInheritance:
    def test_subdomain_inherits_org_policy(self, monkeypatch):
        monkeypatch.setattr(
            dmarc_analyzer,
            "safe_dns_query",
            fake_dns({("_dmarc.example.com", "TXT"): ["v=DMARC1; p=quarantine; sp=reject; rua=mailto:d@example.com"]}),
        )
        r = dmarc_analyzer.analyze_dmarc("mail.example.com")
        assert r["exists"]
        assert r["analysis"]["inherited"] and r["analysis"]["policy_domain"] == "example.com"
        assert r["analysis"]["policy"] == "reject"  # sp= applies to subdomains
        assert not any(i["type"] == "no_dmarc_record" for i in r["issues"])

    def test_public_suffix_policy_applies_when_nothing_else(self, monkeypatch):
        # ny.gov: no record of its own; CISA's _dmarc.gov (RFC 9091) has sp=none, so existing domains only get monitoring
        psd = "v=DMARC1; p=reject; sp=none; np=reject; rua=mailto:dotgov_dmarc@cisa.dhs.gov; psd=y"
        monkeypatch.setattr(dmarc_analyzer, "safe_dns_query", fake_dns({("_dmarc.gov", "TXT"): [psd]}))
        r = dmarc_analyzer.analyze_dmarc("ny.gov")
        a = r["analysis"]
        assert r["exists"] and a["psd"] and a["policy_domain"] == "gov" and a["policy"] == "none"
        assert not a["has_reporting"] and a["external_reporting"] == []  # the reports go to the registry, not the owner
        assert any(i["type"] == "psd_policy_only" for i in r["issues"])

    def test_public_suffix_is_not_used_when_org_has_a_record(self, monkeypatch):
        monkeypatch.setattr(dmarc_analyzer, "safe_dns_query", fake_dns({
            ("_dmarc.ny.gov", "TXT"): ["v=DMARC1; p=reject"], ("_dmarc.gov", "TXT"): ["v=DMARC1; p=none; psd=y"]}))
        r = dmarc_analyzer.analyze_dmarc("mail.ny.gov")
        assert r["analysis"]["policy_domain"] == "ny.gov" and not r["analysis"]["psd"]

    def test_own_record_wins(self, monkeypatch):
        monkeypatch.setattr(
            dmarc_analyzer,
            "safe_dns_query",
            fake_dns(
                {
                    ("_dmarc.mail.example.com", "TXT"): ["v=DMARC1; p=none"],
                    ("_dmarc.example.com", "TXT"): ["v=DMARC1; p=reject"],
                }
            ),
        )
        r = dmarc_analyzer.analyze_dmarc("mail.example.com")
        assert r["analysis"]["policy"] == "none" and not r["analysis"]["inherited"]

    def test_missing_p_is_flagged(self):
        types = [i["type"] for i in dmarc_analyzer.detect_dmarc_issues({"v": "DMARC1"})]
        assert "missing_policy" in types

    def test_no_reporting_is_medium(self):
        # Without rua there is no evidence for tightening the policy safely
        issue = next(i for i in dmarc_analyzer.detect_dmarc_issues({"v": "DMARC1", "p": "reject"}) if i["type"] == "no_reporting")
        assert issue["severity"] == "medium"


# ---------------------------------------------------------------- DNSBL


class _Answer:
    def __init__(self, ip):
        self.ip = ip

    def to_text(self):
        return self.ip


class TestBlocklistCodes:
    @pytest.mark.parametrize(
        "codes,expected",
        [
            (["127.0.0.2"], "listed"),
            (["127.0.0.4", "127.0.0.10"], "listed"),
            (["127.255.255.254"], "error"),  # Spamhaus: query via public resolver
            (["127.255.255.252"], "error"),
        ],
    )
    def test_return_codes(self, monkeypatch, codes, expected):
        fake = type("R", (), {"resolve": lambda self, *a, **k: [_Answer(c) for c in codes]})()
        monkeypatch.setattr(blacklist_analyzer, "dnsbl_resolver", lambda: fake)
        assert blacklist_analyzer.check_blacklist("192.0.2.1", "zen.spamhaus.org") == expected

    def test_nxdomain_is_clean(self, monkeypatch):
        def nx(self, *a, **k):
            raise blacklist_analyzer.dns.resolver.NXDOMAIN()

        monkeypatch.setattr(blacklist_analyzer, "dnsbl_resolver", lambda: type("R", (), {"resolve": nx})())
        assert blacklist_analyzer.check_blacklist("192.0.2.1", "bl.spamcop.net") == "clean"


# ---------------------------------------------------------------- custom selectors


class TestCustomSelectors:
    def test_parse_selectors_sanitizes_and_caps(self):
        import app

        assert app.parse_selectors("pf2014, ../etc ,s1; rm,PF2014") == ["pf2014", "etc", "s1rm"]
        assert len(app.parse_selectors([f"s{i}" for i in range(20)])) == 5
        assert app.parse_selectors({"not": "a list"}) == []

    def test_custom_selector_is_found(self, monkeypatch):
        monkeypatch.setattr(
            dkim_analyzer,
            "safe_dns_query",
            fake_dns({("corp2024._domainkey.example.com", "TXT"): [f"v=DKIM1; p={rsa_key_b64(2048)}"]}),
        )
        without = dkim_analyzer.analyze_dkim("example.com")
        with_sel = dkim_analyzer.analyze_dkim("example.com", extra_selectors=["corp2024"])
        assert not without["exists"]
        assert with_sel["exists"] and with_sel["analysis"]["strongest_selector"] == "corp2024"
        assert with_sel["analysis"]["custom_selectors"] == ["corp2024"]


# ---------------------------------------------------------------- public suffix list


class TestPublicSuffix:
    @pytest.mark.parametrize(
        "domain,org",
        [
            ("mail.example.com", "example.com"),
            ("a.b.example.co.uk", "example.co.uk"),
            ("site.github.io", "site.github.io"),  # github.io is a public suffix
            ("example.com", "example.com"),
        ],
    )
    def test_registrable_domain(self, domain, org):
        from email_checker.domains import registrable_domain

        assert registrable_domain(domain) == org

    def test_dmarc_fallback_skips_public_suffix(self, monkeypatch):
        seen = []

        def query(name, rtype="TXT"):
            seen.append(name)
            return {"_dmarc.example.co.uk": ["v=DMARC1; p=reject"]}.get(name, [])

        monkeypatch.setattr(dmarc_analyzer, "safe_dns_query", query)
        r = dmarc_analyzer.analyze_dmarc("mail.example.co.uk")
        assert r["analysis"]["policy_domain"] == "example.co.uk"
        assert "_dmarc.co.uk" not in seen and "_dmarc.uk" not in seen


def test_date_selectors_are_probed(monkeypatch):
    """Regression: a 100-query cap used to skip Google's 20230601-style selectors."""
    monkeypatch.setattr(
        dkim_analyzer,
        "safe_dns_query",
        fake_dns({("20230601._domainkey.example.com", "TXT"): [f"v=DKIM1; p={rsa_key_b64(2048)}"]}),
    )
    assert dkim_analyzer.analyze_dkim("example.com")["analysis"]["strongest_selector"] == "20230601"


def test_only_revoked_keys_is_not_dkim(monkeypatch):
    monkeypatch.setattr(
        dkim_analyzer, "safe_dns_query", fake_dns({("20230601._domainkey.example.com", "TXT"): ["v=DKIM1; k=rsa; p="]})
    )
    r = dkim_analyzer.analyze_dkim("example.com")
    assert not r["exists"] and r["score"] == 0
    assert r["issues"][0]["type"] == "only_revoked_dkim"
    assert r["analysis"]["revoked_selectors"] == ["20230601"]


# ---------------------------------------------------------------- BIMI


class TestBimi:
    def _bimi(self, monkeypatch, record):
        from email_checker import bimi_analyzer

        monkeypatch.setattr(bimi_analyzer, "safe_dns_query", fake_dns({("default._bimi.example.com", "TXT"): [record]}))
        return bimi_analyzer

    def test_full_marks_need_enforced_dmarc(self, monkeypatch):
        b = self._bimi(monkeypatch, "v=BIMI1; l=https://example.com/logo.svg; a=https://example.com/vmc.pem")
        good = b.apply_dmarc_requirement(b.analyze_bimi("example.com"), {"exists": True, "analysis": {"policy": "reject", "percentage": 100}})
        assert good["score"] == 5 and good["issues"] == []

    def test_dmarc_none_makes_bimi_inert(self, monkeypatch):
        b = self._bimi(monkeypatch, "v=BIMI1; l=https://example.com/logo.svg; a=https://example.com/vmc.pem")
        weak = b.apply_dmarc_requirement(b.analyze_bimi("example.com"), {"exists": True, "analysis": {"policy": "none", "percentage": 100}})
        assert weak["score"] == 1 and weak["issues"][0]["type"] == "bimi_dmarc_not_enforced"

    def test_partial_pct_is_not_enforced(self, monkeypatch):
        b = self._bimi(monkeypatch, "v=BIMI1; l=https://example.com/logo.svg;")
        r = b.apply_dmarc_requirement(b.analyze_bimi("example.com"), {"exists": True, "analysis": {"policy": "reject", "percentage": 50}})
        assert not r["analysis"]["dmarc_enforced"]

    def test_logo_and_vmc_checks(self, monkeypatch):
        b = self._bimi(monkeypatch, "v=BIMI1; l=http://example.com/logo.png")
        types = [i["type"] for i in b.analyze_bimi("example.com")["issues"]]
        assert "bimi_bad_logo" in types and "bimi_no_vmc" in types


# ---------------------------------------------------------------- resolvers


class TestResolvers:
    def test_spec_parsing(self):
        from email_checker.resolvers import parse_spec

        # interleaved so a retry goes to a different provider
        assert parse_spec("google, 9.9.9.9") == ["8.8.8.8", "9.9.9.9", "8.8.4.4"]
        assert parse_spec("system") == []
        with pytest.raises(ValueError):
            parse_spec("bogus")

    def test_authoritative_skips_internal_nameserver_ips(self, monkeypatch):
        from email_checker import resolvers

        class NS:
            target = type("T", (), {"to_text": lambda self: "ns.evil.example."})()

        class A:
            def __init__(self, ip):
                self.ip = ip

            def to_text(self):
                return self.ip

        def fake_resolve(name, rtype, **k):
            return [NS()] if rtype == "NS" else [A("169.254.169.254"), A("10.0.0.1"), A("192.0.2.53")]

        monkeypatch.setattr(resolvers.dns.resolver, "resolve", fake_resolve)
        # 192.0.2.0/24 is documentation space (reserved), so nothing is left
        assert resolvers._authoritative_ips("evil.example") == []

    def test_prefix_filter(self):
        from email_checker.resolvers import _only

        a = _only({"status": "ok", "answers": ["google-site-verification=x", "v=spf1 -all"]}, "v=spf1")
        assert a["answers"] == ["v=spf1 -all"]
        assert _only({"status": "ok", "answers": ["x=1"]}, "v=spf1")["status"] == "no_answer"


def test_failover_resolver_benches_dead_server(monkeypatch):
    import dns.resolver
    from email_checker.resolvers import FailoverResolver, parse_spec

    assert parse_spec("google,cloudflare")[:2] == ["8.8.8.8", "1.1.1.1"]  # providers interleaved

    class Answer:
        nameserver = "1.1.1.1"  # the first server timed out, the second answered

    monkeypatch.setattr(dns.resolver.Resolver, "resolve", lambda self, *a, **k: Answer())
    r = FailoverResolver(["8.8.8.8", "1.1.1.1"])
    r.resolve("example.com", "A")
    assert r.benched() == ["8.8.8.8"]
    r.resolve("example.com", "A")
    assert [str(n) for n in r.nameservers][0] == "1.1.1.1"  # healthy server tried first now
