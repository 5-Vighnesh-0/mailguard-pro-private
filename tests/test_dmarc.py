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
