"""
test_inbound_reports.py — DMARC reports arriving by email through the Cloudflare Worker (offline).
"""

import gzip
from email.message import EmailMessage
from pathlib import Path

import app as app_module
import pytest
from email_checker import report_store

SAMPLES = Path(__file__).resolve().parent.parent / "frontend" / "public" / "samples"
REPORT = (SAMPLES / "dmarc-sample-not-ready.xml").read_bytes()  # about example.com


def report_email(to: str, attachments: list[tuple[str, bytes, str]]) -> bytes:
    """An aggregate report email the way Google/Microsoft send one: gzipped XML attached."""
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = "noreply-dmarc-support@google.com", to, "Report domain: example.com Submitter: google.com"
    msg.set_content("This is an aggregate report from google.com.")
    for name, data, ctype in attachments:
        maintype, subtype = ctype.split("/")
        msg.add_attachment(data, maintype=maintype, subtype=subtype, filename=name)
    return msg.as_bytes()


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("MONITOR_DB", str(tmp_path / "in.db"))
    monkeypatch.setenv("INBOUND_TOKEN", "test-inbound-secret")
    app_module.app.config["TESTING"] = True
    return app_module.app.test_client()


@pytest.fixture
def inbox(client):
    made = report_store.create_inbox("example.com", "o@example.com")
    return made


def post(client, to, raw, token="test-inbound-secret"):
    return client.post("/api/inbound/dmarc", data=raw, headers={"Authorization": f"Bearer {token}", "X-Recipient": to, "Content-Type": "message/rfc822"})


def test_emailed_gzip_report_is_saved_once(client, inbox):
    raw = report_email(inbox["address"], [("google.com!example.com!1759708800!1759795199.xml.gz", gzip.compress(REPORT), "application/gzip")])
    first, again = post(client, inbox["address"], raw).get_json(), post(client, inbox["address"], raw).get_json()
    assert first == {"inbox": True, "stored": 1, "duplicates": 0, "rejected": 0}
    assert again["stored"] == 0 and again["duplicates"] == 1
    assert len(report_store.reports_for(inbox["id"])) == 1


def test_plain_xml_and_zip_attachments_work(client, inbox):
    import io
    import zipfile
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("report.xml", (SAMPLES / "dmarc-sample-ready.xml").read_bytes())
    raw = report_email(inbox["address"], [("r.xml", REPORT, "text/xml"), ("r.zip", buf.getvalue(), "application/zip")])
    assert post(client, inbox["address"], raw).get_json()["stored"] == 2


def test_unknown_address_and_junk_are_dropped_quietly(client, inbox):
    raw = report_email("rnobody@" + report_store.REPORTS_DOMAIN, [("r.xml", REPORT, "text/xml")])
    assert post(client, "rnobody@" + report_store.REPORTS_DOMAIN, raw).get_json()["inbox"] is False
    junk = report_email(inbox["address"], [("notes.xml", b"<not-a-report/>", "text/xml")])
    assert post(client, inbox["address"], junk).get_json() == {"inbox": True, "stored": 0, "duplicates": 0, "rejected": 1}
    assert post(client, inbox["address"], report_email(inbox["address"], [])).get_json()["stored"] == 0  # no attachment


def test_report_about_another_domain_is_rejected(client):
    other = report_store.create_inbox("other.org", "o@other.org")
    raw = report_email(other["address"], [("r.xml", REPORT, "text/xml")])  # the report is about example.com
    assert post(client, other["address"], raw).get_json()["rejected"] == 1
    assert report_store.reports_for(other["id"]) == []


def test_needs_the_shared_secret(client, inbox, monkeypatch):
    raw = report_email(inbox["address"], [("r.xml", REPORT, "text/xml")])
    assert post(client, inbox["address"], raw, token="wrong").status_code == 401
    monkeypatch.delenv("INBOUND_TOKEN")
    assert post(client, inbox["address"], raw).status_code == 503  # not configured: refuse rather than accept anyone
