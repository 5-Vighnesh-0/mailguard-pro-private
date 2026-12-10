"""
test_dmarc_reports.py — DMARC aggregate (rua) report parsing and readiness (offline).
"""

import gzip
import io
import zipfile
from pathlib import Path

import app as app_module
import pytest
from email_checker.dmarc_reports import MAX_XML_BYTES, ReportError, summarize_report

SAMPLES = Path(__file__).resolve().parent.parent / "frontend" / "public" / "samples"
NOT_READY = (SAMPLES / "dmarc-sample-not-ready.xml").read_bytes()
READY = (SAMPLES / "dmarc-sample-ready.xml").read_bytes()


def _zip(members: dict) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in members.items():
            z.writestr(name, data)
    return buf.getvalue()


def _source(summary, ip):
    return next(s for s in summary["sources"] if s["source_ip"] == ip)


def test_parses_metadata_and_policy():
    s = summarize_report(NOT_READY, "report.xml")
    assert s["metadata"] == {
        "org_name": "Sample Mailbox Provider",
        "email": "noreply-dmarc@mailbox-provider.example",
        "report_id": "sample-not-ready-0001",
        "begin": 1759708800,
        "end": 1759795199,
    }
    assert s["policy"] == {"domain": "example.com", "adkim": "r", "aspf": "r", "p": "none", "sp": "none", "pct": 100}


def test_totals_and_pass_rule():
    s = summarize_report(NOT_READY, "report.xml")
    assert s["total_messages"] == 1200 + 30 + 340 + 57
    # 1200 pass both, 30 pass on aligned DKIM alone (SPF failed)
    assert s["dmarc_pass"] == 1230
    assert s["dmarc_pass_rate"] == round(1230 / 1627 * 100, 1)


def test_spf_alone_passes_dmarc():
    #For Linux
    #xml = NOT_READY.replace(b"<dkim>fail</dkim>\n        <spf>fail</spf>", b"<dkim>fail</dkim>\n        <spf>pass</spf>", 1)

    #For Windows
    xml = NOT_READY.replace(b"\r\n", b"\n").replace(b"<dkim>fail</dkim>\n        <spf>fail</spf>", b"<dkim>fail</dkim>\n        <spf>pass</spf>", 1)
    s = summarize_report(xml, "r.xml")
    assert _source(s, "198.51.100.25")["dmarc_pass"] == 340


def test_aggregates_per_source_ip():
    s = summarize_report(NOT_READY, "report.xml")
    own = _source(s, "192.0.2.10")
    assert own["count"] == 1230
    assert own["dkim_aligned_pass"] == 1230 and own["spf_aligned_pass"] == 1200
    assert own["dmarc_pass"] == 1230 and own["dmarc_fail"] == 0
    assert own["header_from"] == ["example.com"]
    assert own["classification"] == "pass"
    assert {"domain": "example.com", "result": "pass", "selector": "s1"} in own["auth_results"]["dkim"]
    assert s["sources"][0]["source_ip"] == "192.0.2.10"  # busiest first


def test_classifies_misaligned_and_unauthenticated():
    s = summarize_report(NOT_READY, "report.xml")
    newsletter = _source(s, "198.51.100.25")
    assert newsletter["classification"] == "misaligned"
    assert newsletter["auth_results"]["spf"] == [{"domain": "bounce.newsletter-tool.example", "result": "pass"}]
    assert newsletter["envelope_from"] == ["bounce.newsletter-tool.example"]
    assert "DKIM" in newsletter["fix"]
    spoof = _source(s, "203.0.113.66")
    assert spoof["classification"] == "unauthenticated"
    assert s["failing_sources"] == 2


def test_readiness_not_ready_lists_blocked_sources():
    r = summarize_report(NOT_READY, "report.xml")["readiness"]
    assert r["ready"] is False
    # Only the misaligned (likely legitimate) service blocks readiness; the spoofer is what p=reject stops
    assert r["blocked"] == ["198.51.100.25"]
    assert r["spoofing_stopped"] == ["203.0.113.66"]
    assert "in this report" in r["summary"]


