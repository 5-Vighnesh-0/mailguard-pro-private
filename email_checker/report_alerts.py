"""
report_alerts.py — Keep a domain fixed: tell a report inbox's owner when something changes.

  * New failing sender, as soon as a report shows it: a source that looks like the owner's (a known
    provider, or misaligned) failing DMARC. Under enforcement its mail goes to spam or is rejected,
    so this is the email to get before customers notice. Each IP is announced once.
  * A weekly summary for every confirmed inbox that received reports that week.
Unknown servers failing everything (spoofing) never trigger an alert; they're what enforcement is
for, and they show in the weekly summary instead.
"""

import time

from email_checker import senders
from email_checker.db import connect
from email_checker.dmarc_reports import FIXES
from email_checker.mailer import send_mail
from email_checker.report_verdict import verdict

MIN_FAILING = 5  # messages; below this a failure is a one-off (a forward, a test) not a broken sender


def _noticed(conn, inbox_id: int, kind: str, key: str) -> bool:
    return conn.execute("SELECT 1 FROM inbox_notices WHERE inbox_id = ? AND kind = ? AND key = ?", (inbox_id, kind, key)).fetchone() is not None


def _note(conn, inbox_id: int, kind: str, key: str, now: int) -> None:
    conn.execute("INSERT INTO inbox_notices (inbox_id, kind, key, at) VALUES (?, ?, ?, ?)", (inbox_id, kind, key, now))


def after_report(inbox, summary: dict, name=senders.identify, now: int | None = None) -> list:
    """Call after a report is saved. Emails the owner about newly failing senders of theirs; returns them."""
    if not inbox["confirmed"]:
        return []  # nobody opened the emailed link yet: don't email an address that may not want it
    now = now or int(time.time())
    total = summary.get("total_messages") or 0
    fresh = []
    with connect() as conn:
        for s in summary.get("sources", []):
            failing = s["count"] - s["dmarc_pass"]
            if failing < max(MIN_FAILING, total * 0.01) or _noticed(conn, inbox["id"], "sender", s["source_ip"]):
                continue
            who = name(s["source_ip"], {"auth_results": s.get("auth_results")})
            if s["classification"] != "misaligned" and not who["name"]:
                continue  # an unknown server failing everything: spoofing, reported weekly instead
            _note(conn, inbox["id"], "sender", s["source_ip"], now)
            fresh.append({**s, "failing": failing, "sender": who})
    if fresh:
        lines = "\n".join(
            f"  - {f['sender']['name'] or f['sender']['host'] or 'An unnamed server'} ({f['source_ip']}): {f['failing']} of {f['count']} messages failed"
            for f in fresh
        )
        send_mail(
            inbox["email"],
            f"New sender failing DMARC for {inbox['domain']}",
            f"A DMARC report from {summary['metadata'].get('org_name') or 'a mail provider'} shows a sender that looks like yours failing DMARC for {inbox['domain']}:\n\n"
            f"{lines}\n\n"
            f"If you use this service, its mail is (or will be, once you enforce) sent to spam or rejected. {FIXES['misaligned'][1]}\n\n"
            "If you don't recognise it, it may be someone sending as you; nothing to change, enforcement stops it.\n\n"
            "Open your report inbox with the private link from your first MailGuard email to see every sender.\n",
            purpose="alert",
        )
    return fresh


def _week(now: int) -> str:
    return time.strftime("%G-W%V", time.gmtime(now))  # ISO week: one digest per inbox per week


def weekly_digests(now: int | None = None) -> list:
    """Email each confirmed inbox that received reports in the last 7 days, once per ISO week."""
    now = now or int(time.time())
    week = _week(now)
    sent = []
    with connect() as conn:
        inboxes = conn.execute(
            "SELECT DISTINCT i.* FROM report_inboxes i JOIN dmarc_reports r ON r.inbox_id = i.id "
            "WHERE i.confirmed = 1 AND r.received_at >= ?", (now - 7 * 86400,)
        ).fetchall()
    for inbox in inboxes:
        with connect() as conn:
            if _noticed(conn, inbox["id"], "digest", week):
                continue
            _note(conn, inbox["id"], "digest", week, now)  # claim first: two overlapping runs send once
        v = verdict(inbox["id"], now=now, days=7)
        spoof = sum(t["fail"] for t in v["spoofing"])
        send_mail(
            inbox["email"],
            f"DMARC this week for {inbox['domain']}: {v['pass_rate'] if v['pass_rate'] is not None else 0}% passing",
            f"Your week of DMARC reports for {inbox['domain']} ({v['reports']} report{'s' if v['reports'] != 1 else ''} from {', '.join(v['receivers']) or 'no receivers'}):\n\n"
            f"  Messages:          {v['total']}\n"
            f"  Passing DMARC:     {v['passed']} ({v['pass_rate'] if v['pass_rate'] is not None else 0}%)\n"
            f"  Your senders failing: {len(v['yours_failing'])}\n"
            f"  Spoofed messages:  {spoof} from {len(v['spoofing'])} unknown server{'s' if len(v['spoofing']) != 1 else ''}\n"
            f"  Policy:            p={v['policy'] or 'none'}\n\n"
            f"Next step: {v['message']}\n\n"
            "Open your report inbox with the private link from your first MailGuard email for the details.\n",
            purpose="alert",
        )
        sent.append(inbox["domain"])
    return sent
