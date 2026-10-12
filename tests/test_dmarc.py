from email_checker import dmarc_analyzer


def test_multiple_dmarc_records_mean_no_policy(monkeypatch):
    # RFC 7489 §6.6.3: more than one record and receivers apply no DMARC at all
    records = ["v=DMARC1; p=reject; rua=mailto:d@example.com", "v=DMARC1; p=none"]
    monkeypatch.setattr(dmarc_analyzer, "find_dmarc_records", lambda d: (records, d))
    monkeypatch.setattr(dmarc_analyzer, "check_external_reporting", lambda *a: ([], []))
    r = dmarc_analyzer.analyze_dmarc("example.com")
    assert r["analysis"]["policy"] == "none"
    assert r["score"] <= 10


def test_duplicate_records_fix_keeps_declared_policy_and_says_delete(monkeypatch):
    from email_checker import advisor, generator

    records = ["v=DMARC1; p=reject; rua=mailto:d@example.com", "v=DMARC1; p=none"]
    monkeypatch.setattr(dmarc_analyzer, "find_dmarc_records", lambda d: (records, d))
    monkeypatch.setattr(dmarc_analyzer, "check_external_reporting", lambda *a: ([], []))
    dmarc = dmarc_analyzer.analyze_dmarc("example.com")
    rec = generator._dmarc_record("example.com", {"dmarc": dmarc})
    assert "p=quarantine" not in rec["value"] and "p=none" not in rec["value"]
    assert any("Delete the other DMARC record" in n for n in rec["notes"])
    assert advisor.generate_rollout_plan(dmarc)[0]["action"] == "Maintain p=reject"


def _dmarc(policy, rua=True):
    tags = {"v": "DMARC1", "p": policy, **({"rua": "mailto:d@example.com"} if rua else {})}
    return {"exists": True, "issues": [], "analysis": {"policy": policy, "tags": tags, "has_reporting": rua}}


def test_tightening_phases_are_gated_on_report_evidence():
    # DNS can't show who sends for a domain: p=reject must wait for aggregate reports
    # showing every legitimate source passing aligned SPF or DKIM (RFC 7489 §4.2)
    from email_checker import advisor

    plan = advisor.generate_rollout_plan(_dmarc("none"))
    assert [p["action"] for p in plan][-1] == "Move to p=reject"
    for p in plan[1:]:
        assert "aligned SPF or aligned DKIM" in p["gate"]


def test_without_rua_reporting_comes_first_and_tightening_is_blocked():
    from email_checker import advisor

    plan = advisor.generate_rollout_plan(_dmarc("quarantine", rua=False))
    assert plan[0]["action"].startswith("Add rua=")
    assert all("Blocked until" in p["gate"] for p in plan[1:])


def test_suggested_record_does_not_tighten_without_reports():
    from email_checker import generator

    rec = generator._dmarc_record("example.com", {"dmarc": _dmarc("quarantine", rua=False)})
    assert "p=quarantine" in rec["value"] and "rua=mailto:" in rec["value"]
    assert any("only after" in n for n in rec["notes"])
