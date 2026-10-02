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
