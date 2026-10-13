"""
test_mail_budget.py — Outbound email budgets (audit M2): per recipient and per day.
"""

import pytest
from email_checker import mailer


@pytest.fixture(autouse=True)
def console(monkeypatch):
    monkeypatch.setenv("MAIL_BACKEND", "console")
    mailer.outbox.clear()


def test_per_recipient_hourly_cap_ignores_case():
    sent = [mailer.send_mail("Victim@Example.com" if i % 2 else "victim@example.com", "s", "b", purpose="verify") for i in range(5)]
    assert sent == [True, True, True, False, False]
    assert mailer.send_mail("other@example.com", "s", "b", purpose="verify")


def test_alerts_to_confirmed_watchers_skip_the_recipient_cap():
    for _ in range(3):
        mailer.send_mail("watcher@example.com", "s", "b", purpose="confirm")
    assert mailer.send_mail("watcher@example.com", "s", "b", purpose="alert")


def test_daily_budget_keeps_a_reserve_for_password_resets(monkeypatch):
    monkeypatch.setenv("MAIL_DAILY_BUDGET", "6")
    monkeypatch.setenv("MAIL_RESET_RESERVE", "2")
    assert all(mailer.send_mail(f"u{i}@example.com", "s", "b", purpose="verify") for i in range(4))
    assert not mailer.send_mail("u9@example.com", "s", "b", purpose="verify")  # only resets may use the last 2
    assert mailer.send_mail("u9@example.com", "s", "b", purpose="reset")
    assert mailer.send_mail("u10@example.com", "s", "b", purpose="reset")
    assert not mailer.send_mail("u11@example.com", "s", "b", purpose="reset")


def test_entries_older_than_a_day_stop_counting(monkeypatch):
    monkeypatch.setenv("MAIL_DAILY_BUDGET", "3")
    monkeypatch.setenv("MAIL_RESET_RESERVE", "0")
    t = [1_000_000]
    monkeypatch.setattr(mailer.time, "time", lambda: t[0])
    assert all(mailer.send_mail(f"d{i}@example.com", "s", "b") for i in range(3))
    assert not mailer.send_mail("d3@example.com", "s", "b")
    t[0] += 86401
    assert mailer.send_mail("d3@example.com", "s", "b")


def test_resend_backend_posts_to_resend(monkeypatch):
    calls = []

    class R:
        status, data = 200, b"{}"

    monkeypatch.setenv("MAIL_BACKEND", "resend")
    monkeypatch.setenv("RESEND_API_KEY", "re_test")
    monkeypatch.setenv("SMTP_FROM", "MailGuard <no-reply@example.com>")
    monkeypatch.setattr(mailer._http, "request", lambda method, url, body, headers: calls.append((url, headers, body)) or R())
    assert mailer.send_mail("to@example.com", "Hi", "Body", purpose="verify")
    url, headers, body = calls[0]
    assert url == "https://api.resend.com/emails" and headers["Authorization"] == "Bearer re_test"
    assert b'"to": ["to@example.com"]' in body and b"MailGuard <no-reply@example.com>" in body
