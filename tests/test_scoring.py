"""
test_scoring.py — Weighted score, grade caps and breakdown.
"""

from email_checker.scoring import calculate_overall_score, grade_caps


def comp(score, max_score, exists=True, analysis=None):
    return {"exists": exists, "score": score, "max_score": max_score, "analysis": analysis or {}}


def perfect(**over):
    r = dict(
        spf_result=comp(40, 40, analysis={"effective_all": "-", "permerror": False}),
        dkim_result=comp(30, 30),
        dmarc_result=comp(30, 30, analysis={"policy": "reject", "percentage": 100}),
        mx_result=comp(10, 10),
        dnssec_result=comp(10, 10),
        tlsrpt_result=comp(5, 5),
        bimi_result=comp(5, 5),
        mtasts_result=comp(5, 5),
        blacklist_result=comp(10, 10, analysis={"blacklisted": []}),
    )
    r.update(over)
    return r


def test_perfect_domain():
    o = calculate_overall_score(**perfect())
    assert o["overall_score"] == 100 and o["grade"] == "A" and o["caps"] == []


def test_breakdown_sums_to_score():
    o = calculate_overall_score(**perfect(dnssec_result=comp(0, 10, exists=False)))
    assert round(sum(b["earned"] for b in o["breakdown"].values())) == o["uncapped_score"] == 95


def test_spoofable_domain_capped_at_d():
    o = calculate_overall_score(**perfect(dmarc_result=comp(10, 30, analysis={"policy": "none", "percentage": 100})))
    assert o["uncapped_score"] > 69 and o["overall_score"] == 69 and o["grade"] == "D"
    assert o["capped_by"] == "dmarc_not_enforced"


def test_permerror_spf_and_blocklist():
    caps = grade_caps(
        spf=comp(10, 40, analysis={"permerror": True}),
        dmarc=comp(30, 30, analysis={"policy": "reject", "percentage": 100}),
        blacklist=comp(0, 10, analysis={"blacklisted": [{"ip": "192.0.2.1"}]}),
    )
    assert {c["id"] for c in caps} == {"spf_permerror", "blacklisted"}
    assert min(c["max"] for c in caps) == 59


def test_missing_dkim_caps_at_c():
    o = calculate_overall_score(**perfect(dkim_result=comp(0, 30, exists=False)))
    assert o["overall_score"] == 79 and o["grade"] == "C"


def test_legacy_call_without_blacklist_still_works():
    o = calculate_overall_score(spf_result=comp(40, 40, analysis={"effective_all": "-"}), dkim_result=comp(30, 30),
                                dmarc_result=comp(30, 30, analysis={"policy": "reject", "percentage": 100}))
    assert "overall_score" in o


def test_timed_out_analyzers_never_cap():
    timed_out = {"exists": False, "score": 0, "max_score": 0, "analysis": {"error": "Timed out", "timed_out": True}}
    assert grade_caps(spf=timed_out, dkim=timed_out, dmarc=timed_out) == []
