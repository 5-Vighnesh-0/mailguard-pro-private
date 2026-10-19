"""
test_report_store.py — Hosted DMARC report inboxes: ownership by address, saving, de-duplication.
"""

from pathlib import Path

import pytest
from email_checker import report_store
from email_checker.dmarc_reports import ReportError

SAMPLES = Path(__file__).resolve().parent.parent / "frontend" / "public" / "samples"
NOT_READY = (SAMPLES / "dmarc-sample-not-ready.xml").read_bytes()  # for example.com
READY = (SAMPLES / "dmarc-sample-ready.xml").read_bytes()


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("MONITOR_DB", str(tmp_path / "reports.db"))


def test_inbox_has_a_private_link_and_its_own_address():
    a = report_store.create_inbox("Example.com", "Owner@Example.com")
    b = report_store.create_inbox("example.com", "someone-else@example.org")
    assert a["address"].endswith("@" + report_store.REPORTS_DOMAIN) and a["address"] != b["address"]
    assert report_store.inbox_for_token(a["token"])["domain"] == "example.com"
    assert report_store.inbox_for_address(a["address"].upper())["id"] == a["id"]
    assert report_store.inbox_for_token("wrong") is None and report_store.inbox_for_address("r123@elsewhere.com") is None


def test_saves_a_report_once_with_its_sources():
    inbox = report_store.inbox_for_token(report_store.create_inbox("example.com", "o@example.com")["token"])
    first = report_store.store_report(inbox, NOT_READY, "r.xml")
    again = report_store.store_report(inbox, NOT_READY, "r.xml")  # receivers sometimes resend
    assert first["stored"] and again["duplicate"] and not again["stored"]
    report_store.store_report(inbox, READY, "r2.xml")
    reports = report_store.reports_for(inbox["id"])
    assert len(reports) == 2
    saved = next(r for r in reports if r["report_id"] == "sample-not-ready-0001")
    assert saved["total"] == first["summary"]["total_messages"] and saved["passed"] == first["summary"]["dmarc_pass"]
    assert sum(s["count"] for s in saved["sources"]) == saved["total"]
    assert {s["classification"] for s in saved["sources"]} <= {"pass", "misaligned", "unauthenticated"}
    assert "auth_results" in saved["sources"][0]["detail"]


def test_report_for_another_domain_is_refused():
    # Each inbox only takes reports about its own domain (and its subdomains)
    inbox = report_store.inbox_for_token(report_store.create_inbox("other.org", "o@other.org")["token"])
    with pytest.raises(ReportError, match="example.com, not other.org"):
        report_store.store_report(inbox, NOT_READY, "r.xml")
    assert report_store.reports_for(inbox["id"]) == []


def test_limits_and_validation():
    with pytest.raises(report_store.InboxError):
        report_store.create_inbox("example.com", "not-an-email")
    for _ in range(report_store.MAX_INBOXES_PER_EMAIL):
        report_store.create_inbox("example.com", "busy@example.com")
    with pytest.raises(report_store.InboxError, match="at most"):
        report_store.create_inbox("example.com", "busy@example.com")


def test_prune_drops_old_reports_and_their_sources():
    inbox = report_store.inbox_for_token(report_store.create_inbox("example.com", "o@example.com")["token"])
    report_store.store_report(inbox, NOT_READY, "r.xml")
    end = report_store.reports_for(inbox["id"])[0]["end_at"]
    assert report_store.prune(now=end + (report_store.KEEP_DAYS - 1) * 86400) == 0
    assert report_store.prune(now=end + (report_store.KEEP_DAYS + 1) * 86400) == 1
    with report_store.connect() as conn:
        assert conn.execute("SELECT COUNT(*) AS n FROM dmarc_report_sources").fetchone()["n"] == 0