def test_steady_spoofing_does_not_block_readiness():
    xml = READY.replace(b"</feedback>", b"""<record><row><source_ip>203.0.113.66</source_ip><count>500</count>
      <policy_evaluated><disposition>none</disposition><dkim>fail</dkim><spf>fail</spf></policy_evaluated></row>
      <identifiers><header_from>example.com</header_from></identifiers><auth_results/></record></feedback>""")
    r = summarize_report(xml, "r.xml")["readiness"]
    assert r["ready"] is True and r["blocked"] == [] and r["spoofing_stopped"] == ["203.0.113.66"]


def test_readiness_ready():
    s = summarize_report(READY, "report.xml")
    assert s["readiness"]["ready"] is True and s["readiness"]["blocked"] == []
    assert s["failing_sources"] == 0 and s["dmarc_pass_rate"] == 100.0
    assert "in this report" in s["readiness"]["summary"]


def test_trivial_failing_volume_does_not_block():
    xml = READY.replace(b"</feedback>", b"""<record><row><source_ip>203.0.113.9</source_ip><count>2</count>
      <policy_evaluated><disposition>none</disposition><dkim>fail</dkim><spf>fail</spf></policy_evaluated></row>
      <identifiers><header_from>example.com</header_from></identifiers><auth_results/></record></feedback>""")
    s = summarize_report(xml, "r.xml")
    assert s["failing_sources"] == 1 and s["readiness"]["ready"] is True


def test_gzip_and_zip_variants():
    base = summarize_report(NOT_READY, "r.xml")
    assert summarize_report(gzip.compress(NOT_READY), "r.xml.gz") == base
    assert summarize_report(gzip.compress(NOT_READY), "r.gz") == base
    assert summarize_report(_zip({"r.xml": NOT_READY}), "r.zip") == base


def test_namespaced_xml_and_missing_optional_elements():
    xml = b"""<?xml version="1.0"?>
<feedback xmlns="urn:ietf:params:xml:ns:dmarc-2.0">
  <report_metadata><org_name>NS Provider</org_name><report_id>1</report_id>
    <date_range><begin>1</begin><end>2</end></date_range></report_metadata>
  <policy_published><domain>example.com</domain><p>reject</p></policy_published>
  <record><row><source_ip>192.0.2.1</source_ip><count>5</count>
    <policy_evaluated><disposition>none</disposition><dkim>pass</dkim><spf>fail</spf></policy_evaluated></row>
    <identifiers><header_from>example.com</header_from></identifiers>
    <auth_results><dkim><domain>example.com</domain><result>pass</result></dkim></auth_results></record>
</feedback>"""
    s = summarize_report(xml, "ns.xml")
    assert s["metadata"]["org_name"] == "NS Provider" and s["metadata"]["email"] is None
    assert s["policy"]["p"] == "reject" and s["policy"]["sp"] is None and s["policy"]["pct"] is None
    assert s["dmarc_pass"] == 5
    assert s["sources"][0]["auth_results"]["dkim"] == [{"domain": "example.com", "result": "pass", "selector": None}]


def test_refuses_entity_expansion_bomb():
    bomb = b"""<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;">]>
<feedback><report_metadata><org_name>&lol2;</org_name></report_metadata></feedback>"""
    with pytest.raises(ReportError):
        summarize_report(bomb, "bomb.xml")


def test_refuses_external_entity():
    xxe = b"""<?xml version="1.0"?><!DOCTYPE f [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
<feedback><report_metadata><org_name>&xxe;</org_name></report_metadata></feedback>"""
    with pytest.raises(ReportError):
        summarize_report(xxe, "xxe.xml")


def test_refuses_decompression_bomb():
    bomb = gzip.compress(b"<feedback>" + b" " * (MAX_XML_BYTES + 10))
    assert len(bomb) < 100_000
    with pytest.raises(ReportError, match="larger than"):
        summarize_report(bomb, "bomb.xml.gz")
    with pytest.raises(ReportError, match="larger than"):
        summarize_report(_zip({"r.xml": b" " * (MAX_XML_BYTES + 10)}), "bomb.zip")


