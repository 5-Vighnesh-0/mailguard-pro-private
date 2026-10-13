"""
test_monitor.py — Watch lifecycle, change detection and alert emails (offline).
"""

import re

import pytest
from email_checker import mailer, monitor


def report(score=80, grade="B", policy="quarantine", spf="v=spf1 -all", listed=None):
    def res(exists=True, raw="", analysis=None):
        return {"exists": exists, "raw_record": raw, "analysis": analysis or {}}

    return {
        "overall": {"overall_score": score, "grade": grade},
        "results": {
            "spf": res(raw=spf, analysis={"lookup_count": 3}),
            "dmarc": res(raw=f"v=DMARC1; p={policy}", analysis={"policy": policy}),
            "dkim": res(analysis={"selectors_found": ["s1"], "best_key_length": 2048}),
            "mx": res(analysis={"mx_servers": [{"server": "mx1.example.com"}]}),
            **({} if listed is None else {"blacklist": res(analysis={"blacklisted": [{"ip": ip, "blacklist": "zen.spamhaus.org"} for ip in listed]})}),
        },
    }


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("MONITOR_DB", str(tmp_path / "monitor.db"))
    monkeypatch.setenv("MAIL_BACKEND", "console")
    monkeypatch.setenv("MONITOR_INTERVAL_HOURS", "24")
    mailer.outbox.clear()


def token_from_last_mail():
    body = mailer.outbox[-1].get_content()
    return re.search(r"/monitor/([\w-]+)\?confirm=1", body).group(1)


class TestSubscription:
    def test_confirmation_mail_and_hashed_token(self):
        monitor.subscribe("example.com", "Owner@Example.com")
        token = token_from_last_mail()
        assert mailer.outbox[-1]["To"] == "owner@example.com"
        with monitor.connect() as conn:
            stored = conn.execute("SELECT token_hash FROM watches").fetchone()[0]
        assert stored != token and len(stored) == 64  # only the SHA-256 is kept

    def test_unconfirmed_watch_is_never_checked(self):
        monitor.subscribe("example.com", "a@example.org")
        assert monitor.run_due(lambda d: pytest.fail("must not scan unconfirmed")) == []

    def test_invalid_email_rejected(self):
        for bad in ["nope", "a@b", "x@example.com\r\nBcc: victim@example.com", "a" * 300 + "@example.com"]:
            with pytest.raises(monitor.MonitorError):
                monitor.subscribe("example.com", bad)

    def test_per_email_cap(self):
        for i in range(monitor.MAX_WATCHES_PER_EMAIL):
            monitor.subscribe(f"d{i}.example.com", "a@example.org")
        with pytest.raises(monitor.MonitorError):
            monitor.subscribe("one-more.example.com", "a@example.org")

    def test_status_masks_email_and_unsubscribe(self):
        monitor.subscribe("example.com", "owner@example.org")
        token = token_from_last_mail()
        assert monitor.status(token)["email"] == "o***@example.org"
        monitor.unsubscribe(token)
        with pytest.raises(monitor.MonitorError):
            monitor.status(token)


    def test_resubscribing_adds_a_link_instead_of_breaking_the_owners(self):
        # audit L2: a stranger re-subscribing a confirmed watch must not invalidate the owner's link
        monitor.subscribe("example.com", "owner@example.org")
        owner = token_from_last_mail()
        monitor.confirm(owner)
        monitor.subscribe("example.com", "owner@example.org")
        extra = token_from_last_mail()
        assert monitor.status(owner)["domain"] == monitor.status(extra)["domain"] == "example.com"
        for _ in range(monitor.EXTRA_TOKENS):
            monitor.subscribe("example.com", "owner@example.org")
        with pytest.raises(monitor.MonitorError):
            monitor.status(extra)  # only the newest extra links are kept
        assert monitor.status(owner)["domain"] == "example.com"  # the original never expires this way
        monitor.unsubscribe(owner)
        with monitor.connect() as conn:
            assert conn.execute("SELECT COUNT(*) FROM watch_tokens").fetchone()[0] == 0


class TestChecks:
    def _confirmed(self):
        monitor.subscribe("example.com", "owner@example.org")
        token = token_from_last_mail()
        monitor.confirm(token)
        return token

    def test_baseline_then_no_change_is_silent(self):
        token = self._confirmed()
        assert monitor.run_due(lambda d: report(), now=10**9)[0]["status"] == "baseline"
        sent = len(mailer.outbox)
        assert monitor.run_due(lambda d: report(), now=10**9 + 25 * 3600)[0]["status"] == "unchanged"
        assert len(mailer.outbox) == sent
        assert monitor.status(token)["last_grade"] == "B"

    def test_weakened_dmarc_alerts_high(self):
        self._confirmed()
        monitor.run_due(lambda d: report(), now=10**9)
        out = monitor.run_due(lambda d: report(score=70, grade="C", policy="none"), now=10**9 + 25 * 3600)
        assert out[0]["status"] == "changed"
        mail = mailer.outbox[-1]
        assert "DMARC policy" in mail["Subject"] and "(high)" in mail["Subject"]
        assert "quarantine -> none" in mail.get_content()

    def test_removed_spf_is_high(self):
        changes = monitor.diff(monitor.snapshot(report()), monitor.snapshot(report(spf="")))
        assert next(c for c in changes if c["field"] == "spf")["severity"] == "high"

    def test_new_blocklisting_is_critical(self):
        changes = monitor.diff(monitor.snapshot(report(listed=[])), monitor.snapshot(report(listed=["192.0.2.1"])))
        assert next(c for c in changes if c["field"] == "blacklisted")["severity"] == "critical"

    def test_snapshot_without_blocklists_is_not_a_change(self):
        # Snapshots saved while blocklists were switched off have no key
        assert monitor.diff(monitor.snapshot(report()), monitor.snapshot(report(listed=[]))) == []

    def test_not_due_yet_is_skipped(self):
        self._confirmed()
        monitor.run_due(lambda d: report(), now=10**9)
        assert monitor.run_due(lambda d: report(), now=10**9 + 3600) == []

    def test_claim_prevents_double_check(self):
        self._confirmed()
        with monitor.connect() as conn:
            row = conn.execute("SELECT * FROM watches").fetchone()
            assert monitor._claim(conn, row, 123) is True
            assert monitor._claim(conn, row, 456) is False  # stale row: another worker already claimed it

    def test_scan_failure_is_recorded_not_raised(self):
        token = self._confirmed()

        def boom(domain):
            raise TimeoutError("dns")

        assert monitor.run_due(boom, now=10**9)[0]["status"] == "error"
        assert monitor.status(token)["events"][0]["kind"] == "error"


def test_partial_scan_does_not_alert():
    monitor.subscribe("example.com", "owner@example.org")
    monitor.confirm(token_from_last_mail())
    monitor.run_due(lambda d: report(), now=10**9)
    sent = len(mailer.outbox)
    partial = report()
    partial["results"]["dmarc"] = {"exists": False, "raw_record": "", "analysis": {"error": "Timed out"}}
    assert monitor.run_due(lambda d: partial, now=10**9 + 25 * 3600)[0]["status"] == "incomplete"
    assert len(mailer.outbox) == sent  # no false "DMARC removed" email
