"""
test_report_inbox_api.py — Hosted DMARC report inboxes over HTTP: sign up by email, open, upload, delete (offline).
"""

import re
from pathlib import Path

import app as app_module
import pytest
from email_checker import dmarc_analyzer, mailer, report_store, senders

SAMPLE = (Path(__file__).resolve().parent.parent / "frontend" / "public" / "samples" / "dmarc-sample-not-ready.xml").read_bytes()


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("MONITOR_DB", str(tmp_path / "inbox.db"))
    monkeypatch.setenv("MAIL_BACKEND", "console")
    mailer.outbox.clear()
    monkeypatch.setattr(senders, "safe_dns_query", lambda name, rtype: [])  # senders stay unnamed
    monkeypatch.setattr(dmarc_analyzer, "safe_dns_query", lambda name, rtype: ["v=DMARC1; p=none"] if name == "_dmarc.example.com" else [])
    monkeypatch.setattr(app_module, "validate_domain_safe", lambda d: d.strip().lower())
    app_module.app.config["TESTING"] = True
    return app_module.app.test_client()


def sign_up(client):
    r = client.post("/api/report-inboxes", json={"domain": "example.com", "email": "owner@example.com"})
    assert r.status_code == 201 and "token" not in r.get_json()  # the link only goes to the email address
    return re.search(r"/reports/inbox/([\w-]+)", mailer.outbox[-1].get_content()).group(1)


def test_sign_up_emails_a_link_that_opens_the_inbox(client):
    token = sign_up(client)
    body = client.get(f"/api/report-inboxes/{token}").get_json()
    assert body["domain"] == "example.com" and body["address"].endswith("@" + report_store.REPORTS_DOMAIN)
    assert body["dmarc_record"] == "v=DMARC1; p=none" and body["receiving"] is False
    assert body["suggested_record"] == f"v=DMARC1; p=none; rua=mailto:{body['address']}"
    assert body["verdict"]["step"] == "wait"
    assert report_store.inbox_for_token(token)["confirmed"] == 1  # opening the emailed link confirms it


def test_upload_saves_once_and_shows_in_the_verdict(client):
    token = sign_up(client)
    first = client.post(f"/api/report-inboxes/{token}/reports", data={"file": (__import__("io").BytesIO(SAMPLE), "r.xml")})
    again = client.post(f"/api/report-inboxes/{token}/reports", data={"file": (__import__("io").BytesIO(SAMPLE), "r.xml")})
    assert first.status_code == 201 and first.get_json()["stored"]
    assert again.status_code == 200 and again.get_json()["duplicate"]
    v = client.get(f"/api/report-inboxes/{token}").get_json()["verdict"]
    assert v["reports"] == 1 and v["total"] > 0 and v["timeline"][0]["passed"] + v["timeline"][0]["failed"] == v["total"]


def test_bad_uploads_and_bad_links_are_refused(client):
    token = sign_up(client)
    assert client.post(f"/api/report-inboxes/{token}/reports", data={"file": (__import__("io").BytesIO(b"x"), "r.pdf")}).status_code == 400
    assert client.post(f"/api/report-inboxes/{token}/reports", data={"file": (__import__("io").BytesIO(b"<feedback/>"), "r.xml")}).status_code == 400
    assert client.get("/api/report-inboxes/not-a-real-token").status_code == 404
    assert client.post("/api/report-inboxes", json={"domain": "example.com", "email": "nope"}).status_code == 400


def test_delete_removes_the_inbox(client):
    token = sign_up(client)
    assert client.delete(f"/api/report-inboxes/{token}").get_json()["status"] == "removed"
    assert client.get(f"/api/report-inboxes/{token}").status_code == 404


@pytest.mark.parametrize("current, expected", [
    (None, "v=DMARC1; p=none; rua=mailto:r1@x.site"),
    ("v=DMARC1; p=reject", "v=DMARC1; p=reject; rua=mailto:r1@x.site"),
    ("v=DMARC1; p=quarantine; rua=mailto:a@example.com;", "v=DMARC1; p=quarantine; rua=mailto:a@example.com,mailto:r1@x.site"),
    ("v=DMARC1; p=none; rua=mailto:r1@x.site", "v=DMARC1; p=none; rua=mailto:r1@x.site"),
])
def test_suggested_record_adds_our_address_once(current, expected):
    assert report_store.suggested_record(current, "r1@x.site") == expected