def test_refuses_zip_with_two_members():
    with pytest.raises(ReportError, match="exactly one"):
        summarize_report(_zip({"a.xml": NOT_READY, "b.xml": NOT_READY}), "two.zip")


def test_refuses_non_dmarc_xml_and_garbage():
    with pytest.raises(ReportError, match="DMARC aggregate"):
        summarize_report(b"<rss><channel/></rss>", "feed.xml")
    with pytest.raises(ReportError):
        summarize_report(b"not xml at all", "x.xml")
    with pytest.raises(ReportError):
        summarize_report(b"\x1f\x8bbroken", "x.gz")


# ---- endpoint ----


@pytest.fixture
def client():
    app_module.app.config["TESTING"] = True
    return app_module.app.test_client()


def _post(client, data: bytes, name: str):
    return client.post("/api/dmarc-report", data={"file": (io.BytesIO(data), name)}, content_type="multipart/form-data")


def test_endpoint_happy_path(client):
    r = _post(client, gzip.compress(NOT_READY), "provider!example.com!1!2.xml.gz")
    assert r.status_code == 200
    body = r.get_json()
    assert body["readiness"]["ready"] is False and body["total_messages"] == 1627


def test_endpoint_rejects_bad_extension_and_missing_file(client):
    r = _post(client, NOT_READY, "report.pdf")
    assert r.status_code == 400 and ".xml" in r.get_json()["error"]
    r = client.post("/api/dmarc-report", data={}, content_type="multipart/form-data")
    assert r.status_code == 400


def test_endpoint_reports_bad_xml_as_400(client):
    r = _post(client, b"<rss/>", "report.xml")
    assert r.status_code == 400 and "DMARC aggregate" in r.get_json()["error"]


def test_endpoint_too_large(client):
    r = _post(client, b"x" * (1024 * 1024 + 1), "big.xml")
    assert r.status_code == 413 and "1 MB" in r.get_json()["error"]


def test_many_records_from_one_source_stay_fast():
    # De-duplicating identifiers and auth results must not be quadratic in the record count
    import gzip
    import time
    rec = (b"<record><row><source_ip>192.0.2.10</source_ip><count>1</count><policy_evaluated>"
           b"<disposition>none</disposition><dkim>pass</dkim><spf>pass</spf></policy_evaluated></row>"
           b"<identifiers><header_from>example.com</header_from></identifiers><auth_results>"
           b"<dkim><domain>d%d.example.com</domain><result>pass</result></dkim></auth_results></record>")
    body = b"".join(rec % i for i in range(20_000))
    xml = READY.replace(b"</feedback>", body + b"</feedback>")
    t = time.time()
    summarize_report(gzip.compress(xml), "r.xml.gz")
    assert time.time() - t < 5


def test_own_unauthenticated_server_blocks_readiness():
    """A source passing nothing whose confirmed reverse DNS is the domain's own is not counted as spoofing."""
    own = lambda ip, domain: ip == "203.0.113.66" and domain == "example.com"
    r = summarize_report(NOT_READY, "report.xml", is_own=own)
    assert _source(r, "203.0.113.66")["classification"] == "yours_unauthenticated"
    assert "203.0.113.66" in r["readiness"]["blocked"] and not r["readiness"]["spoofing_stopped"]
    ready = summarize_report(READY, "report.xml", is_own=lambda ip, domain: False)
    assert ready["readiness"]["ready"]


def test_own_host_requires_forward_confirmed_ptr(monkeypatch):
    from email_checker import dmarc_reports
    answers = {("66.113.0.203.in-addr.arpa", "PTR"): ["mail.example.com."], ("mail.example.com", "A"): ["203.0.113.66"],
               ("67.113.0.203.in-addr.arpa", "PTR"): ["mail.example.com."]}
    monkeypatch.setattr("email_checker.dns_collecter.safe_dns_query", lambda n, t, **k: answers.get((n, t), []))
    assert dmarc_reports.own_host("203.0.113.66", "example.com")
    assert not dmarc_reports.own_host("203.0.113.67", "example.com")  # PTR claims our name but the name doesn't point back
    assert not dmarc_reports.own_host("203.0.113.66", "other.org")
