"""
Regressions found by eval_reference.py (live scans vs checkdmarc + _domainkey probe).
"""

from email_checker import blacklist_analyzer, dkim_analyzer, spf_analyzer
from email_checker.scoring import calculate_overall_score
from email_checker.spf_analyzer import build_lookup_tree, expand_macros, parse_mechanism, parse_spf_record
from tests.test_scoring import comp, perfect


# --- Spamhaus PBL is policy, not a listing (apple.com was capped at F) ---

class _Answer:
    def __init__(self, text):
        self.text = text

    def to_text(self):
        return self.text


def _fake_dnsbl(code):
    class R:
        def resolve(self, *a, **k):
            return [_Answer(code)]
    return lambda: R()


def test_spamhaus_pbl_is_not_a_listing(monkeypatch):
    for code in ("127.0.0.10", "127.0.0.11"):
        monkeypatch.setattr(blacklist_analyzer, "dnsbl_resolver", _fake_dnsbl(code))
        assert blacklist_analyzer.check_blacklist("17.57.170.2", "zen.spamhaus.org") == "clean"


def test_spamhaus_sbl_is_still_a_listing(monkeypatch):
    monkeypatch.setattr(blacklist_analyzer, "dnsbl_resolver", _fake_dnsbl("127.0.0.2"))
    assert blacklist_analyzer.check_blacklist("192.0.2.1", "zen.spamhaus.org") == "listed"


# --- Revoked keys prove _domainkey exists; active keys may sit elsewhere (amazon, facebook) ---

def test_only_revoked_keys_marks_zone_present(monkeypatch):
    monkeypatch.setattr(dkim_analyzer, "_domainkey_absent", lambda d: False)
    monkeypatch.setattr(
        dkim_analyzer, "safe_dns_query",
        lambda name, rtype: ["v=DKIM1; k=rsa; p="] if name.startswith("zendesk1.") else [],
    )
    r = dkim_analyzer.analyze_dkim("example.com", selectors=["zendesk1", "google"])
    assert r["exists"] is False
    assert r["analysis"]["domainkey_zone"] == "present"
    assert r["analysis"]["revoked_selectors"] == ["zendesk1"]
    assert all(i["severity"] != "high" for i in r["issues"])


# --- DKIM we cannot verify is left out of the score, not scored as 0 (wikipedia) ---

def test_unverified_dkim_is_excluded_not_zeroed():
    unverified = comp(0, 30, exists=False, analysis={"domainkey_zone": "present"})
    o = calculate_overall_score(**perfect(dkim_result=unverified))
    assert o["overall_score"] == 100 and o["caps"] == []
    assert o["breakdown"]["dkim"]["weight"] == 0
    assert round(sum(b["earned"] for b in o["breakdown"].values())) == o["uncapped_score"]


def test_known_missing_dkim_still_counts():
    missing = comp(0, 30, exists=False, analysis={"domainkey_zone": "absent"})
    o = calculate_overall_score(**perfect(dkim_result=missing))
    assert o["breakdown"]["dkim"]["weight"] == 25 and o["uncapped_score"] == o["overall_score"] == 75


# --- SPF macros (adobe.com: include:%{d}.55.spf-protect.agari.com) ---

def test_expand_domain_macros():
    assert expand_macros("%{d}.55.spf-protect.agari.com", "adobe.com") == "adobe.com.55.spf-protect.agari.com"
    assert expand_macros("%{o}._spf.example.net", "mail.example.com") == "mail.example.com._spf.example.net"
    assert expand_macros("%{d2}.x.net", "a.b.example.com") == "example.com.x.net"
    assert expand_macros("%{dr}.x.net", "mail.example.com") == "com.example.mail.x.net"
    assert expand_macros("plain.example.net", "example.com") == "plain.example.net"


def test_sender_dependent_macros_cannot_be_expanded():
    assert expand_macros("%{i}._i.%{d}._d.espf.agari.com", "adobe.com") is None
    assert expand_macros("%{l}.%{s}.example.net", "example.com") is None


