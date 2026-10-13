"""
logos.py — A domain's own icon, fetched from its website, for the app's lists.

Fetched by our server, not a third-party favicon service, so the domains a
user scans are never sent anywhere else. Every hop (including redirects) is
SSRF-hardened like the MTA-STS fetch: resolved once, public IPs only, and
the connection pinned to that IP with TLS verifying the hostname. Only
https, capped sizes, and the image bytes must really be an image.
"""

import time
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

import certifi
import urllib3

from email_checker.mtasts_analyzer import read_capped, resolve_public_ip

TIMEOUT = 4.0
MAX_HTML = 256 * 1024  # icon links live in <head>; the rest of the page is cut off
MAX_IMAGE = 100 * 1024  # icons are usually under 20 KB; this bounds the cache's memory
MAX_HOPS = 3
UA = "Mozilla/5.0 (compatible; MailGuard-Logo/1.0)"

# Formats every app platform can draw (no SVG: React Native's Image can't)
MAGIC = [
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"GIF8", "image/gif"),
    (b"\x00\x00\x01\x00", "image/x-icon"),
]


def sniff(data: bytes):
    for magic, mime in MAGIC:
        if data.startswith(magic):
            return mime
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _get_once(url: str, limit: int, truncate: bool = False):
    """One pinned HTTPS GET. Returns (status, location, body) or None."""
    parts = urlsplit(url)
    # 443 only: icons never need another port, and this keeps the fetcher from probing services (audit L5)
    if parts.scheme != "https" or not parts.hostname or parts.port not in (None, 443):
        return None
    host = parts.hostname
    ip = resolve_public_ip(host)
    if ip is None:
        return None
    pool = urllib3.HTTPSConnectionPool(
        host=ip, port=parts.port or 443, server_hostname=host, assert_hostname=host,
        cert_reqs="CERT_REQUIRED", ca_certs=certifi.where(),
        timeout=urllib3.Timeout(connect=TIMEOUT, read=TIMEOUT), retries=False,
    )
    path = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
    try:
        resp = pool.urlopen("GET", path, headers={"Host": host, "User-Agent": UA, "Accept": "*/*"},
                            redirect=False, preload_content=False)
    except Exception:
        pool.close()
        return None
    try:
        if resp.status in (301, 302, 303, 307, 308):
            return resp.status, urljoin(url, resp.headers.get("Location", "")), b""
        body = read_capped(resp, limit, TIMEOUT * 2)
        if len(body) > limit and not truncate:
            return None
        return resp.status, None, body[:limit]
    except Exception:
        return None
    finally:
        resp.release_conn()
        pool.close()


def fetch(url: str, limit: int, truncate: bool = False):
    """GET following up to MAX_HOPS redirects, each hop vetted again. Returns (final_url, body) or None."""
    for _ in range(MAX_HOPS + 1):
        got = _get_once(url, limit, truncate)
        if got is None:
            return None
        status, location, body = got
        if location is None:
            return (url, body) if status == 200 else None
        url = location
    return None


class _IconLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.icons = []  # (score, href)

    def handle_starttag(self, tag, attrs):
        if tag != "link":
            return
        a = {k.lower(): (v or "") for k, v in attrs}
        rel, href = a.get("rel", "").lower().split(), a.get("href", "").strip()
        if not href or href.lower().endswith(".svg") or "svg" in a.get("type", ""):
            return
        size = max((int(s.split("x")[0]) for s in a.get("sizes", "").lower().split() if s.split("x")[0].isdigit()), default=0)
        if "apple-touch-icon" in rel or "apple-touch-icon-precomposed" in rel:
            score = 1000 + (size or 180)
        elif "icon" in rel:
            score = size or 32
        else:
            return
        # Past ~256px is just a bigger download for a 40pt tile
        self.icons.append((score if size <= 256 else 256, href))


def icon_candidates(page_url: str, html: str) -> list:
    parser = _IconLinks()
    try:
        parser.feed(html)
    except Exception:
        pass
    return [urljoin(page_url, href) for _, href in sorted(parser.icons, reverse=True)]


def find_logo(domain: str):
    """Return (bytes, mime) for the domain's best icon, or None."""
    deadline = time.monotonic() + 15  # whole lookup; it runs on a request thread
    tried = set()
    candidates = []
    page = fetch(f"https://{domain}/", MAX_HTML, truncate=True)
    if page:
        final, body = page
        candidates += icon_candidates(final, body.decode("utf-8", "replace"))
        root = f"{urlsplit(final).scheme}://{urlsplit(final).netloc}"
        candidates += [f"{root}/apple-touch-icon.png", f"{root}/favicon.ico"]
    candidates += [f"https://{domain}/apple-touch-icon.png", f"https://{domain}/favicon.ico"]
    for url in candidates[:6]:
        if time.monotonic() > deadline:
            break
        if url in tried:
            continue
        tried.add(url)
        got = fetch(url, MAX_IMAGE)
        if got and len(got[1]) >= 64 and (mime := sniff(got[1])):
            return got[1], mime
    return None


if __name__ == "__main__":
    # Offline self-check of the parsing; `python -m email_checker.logos github.com` also fetches one.
    import sys

    html = '<link rel="icon" href="/f.ico"><link rel="apple-touch-icon" sizes="180x180" href="/t.png"><link rel="icon" href="/x.svg">'
    assert icon_candidates("https://a.com/p", html) == ["https://a.com/t.png", "https://a.com/f.ico"]
    assert sniff(b"\x89PNG\r\n\x1a\n...") == "image/png" and sniff(b"<svg") is None
    assert _get_once("http://a.com/", 10) is None  # https only
    if len(sys.argv) > 1:
        r = find_logo(sys.argv[1])
        print(sys.argv[1], (len(r[0]), r[1]) if r else None)
    print("ok")
