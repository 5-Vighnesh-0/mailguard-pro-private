"""
test_report_verdict.py — The 14-day "safe to enforce?" verdict over saved DMARC reports (offline).
"""

import pytest
from email_checker import report_store
from email_checker.report_verdict import verdict

DAY = 86400
NOW = 1_800_000_000
GOOD = "192.0.2.10"  # your mail provider, passing
SPOOF = "203.0.113.66"  # unknown, fails everything
CRM = "198.51.100.20"  # a service of yours sending unaligned


def xml(org, rid, day, p, rows):
    """A minimal aggregate report for example.com covering one day `day` days before NOW."""
    begin = NOW - day * DAY
    recs = "".join(
        f"<record><row><source_ip>{ip}</source_ip><count>{n}</count><policy_evaluated><disposition>none</disposition>"
        f"<dkim>{dkim}</dkim><spf>{spf}</spf></policy_evaluated></row><identifiers><header_from>example.com</header_from></identifiers>"
        f"<auth_results><dkim><domain>{d_dom}</domain><result>{d_res}</result></dkim></auth_results></record>"
        for ip, n, dkim, spf, d_dom, d_res in rows
    )
    return (f"<feedback><report_metadata><org_name>{org}</org_name><email>r@{org}</email><report_id>{rid}</report_id>"
            f"<date_range><begin>{begin}</begin><end>{begin + DAY - 1}</end></date_range></report_metadata>"
            f"<policy_published><domain>example.com</domain><p>{p}</p></policy_published>{recs}</feedback>").encode()


GOOD_ROW = (GOOD, 500, "pass", "pass", "example.com", "pass")
SPOOF_ROW = (SPOOF, 40, "fail", "fail", "evil.example", "fail")
CRM_ROW = (CRM, 60, "fail", "fail", "crm-vendor.example", "pass")  # passes DKIM, but for its own domain


def names(sources):
    return {s["source_ip"]: {"name": "Google" if s["source_ip"] == GOOD else None, "host": None, "how": None} for s in sources}


@pytest.fixture
def inbox(tmp_path, monkeypatch):
    monkeypatch.setenv("MONITOR_DB", str(tmp_path / "v.db"))
    return report_store.inbox_for_token(report_store.create_inbox("example.com", "o@example.com")["token"])


def save(inbox, days, p, rows, org="google.com"):
    for d in days:
        report_store.store_report(inbox, xml(org, f"{org}-{d}", d, p, rows), "r.xml")


def test_no_reports_waits(inbox):
    v = verdict(inbox["id"], now=NOW, name=names)
    assert v["step"] == "wait" and v["reports"] == 0 and v["pass_rate"] is None


def test_too_early_waits_even_if_all_pass(inbox):
    save(inbox, [2, 1], "none", [GOOD_ROW])
    v = verdict(inbox["id"], now=NOW, name=names)
    assert v["step"] == "wait" and "at least 7 days" in v["message"]


def test_your_failing_sender_must_be_fixed_first(inbox):
    save(inbox, range(1, 9), "none", [GOOD_ROW, CRM_ROW, SPOOF_ROW])
    v = verdict(inbox["id"], now=NOW, name=names)
    assert v["step"] == "fix" and [t["source_ip"] for t in v["yours_failing"]] == [CRM]
    assert v["yours_failing"][0]["fix"] and [t["source_ip"] for t in v["spoofing"]] == [SPOOF]
    assert v["pass_rate"] == round(100 * 500 / 600, 1) and v["legit_pass_rate"] == round(100 * 500 / 560, 1)


def test_known_provider_failing_counts_as_yours(inbox):
    # Google, named by reverse DNS, failing: a service of yours to fix, not a spoofer
    save(inbox, range(1, 9), "none", [GOOD_ROW, (GOOD, 50, "fail", "fail", "x.example", "fail")])
    v = verdict(inbox["id"], now=NOW, name=names)
    assert v["step"] == "fix" and v["yours_failing"][0]["sender"]["name"] == "Google"


def test_ready_steps_up_one_policy_at_a_time(inbox):
    save(inbox, range(1, 9), "none", [GOOD_ROW, SPOOF_ROW])
    save(inbox, range(1, 4), "none", [GOOD_ROW], org="outlook.com")
    v = verdict(inbox["id"], now=NOW, name=names)
    assert v["step"] == "quarantine" and "stop 1 unknown source" in v["message"]
    assert v["receivers"] == ["google.com", "outlook.com"] and v["legit_pass_rate"] == 100.0
    assert v["passing"][0]["receivers"] == ["google.com", "outlook.com"]


def test_quarantine_moves_to_reject_and_reject_is_done(inbox):
    save(inbox, range(1, 9), "quarantine", [GOOD_ROW])
    assert verdict(inbox["id"], now=NOW, name=names)["step"] == "reject"
    save(inbox, [0], "reject", [GOOD_ROW], org="yahoo.com")  # newest report decides the current policy
    assert verdict(inbox["id"], now=NOW, name=names)["step"] == "done"


def test_old_reports_fall_out_of_the_window(inbox):
    save(inbox, range(20, 30), "none", [SPOOF_ROW])  # weeks ago
    save(inbox, range(1, 9), "none", [GOOD_ROW])
    v = verdict(inbox["id"], now=NOW, name=names)
    assert v["spoofing"] == [] and v["total"] == 500 * 8