def test_macro_include_is_followed_not_permerror(monkeypatch):
    def fake(name, rtype):
        return ["v=spf1 ip4:192.0.2.0/24 -all"] if name == "adobe.com.55.spf-protect.agari.com" else []
    monkeypatch.setattr(spf_analyzer, "safe_dns_query", fake)
    record = "v=spf1 exists:%{i}._i.%{d}._d.espf.agari.com include:%{d}.55.spf-protect.agari.com include:%{i}.x.net -all"
    tree = build_lookup_tree([parse_mechanism(m) for m in parse_spf_record(record)], "adobe.com", record=record)
    followed, sender_dependent = tree["children"]
    assert followed["error"] is None and followed["domain"] == "adobe.com.55.spf-protect.agari.com"
    assert followed["ips"] == ["ip4:192.0.2.0/24"]
    assert sender_dependent["error"] is None and sender_dependent["note"]
    assert tree["cost"] == 3 and tree["void"] == 0


# --- A check that timed out is unknown, not 0% (paypal fell to F on one SPF timeout) ---

def test_timed_out_component_is_excluded_not_zeroed():
    timed_out = {"exists": False, "score": 0, "max_score": 0, "analysis": {"error": "Timed out", "timed_out": True}}
    o = calculate_overall_score(**perfect(spf_result=timed_out))
    assert o["overall_score"] == 100
    assert o["breakdown"]["spf"]["weight"] == 0
    assert o["excluded"] == ["spf"]


# --- Analyzers must report a timeout as unknown, not as "not configured" ---

import dns.exception  # noqa: E402
import pytest  # noqa: E402

from email_checker import bimi_analyzer, dnssec_analyzer, mx_analyzer, tlsrpt_analyzer  # noqa: E402
from email_checker.errors import DNSTimeoutError  # noqa: E402


def _raise_timeout(*a, **k):
    raise DNSTimeoutError("DNS timeout")


def _raise_dns_timeout(*a, **k):
    raise dns.exception.Timeout()


@pytest.mark.parametrize("module, fn, patch, raiser", [
    (bimi_analyzer, "analyze_bimi", "safe_dns_query", _raise_timeout),
    (tlsrpt_analyzer, "analyze_tlsrpt", "safe_dns_query", _raise_timeout),
    (mx_analyzer, "analyze_mx", "dns.resolver.resolve", _raise_dns_timeout),
    (dnssec_analyzer, "analyze_dnssec", "validating_query", _raise_dns_timeout),
])
def test_timeouts_are_reported_as_unknown(monkeypatch, module, fn, patch, raiser):
    if "." in patch:
        monkeypatch.setattr(patch, raiser)
    else:
        monkeypatch.setattr(module, patch, raiser)
    r = getattr(module, fn)("example.com")
    assert r["exists"] is False
    assert r["analysis"].get("error")


# --- A check that fails is retried once before being reported as unknown ---

import asyncio  # noqa: E402

import app  # noqa: E402

ANALYZERS = ["analyze_spf", "analyze_dkim", "analyze_dmarc", "analyze_mx", "analyze_blacklists"]


def _stub_all(monkeypatch):
    for name in ANALYZERS:
        monkeypatch.setattr(app, name, lambda *a, **k: {"exists": True, "analysis": {}, "issues": [], "score": 1, "max_score": 1})


def test_failed_check_is_retried(monkeypatch):
    _stub_all(monkeypatch)
    calls = []

    def flaky_spf(domain):
        calls.append(domain)
        if len(calls) == 1:
            raise DNSTimeoutError("DNS timeout")
        return {"exists": True, "analysis": {"permerror": False}, "issues": [], "score": 40, "max_score": 40}

    monkeypatch.setattr(app, "analyze_spf", flaky_spf)
    results = asyncio.run(app._run_all_analyzers("example.com"))
    assert len(calls) == 2 and results["spf"]["score"] == 40


def test_swallowed_error_is_retried(monkeypatch):
    _stub_all(monkeypatch)
    answers = iter([{"exists": False, "analysis": {"error": "MX lookup failed"}, "issues": [], "score": 0, "max_score": 10},
                    {"exists": True, "analysis": {}, "issues": [], "score": 8, "max_score": 10}])
    monkeypatch.setattr(app, "analyze_mx", lambda d: next(answers))
    assert asyncio.run(app._run_all_analyzers("example.com"))["mx"]["score"] == 8


