import app as app_module
from email_checker import logos

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 100


def test_logo_route_serves_and_caches(monkeypatch):
    calls = []
    monkeypatch.setattr(logos, "find_logo", lambda d: calls.append(d) or ((PNG, "image/png") if d == "has.com" else None))
    app_module.logo_cache.clear()
    client = app_module.app.test_client()

    r = client.get("/api/logo/has.com")
    assert r.status_code == 200 and r.mimetype == "image/png" and r.data == PNG
    assert client.get("/api/logo/has.com").data == PNG
    assert client.get("/api/logo/none.com").status_code == 404
    assert client.get("/api/logo/none.com").status_code == 404
    assert calls == ["has.com", "none.com"]  # each site fetched once, misses included
    assert client.get("/api/logo/not a domain").status_code == 400


def test_icon_parsing_prefers_touch_icon_and_skips_svg():
    html = '<link rel="icon" href="/f.ico"><link rel="apple-touch-icon" sizes="180x180" href="/t.png"><link rel="icon" href="/x.svg">'
    assert logos.icon_candidates("https://a.com/p", html) == ["https://a.com/t.png", "https://a.com/f.ico"]
    assert logos.sniff(b"<svg xmlns=") is None
    assert logos._get_once("http://a.com/", 10) is None  # https only


def test_only_globally_routable_addresses_count_as_public():
    # audit L5: carrier-grade NAT and IPv4 hidden in IPv6 must not pass as public
    from email_checker.validators import is_public_ip

    assert is_public_ip("8.8.8.8") and is_public_ip("2606:4700:4700::1111")
    for ip in ("100.64.0.1", "10.0.0.1", "127.0.0.1", "169.254.1.1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "224.0.0.1", "::1", "nope"):
        assert not is_public_ip(ip), ip


def test_logo_fetch_refuses_other_ports():
    from email_checker import logos

    assert logos._get_once("https://example.com:8443/favicon.ico", 1000) is None
