"""
test_report_alerts.py — Alerts and weekly summaries for hosted DMARC report inboxes (offline).
"""

import pytest
from email_checker import mailer, report_alerts, report_store
from tests.test_report_verdict import CRM_ROW, GOOD_ROW, NOW, SPOOF_ROW, xml

UNNAMED = {"name": None, "host": None, "how": None}


def no_names(ip, detail=None):
    return UNNAMED


@pytest.fixture
def inbox(tmp_path, monkeypatch):
    monkeypatch.setenv("MONITOR_DB", str(tmp_path / "a.db"))
    monkeypatch.setenv("MAIL_BACKEND", "console")
    mailer.outbox.clear()
    made = report_store.create_inbox("example.com", "owner@example.com")
    box = report_store.inbox_for_token(made["token"])
    report_store.confirm(box)
    return report_store.inbox_for_token(made["token"])


def save(inbox, day, rows, org="google.com"):
    return report_store.store_report(inbox, xml(org, f"{org}-{day}", day, "none", rows), "r.xml")["summary"]


def test_new_failing_sender_of_yours_is_emailed_once(inbox):
    fresh = report_alerts.after_report(inbox, save(inbox, 2, [GOOD_ROW, CRM_ROW]), name=no_names, now=NOW)
    assert [f["source_ip"] for f in fresh] == [CRM_ROW[0]] and len(mailer.outbox) == 1
    assert "New sender failing DMARC for example.com" in mailer.outbox[-1]["Subject"]
    assert "60 of 60 messages failed" in mailer.outbox[-1].get_content()
    # the same sender in the next day's report: no second email
    assert report_alerts.after_report(inbox, save(inbox, 1, [GOOD_ROW, CRM_ROW]), name=no_names, now=NOW) == []
    assert len(mailer.outbox) == 1


def test_known_provider_failing_alerts_but_spoofers_never_do(inbox):
    summary = save(inbox, 2, [GOOD_ROW, SPOOF_ROW])
    assert report_alerts.after_report(inbox, summary, name=no_names, now=NOW) == []  # unknown server: spoofing
    named = lambda ip, detail=None: {"name": "SendGrid", "host": None, "how": "DKIM"} if ip == SPOOF_ROW[0] else UNNAMED
    assert [f["sender"]["name"] for f in report_alerts.after_report(inbox, summary, name=named, now=NOW)] == ["SendGrid"]


def test_tiny_failures_and_unconfirmed_inboxes_stay_quiet(inbox):
    trickle = (CRM_ROW[0], 3, "fail", "fail", "crm-vendor.example", "pass")
    assert report_alerts.after_report(inbox, save(inbox, 2, [GOOD_ROW, trickle]), name=no_names, now=NOW) == []
    unconfirmed = report_store.inbox_for_token(report_store.create_inbox("example.com", "new@example.com")["token"])
    assert report_alerts.after_report(unconfirmed, save(unconfirmed, 2, [GOOD_ROW, CRM_ROW]), name=no_names, now=NOW) == []
    assert mailer.outbox == []


def test_weekly_digest_once_per_week_for_inboxes_with_reports(inbox, monkeypatch):
    monkeypatch.setattr(report_alerts.senders, "identify_all", lambda sources: {})
    monkeypatch.setattr("email_checker.report_verdict.senders.identify_all", lambda sources: {})
    quiet = report_store.inbox_for_token(report_store.create_inbox("quiet.example", "q@example.com")["token"])
    report_store.confirm(quiet)
    save(inbox, 2, [GOOD_ROW, SPOOF_ROW])
    import time
    now = int(time.time())
    assert report_alerts.weekly_digests(now=now) == ["example.com"]  # quiet.example had no reports
    body = mailer.outbox[-1].get_content()
    assert "Spoofed messages:  40 from 1 unknown server" in body and "Next step:" in body
    assert report_alerts.weekly_digests(now=now + 3600) == []  # same week: not again
    assert report_alerts.weekly_digests(now=now + 7 * 86400 + 60) == []  # next week, but no new reports that week