def test_score_is_flagged_incomplete_when_a_check_stays_unknown():
    timed_out = {"exists": False, "score": 0, "max_score": 0, "analysis": {"error": "Timed out"}}
    assert calculate_overall_score(**perfect(spf_result=timed_out))["incomplete"] is True
    unverified = comp(0, 30, exists=False, analysis={"domainkey_zone": "present"})
    assert calculate_overall_score(**perfect(dkim_result=unverified))["incomplete"] is False


def test_incomplete_score_has_unknown_grade():
    # A check that failed even after a retry: report "unknown", not a confident letter
    timed_out = {"exists": False, "score": 0, "max_score": 0, "analysis": {"error": "Timed out"}}
    assert calculate_overall_score(**perfect(spf_result=timed_out))["grade"] == "?"
    unverified = comp(0, 30, exists=False, analysis={"domainkey_zone": "present"})
    assert calculate_overall_score(**perfect(dkim_result=unverified))["grade"] == "A"


# --- A scan where nothing answered is an error, not a 0/F report ---

def _fail_all(monkeypatch):
    for name in ANALYZERS:
        monkeypatch.setattr(app, name, _raise_timeout)


def test_scan_with_no_answers_raises(monkeypatch):
    _fail_all(monkeypatch)
    with pytest.raises(app.DNSLookupError):
        app._assess("example.com")


def test_api_reports_dns_outage_as_503(monkeypatch):
    _fail_all(monkeypatch)
    monkeypatch.setattr(app.domain_limiter, "allow", lambda d: True)
    resp = app.app.test_client().post("/api/scan", json={"domain": "example.com", "fresh": True})
    assert resp.status_code == 503 and "DNS" in resp.get_json()["error"]


def test_incomplete_report_is_not_cached(monkeypatch):
    monkeypatch.setattr(app.domain_limiter, "allow", lambda d: True)
    monkeypatch.setattr(app, "_assess", lambda d, s=None: {"overall": {"incomplete": True}})
    stored = []
    monkeypatch.setattr(app.assessment_cache, "set", lambda k, v: stored.append(k))
    app.get_assessment("example.com", fresh=True)
    assert stored == []


def test_holdout_misses_are_flagged():
    """Faults the frozen holdout (eval_holdout.py) found missed: invalid fo=, unknown DKIM key type, a /1 ip4 range."""
    from email_checker.dkim_analyzer import detect_dkim_issues
    from email_checker.dmarc_analyzer import detect_dmarc_issues, parse_dmarc_record
    from email_checker.spf_analyzer import detect_spf_issues, parse_mechanism, parse_spf_record

    assert "unknown_key_type" in [i["type"] for i in detect_dkim_issues({"v": "DKIM1", "k": "dsa", "p": "x"}, 2048, "s1")]
    assert "unknown_key_type" not in [i["type"] for i in detect_dkim_issues({"k": "ed25519", "p": "x"}, 256, "s1")]

    dmarc = lambda rec: [i["type"] for i in detect_dmarc_issues(parse_dmarc_record(rec))]
    assert "invalid_fo" in dmarc("v=DMARC1; p=reject; fo=9")
    assert "invalid_fo" not in dmarc("v=DMARC1; p=reject; fo=1:d")

    spf = lambda rec: [i["type"] for i in detect_spf_issues(rec, [parse_mechanism(m) for m in parse_spf_record(rec)])]
    assert "overly_broad_ip" in spf("v=spf1 ip4:0.0.0.0/1 -all")
    assert "overly_broad_ip" not in spf("v=spf1 ip4:10.0.0.0/8 ip6:2001:db8::/32 -all")


def test_tags_removed_by_rfc_9989_are_advisory():
    from email_checker.dmarc_analyzer import detect_dmarc_issues, parse_dmarc_record
    issues = detect_dmarc_issues(parse_dmarc_record("v=DMARC1; p=reject; pct=100; ri=3600; rua=mailto:d@example.com"))
    notice = next(i for i in issues if i["type"] == "obsolete_tags")
    assert notice["severity"] == "low" and "pct, ri" in notice["description"]
    assert not [i for i in detect_dmarc_issues(parse_dmarc_record("v=DMARC1; p=reject; rua=mailto:d@example.com")) if i["type"] == "obsolete_tags"]
