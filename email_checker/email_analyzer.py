"""
email_analyzer.py — Email content and header analysis.

Analyzes:
1. Authentication results (SPF/DKIM/DMARC), trusting only headers added by
   the receiving server (RFC 8601 §5); sender-inserted ones are flagged
2. Heuristic indicators: keywords, disguised / shortened / raw-IP links,
   lookalike and punycode domains, display-name spoofing, credential forms,
   risky attachments
3. Sender reputation, which is only granted to authenticated senders

Uses email.parser.BytesParser with the compat32 policy (no email.policy
import) and html.parser for HTML parts. Rule-based, no ML model.
"""

import ipaddress
import logging
import re
import unicodedata
from email.parser import BytesParser
from email.utils import parseaddr
from html.parser import HTMLParser
from typing import List
from urllib.parse import urlparse

from email_checker.domains import registrable_domain

logger = logging.getLogger(__name__)


# ============================================
# INDICATOR LISTS
# ============================================

SPAM_KEYWORDS = [
    "urgent",
    "act now",
    "limited time",
    "click here",
    "winner",
    "prize",
    "free money",
    "inheritance",
    "wire transfer",
    "account suspended",
    "verify your account",
    "unusual activity",
    "password expired",
    "congratulations",
    "you have been selected",
    "100% free",
    "guaranteed",
    "no risk",
    "special offer",
    "cash prize",
    "lottery",
    "million dollars",
    "bitcoin payment",
]

SUSPICIOUS_TLDS = [
    ".tk",
    ".ml",
    ".ga",
    ".cf",
    ".gq",
    ".xyz",
    ".top",
    ".loan",
    ".work",
    ".click",
    ".link",
    ".download",
]

SHORTENERS = {
    "bit.ly",
    "tinyurl.com",
    "goo.gl",
    "t.co",
    "ow.ly",
    "is.gd",
    "buff.ly",
    "rebrand.ly",
    "cutt.ly",
    "shorturl.at",
    "rb.gy",
    "t.ly",
}

# Brands commonly impersonated, mapped to the domains they really send from
BRANDS = {
    "paypal": {"paypal.com"},
    "microsoft": {"microsoft.com", "outlook.com", "office.com", "live.com", "microsoftonline.com"},
    "office365": {"microsoft.com", "office.com"},
    "apple": {"apple.com", "icloud.com"},
    "google": {"google.com", "gmail.com", "youtube.com"},
    "amazon": {"amazon.com", "amazon.co.uk", "amazon.de", "amazonses.com"},
    "netflix": {"netflix.com"},
    "facebook": {"facebook.com", "facebookmail.com", "meta.com"},
    "instagram": {"instagram.com", "facebookmail.com"},
    "linkedin": {"linkedin.com"},
    "dropbox": {"dropbox.com"},
    "docusign": {"docusign.com", "docusign.net"},
    "dhl": {"dhl.com"},
    "fedex": {"fedex.com"},
    "wellsfargo": {"wellsfargo.com"},
    "chase": {"chase.com", "jpmorgan.com"},
    "github": {"github.com", "github.io", "githubusercontent.com"},
    "coinbase": {"coinbase.com"},
}

# Free mailbox providers: anyone can register an address here
FREEMAIL = {
    "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com",
    "aol.com", "icloud.com", "proton.me", "protonmail.com", "gmx.com", "mail.com", "yandex.com",
}

# Well-known organisations that enforce DMARC; trusted only once authenticated
TRUSTED_DOMAINS = {
    "google.com",
    "microsoft.com",
    "apple.com",
    "amazon.com",
    "paypal.com",
    "linkedin.com",
    "github.com",
    "facebookmail.com",
    "twitter.com",
}

RISKY_EXTENSIONS = {
    "exe", "scr", "com", "pif", "bat", "cmd", "js", "jse", "vbs", "vbe", "wsf", "ps1", "jar", "msi",
    "lnk", "hta", "iso", "img", "vhd", "html", "htm", "shtml", "svg", "one",
    "docm", "xlsm", "pptm", "dotm", "xlam",
}
DOCUMENT_EXTENSIONS = {"pdf", "doc", "docx", "xls", "xlsx", "txt", "jpg", "png", "zip"}

# ASCII look-alikes used in typosquats
CONFUSABLES = [("rn", "m"), ("vv", "w"), ("0", "o"), ("1", "l"), ("3", "e"), ("5", "s"), ("@", "a")]

MAX_BODY = 3000
MAX_HTML = 200_000


# ============================================
# PARSING
# ============================================


class _HtmlExtractor(HTMLParser):
    """Collects visible text, <a href> links (with their text) and form fields."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.text: list = []
        self.links: list = []
        self.password_fields = 0
        self.forms = 0
        self._href = None
        self._anchor_text: list = []
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in ("script", "style"):
            self._skip += 1
        elif tag == "a" and attrs.get("href"):
            self._href = attrs["href"].strip()
            self._anchor_text = []
        elif tag == "form":
            self.forms += 1
        elif tag == "input" and (attrs.get("type") or "").lower() == "password":
            self.password_fields += 1

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self._skip:
            self._skip -= 1
        elif tag == "a" and self._href is not None:
            self.links.append({"href": self._href, "text": " ".join("".join(self._anchor_text).split())})
            self._href = None

    def handle_data(self, data):
        if self._skip:
            return
        self.text.append(data)
        if self._href is not None:
            self._anchor_text.append(data)


def _header(msg, name: str) -> str:
    """Return a header as a plain string.

    compat32 returns a Header object when a header holds undecodable bytes,
    so coerce every value to str before callers do string operations on it.
    """
    value = msg.get(name, "")
    return value if isinstance(value, str) else str(value)


def _payload_text(part) -> str:
    """Decode one part's payload to text, tolerating bad charsets."""
    try:
        payload = part.get_payload(decode=True)
    except Exception:
        return ""
    if payload is None:
        return ""
    charset = part.get_content_charset() or "utf-8"
    try:
        return payload.decode(charset, errors="replace")
    except (LookupError, UnicodeDecodeError):
        return payload.decode("utf-8", errors="replace")


def _get_body(msg) -> str:
    """Extract email body text (plain text only, max 3000 chars)."""
    body = ""
    if msg.is_multipart():
        for part in msg.walk():
            if part.get_content_type() == "text/plain" and not part.get_filename():
                body += _payload_text(part)
                if len(body) >= MAX_BODY:
                    break
    elif msg.get_content_type() != "text/html":
        body = _payload_text(msg)
    return body[:MAX_BODY]


def _get_html(msg) -> str:
    html = ""
    for part in msg.walk() if msg.is_multipart() else [msg]:
        if part.get_content_type() == "text/html" and not part.get_filename():
            html += _payload_text(part)
            if len(html) >= MAX_HTML:
                break
    return html[:MAX_HTML]


def _attachments(msg) -> list:
    out = []
    if not msg.is_multipart():
        return out
    for part in msg.walk():
        filename = part.get_filename()
        if filename or (part.get_content_disposition() == "attachment"):
            try:
                size = len(part.get_payload(decode=True) or b"")
            except Exception:
                size = 0
            out.append({"filename": str(filename or "unnamed"), "content_type": part.get_content_type(), "size": size})
    return out[:20]


def _ordered_headers(msg) -> list:
    """(name, value) in message order, top first."""
    return [(k.lower(), v if isinstance(v, str) else str(v)) for k, v in msg.items()]


def parse_email(raw_email: str) -> dict:
    """
    Parse raw email into components using BytesParser (compat32 policy).
    """
    try:
        msg = BytesParser().parsebytes(raw_email.encode(errors="replace"))
        html = _get_html(msg)
        extractor = _HtmlExtractor()
        if html:
            try:
                extractor.feed(html)
                extractor.close()
            except Exception:
                pass
        html_text = " ".join(" ".join(extractor.text).split())[:MAX_BODY]
        body = _get_body(msg)
        headers = _ordered_headers(msg)
        return {
            "from": _header(msg, "From"),
            "to": _header(msg, "To"),
            "subject": _header(msg, "Subject"),
            "date": _header(msg, "Date"),
            "auth_results": _header(msg, "Authentication-Results"),
            "spf_results": _header(msg, "Received-SPF"),
            "return_path": _header(msg, "Return-Path"),
            "reply_to": _header(msg, "Reply-To"),
            "message_id": _header(msg, "Message-ID"),
            "received": [" ".join(str(v).split()) for v in msg.get_all("Received", [])],
            # Plain text, or the HTML's visible text for HTML-only messages
            "body": body or html_text,
            # HTML with no plain-text alternative, and old-style styled bulk HTML
            "html_only": bool(html) and not body,
            "html_styled": bool(re.search(r"<font\b|bgcolor\s*=", html, re.I)),
            "html_links": extractor.links[:200],
            "html_forms": extractor.forms,
            "html_password_fields": extractor.password_fields,
            "attachments": _attachments(msg),
            "_headers": headers,
        }
    except Exception as e:
        logger.error(f"Error parsing email: {e}")
        return {"error": str(e)}


def extract_urls(text: str) -> List[str]:
    """Extract URLs from text."""
    return re.findall(r'https?://[^\s<>"\'\)\]]+', text)


def extract_domain(email_addr: str) -> str:
    """Extract domain from email address."""
    _, addr = parseaddr(email_addr)
    addr = addr or email_addr
    if "@" in addr:
        return addr.rsplit("@", 1)[1].strip("<> ").lower().rstrip(".")
    return addr.lower()


def _host(url: str) -> str:
    try:
        return (urlparse(url).hostname or "").lower().rstrip(".")
    except ValueError:
        return ""


# ============================================
# AUTHENTICATION (RFC 8601)
# ============================================

_METHOD_RE = re.compile(r"\b(spf|dkim|dmarc|arc)\s*=\s*([a-z]+)", re.I)


def parse_auth_results(value: str) -> dict:
    """'mx.example.net; spf=pass ...; dkim=fail ...' → authserv-id and results."""
    value = " ".join(value.split())
    authserv = value.split(";", 1)[0].strip().split()[0].lower() if value else ""
    results = {"spf": None, "dkim": [], "dmarc": None, "arc": None}
    for method, result in _METHOD_RE.findall(value):
        method, result = method.lower(), result.lower()
        if method == "dkim":
            results["dkim"].append(result)
        elif results[method] is None:
            results[method] = result
    return {"authserv_id": authserv, **results}


def _received_by(value: str) -> str:
    m = re.search(r"\bby\s+([A-Za-z0-9.\-]+)", value)
    return m.group(1).lower().rstrip(".") if m else ""


def evaluate_authentication(parsed: dict) -> dict:
    """
    Decide which Authentication-Results header to believe.

    Anyone can write "Authentication-Results: spf=pass dkim=pass dmarc=pass"
    into a message before sending it. RFC 8601 §5 says consumers must only
    trust headers from their own receiving server. For a pasted message we
    approximate that:
      * a header placed *below every Received hop* existed before the first
        relay touched the message, so the sender wrote it: forged;
      * otherwise the topmost header is the receiver's; it is "trusted" when
        its authserv-id belongs to the same organisation as the topmost
        Received "by" host, else "unverified" (used, but reported as such).
    """
    headers = parsed.get("_headers") or []
    received_idx = [i for i, (k, _) in enumerate(headers) if k == "received"]
    last_received = max(received_idx) if received_idx else -1
    ar = [(i, v) for i, (k, v) in enumerate(headers) if k == "authentication-results"]

    forged = [v for i, v in ar if received_idx and i > last_received]
    candidates = [(i, v) for i, v in ar if not (received_idx and i > last_received)]

    out = {"trust": "none", "authserv_id": None, "spf": None, "dkim": None, "dmarc": None, "arc": None, "forged_headers": len(forged)}
    if candidates:
        top = parse_auth_results(candidates[0][1])
        receiver = _received_by(headers[received_idx[0]][1]) if received_idx else ""
        same_org = bool(receiver and top["authserv_id"]) and registrable_domain(receiver) == registrable_domain(top["authserv_id"])
        out.update(
            trust="trusted" if same_org else "unverified",
            authserv_id=top["authserv_id"],
            spf=top["spf"],
            dkim="pass" if "pass" in top["dkim"] else (top["dkim"][0] if top["dkim"] else None),
            dmarc=top["dmarc"],
            arc=top["arc"],
        )
    spf_hdr = (parsed.get("spf_results") or "").strip().lower()
    if out["spf"] is None and spf_hdr:
        out["spf"] = spf_hdr.split()[0]
    return out


def check_authentication(parsed: dict) -> dict:
    """SPF/DKIM/DMARC pass flags from the trusted (non-forged) results."""
    a = parsed.get("_auth") or evaluate_authentication(parsed)
    return {
        "spf_pass": a["spf"] == "pass",
        "dkim_pass": a["dkim"] == "pass",
        "dmarc_pass": a["dmarc"] == "pass",
    }


# ============================================
# DOMAIN CHECKS
# ============================================


# Non-Latin letters that render like Latin ones (IDN homograph attacks)
HOMOGLYPHS = str.maketrans({
    "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "і": "i", "ј": "j",
    "ԁ": "d", "ɡ": "g", "ո": "n", "ս": "u", "ο": "o", "ν": "v", "α": "a", "ρ": "p", "κ": "k",
})

PHISH_AFFIXES = {"secure", "security", "login", "signin", "verify", "verification", "account", "accounts",
                 "support", "help", "service", "services", "billing", "update", "alert", "team", "id", "online"}


def _unicode_label(label: str) -> str:
    if label.startswith("xn--"):
        try:
            return label.encode("ascii").decode("idna")
        except (UnicodeError, ValueError):
            return label
    return label


def _skeleton(label: str) -> str:
    """Collapse look-alike tricks so 'paypa1', 'rnicrosoft' and Cyrillic 'pаypal' match brands."""
    s = _unicode_label(label.lower()).translate(HOMOGLYPHS)
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    for fake, real in CONFUSABLES:
        s = s.replace(fake, real)
    return s


def _edit_distance(a: str, b: str) -> int:
    if abs(len(a) - len(b)) > 2:
        return 3
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def lookalike_brand(domain: str):
    """Brand a domain imitates without belonging to it, else None."""
    if not domain:
        return None
    org = registrable_domain(domain)
    if any(org in real for real in BRANDS.values()):
        return None
    label = org.split(".")[0]
    skel = _skeleton(label).replace("-", "")
    words = [_skeleton(w) for w in label.split("-") if w]
    for brand in BRANDS:
        if skel == brand or (len(brand) >= 5 and _edit_distance(skel, brand) == 1):
            return brand
        # brand as a whole word: paypal-secure-login.com, apple-id.com
        if len(words) > 1 and any(w == brand or (len(brand) >= 5 and _edit_distance(w, brand) == 1) for w in words):
            return brand
        # brand glued to a phishing word: appleidverify.com, paypalsupport.com
        if skel.startswith(brand) and len(brand) >= 5:
            rest = skel[len(brand):]
            if rest in PHISH_AFFIXES or any(rest.startswith(a) and rest[len(a):] in PHISH_AFFIXES | {""} for a in PHISH_AFFIXES):
                return brand
    return None


def is_ip_host(host: str) -> bool:
    try:
        ipaddress.ip_address(host.strip("[]"))
        return True
    except ValueError:
        return False


# ============================================
# HEURISTICS
# ============================================


def _signal(signals: list, id_: str, title: str, severity: str, points: float, detail: str = "", evidence: str = ""):
    signals.append({"id": id_, "title": title, "severity": severity, "points": points, "detail": detail, "evidence": evidence[:300]})


def check_heuristics(parsed: dict) -> dict:
    """Content and structure indicators. Returns spam_score, indicators and scored signals."""
    spam_score = 0
    indicators = []
    signals: list = []

    subject = parsed.get("subject", "").lower()
    body = parsed.get("body", "").lower()

    # Keywords in subject
    for kw in SPAM_KEYWORDS:
        if kw in subject:
            spam_score += 10
            indicators.append({"type": "spam_keyword_subject", "keyword": kw, "severity": "high"})
            _signal(signals, "subject_keyword", f'Pressure keyword in subject: "{kw}"', "high", 10,
                    "Urgency and account-threat wording in the subject is common in credential phishing.", parsed.get("subject", ""))

    # Keywords in body
    body_hits = [kw for kw in SPAM_KEYWORDS if kw in body]
    if len(body_hits) >= 5:
        spam_score += 20
        indicators.append({"type": "many_spam_keywords", "count": len(body_hits), "severity": "high"})
        _signal(signals, "body_keywords", f"{len(body_hits)} spam phrases in the body", "high", 20, "Repeated prize, threat and act-now phrases.", ", ".join(body_hits))
    elif len(body_hits) >= 2:
        spam_score += 10
        indicators.append({"type": "some_spam_keywords", "count": len(body_hits), "severity": "medium"})
        _signal(signals, "body_keywords", f"{len(body_hits)} spam phrases in the body", "medium", 10, "Phrases typical of spam and phishing.", ", ".join(body_hits))
    elif body_hits:
        spam_score += 5
        indicators.append({"type": "some_spam_keywords", "count": 1, "severity": "low"})
        _signal(signals, "body_keywords", f'Spam phrase in the body: "{body_hits[0]}"', "low", 5, "A phrase typical of spam and phishing.", body_hits[0])

    # Replies in an existing thread and mailing-list traffic: stylistic rules
    # (shouting, !!!, a list's Reply-To) are conversation noise, not spam traits
    headers = parsed.get("_headers", [])
    in_thread = any(k in ("in-reply-to", "references") for k, _ in headers)
    list_headers = any(k in ("list-id", "list-unsubscribe") for k, _ in headers)

    # Classic bulk-spam patterns (generic, SpamAssassin-style rules)
    raw_subject = parsed.get("subject", "")
    letters = [c for c in raw_subject if c.isalpha()]
    if not in_thread and len(letters) >= 10 and sum(c.isupper() for c in letters) / len(letters) >= 0.7:
        spam_score += 10
        indicators.append({"type": "subject_all_caps", "severity": "medium"})
        _signal(signals, "subject_all_caps", "Subject is shouted in capitals", "medium", 10, "Mostly-uppercase subjects are a classic bulk-mail trait.", raw_subject)
    if not in_thread and re.search(r"(!{3,}|\${3,}|\?{3,})", raw_subject + " " + body[:1000]):
        spam_score += 5
        indicators.append({"type": "excessive_punctuation", "severity": "low"})
        _signal(signals, "excessive_punctuation", "Runs of !!! or $$$", "low", 5, "Excessive punctuation is typical of bulk promotions.")
    bulk_phrases = [p for p in ("this is not spam", "not unsolicited", "to be removed from", "remove you from our",
                                "dear friend", "dear sir/madam", "no obligation", "risk free", "order now",
                                "earn extra", "work from home", "increase your", "lowest price", "credit card",
                                # Classic unsolicited-commercial wording (SpamAssassin-style phrase rules)
                                "money back", "as seen on", "business proposal", "lowest rate", "interest rate",
                                "home loan", "mortgage", "prescription", "lose weight", "weight loss", "pharmacy",
                                "financial freedom", "be your own boss", "satisfaction guaranteed", "order today",
                                "call now", "toll free", "no cost", "investment opportunity", "extra income",
                                "receiving this email", "removed from our", "removed from this", "opt-out", "esteemed",
                                "one time mailing", "one-time mailing", "saw your email",
                                "business opportunit", "monthly check", "click this link")
                    if p in body or p in subject]
    if re.match(r"\s*adv\b", subject):
        bulk_phrases.append("ADV: subject label")
    if re.search(r"\bdear (sirs?|madam|candidate|fellow|valued|member|customer)\b", body[:300]):
        bulk_phrases.append("generic greeting")

    # Bulk mailers tag subjects with per-recipient codes ("Offer 6537DW-6") or pad them with spaces
    # Only the tail is searched and the token bounded, so a huge subject can't cause backtracking (ReDoS)
    tag = re.search(r"(?<![a-z\d-])[a-z\d-]{6,40}\s*$", subject[-80:])
    tag = tag and sum(ch.isdigit() for ch in tag.group()) >= 3 and re.search(r"[a-z]", tag.group())
    if tag or re.search(r"\S {8,}\S", raw_subject[:998]):
        spam_score += 10
        indicators.append({"type": "subject_tracking_code", "severity": "medium"})
        _signal(signals, "subject_tracking_code", "Random tracking code in the subject", "medium", 10,
                "Bulk mailers append per-recipient codes or padding so filters can't match identical subjects.", raw_subject)
    if bulk_phrases:
        pts = min(10 * len(bulk_phrases), 30)
        spam_score += pts
        indicators.append({"type": "bulk_phrases", "count": len(bulk_phrases), "severity": "medium" if pts < 20 else "high"})
        _signal(signals, "bulk_phrases", f"{len(bulk_phrases)} bulk-mail phrase(s)", "medium" if pts < 20 else "high", pts,
                "Wording typical of unsolicited bulk mail.", ", ".join(bulk_phrases))

    # HTML-only mail (no plain-text part) and old-style styled HTML are bulk-mailer traits
    if parsed.get("html_only"):
        spam_score += 10
        indicators.append({"type": "html_only", "severity": "medium"})
        _signal(signals, "html_only", "HTML-only message", "medium", 10, "No plain-text version: typical of bulk mailers, unusual for person-to-person mail.")
    if parsed.get("html_styled"):
        spam_score += 5
        indicators.append({"type": "styled_html", "severity": "low"})
        _signal(signals, "styled_html", "Font/colour-styled HTML", "low", 5, "Inline <font> and bgcolor styling is a hallmark of bulk promotional mail.")
    if re.search(r"(?<![\w.])(?:us)?\$\s?\d[\d,]*", body + " " + subject):
        spam_score += 5
        indicators.append({"type": "money_amount", "severity": "low"})
        _signal(signals, "money_amount", "Dollar amounts in the message", "low", 5, "Prices and sums of money are common in offers and advance-fee scams.")
    if re.search(r"\b(unsubscribe|opt[- ]?out|to be removed|remove me)\b", body) and not list_headers:
        spam_score += 5
        indicators.append({"type": "unsubscribe_without_list", "severity": "low"})
        _signal(signals, "unsubscribe_without_list", "Unsubscribe wording without a List-Unsubscribe header", "low", 5,
                "Real mailing lists add RFC 2369 List-* headers; bulk senders often just write 'reply to remove'.")

    # Links from plain text and HTML hrefs
    urls = extract_urls(parsed.get("body", ""))
    urls += [l["href"] for l in parsed.get("html_links", []) if l["href"].lower().startswith(("http://", "https://"))]
    seen_hosts = set()
    for url in dict.fromkeys(urls):
        host = _host(url)
        if not host or host in seen_hosts:
            continue
        seen_hosts.add(host)
        org = registrable_domain(host) if not is_ip_host(host) else host

        if host in SHORTENERS or org in SHORTENERS:
            spam_score += 15
            indicators.append({"type": "url_shortener", "url": url, "severity": "high"})
            _signal(signals, "url_shortener", "Link hidden behind a URL shortener", "high", 15, "Shortened links hide the real destination from you and from link scanners.", url)
        if any(host.endswith(t) for t in SUSPICIOUS_TLDS):
            spam_score += 10
            indicators.append({"type": "suspicious_tld", "domain": host, "severity": "medium"})
            _signal(signals, "suspicious_tld", f"Link to a high-abuse domain: {host}", "medium", 10, "This top-level domain is heavily used for throwaway phishing sites.", host)
        if is_ip_host(host):
            spam_score += 15
            indicators.append({"type": "ip_url", "url": url, "severity": "high"})
            _signal(signals, "ip_url", "Link points to a raw IP address", "high", 15, "Legitimate senders link to named domains, not bare IP addresses.", url)
        if "xn--" in host:
            spam_score += 15
            indicators.append({"type": "punycode_url", "domain": host, "severity": "high"})
            _signal(signals, "punycode_url", f"Internationalized (punycode) link domain: {host}", "high", 15, "IDN domains can render as look-alikes of real brands (homograph attack).", host)
        brand = lookalike_brand(host) if not is_ip_host(host) else None
        if brand:
            spam_score += 20
            indicators.append({"type": "lookalike_url", "domain": host, "brand": brand, "severity": "high"})
            _signal(signals, "lookalike_url", f"Link domain imitates {brand}: {host}", "high", 20, f"{org} is not a domain {brand} uses.", host)

    # HTML: link text that shows one domain but points to another
    for link in parsed.get("html_links", [])[:100]:
        text, href = link["text"], link["href"]
        shown = re.search(r"(?:https?://)?((?:[a-z0-9-]+\.)+[a-z]{2,})", text.lower())
        target = _host(href) if href.lower().startswith(("http://", "https://")) else ""
        if shown and target:
            shown_org = registrable_domain(shown.group(1))
            target_org = target if is_ip_host(target) else registrable_domain(target)
            if shown_org != target_org:
                spam_score += 20
                indicators.append({"type": "link_text_mismatch", "shown": shown.group(1), "target": target, "severity": "high"})
                _signal(signals, "link_text_mismatch", f"Link says {shown.group(1)} but goes to {target}", "high", 20,
                        "The visible link text is disguised: clicking it opens a different site.", href)
                break

    if parsed.get("html_password_fields"):
        spam_score += 25
        indicators.append({"type": "credential_form", "severity": "critical"})
        _signal(signals, "credential_form", "Password form embedded in the email", "critical", 25, "Real services never ask you to type a password into an email.")

    # Attachments
    for att in parsed.get("attachments", []):
        name = att["filename"].lower().strip()
        parts = name.rsplit(".", 2)
        ext = parts[-1] if len(parts) > 1 else ""
        double = len(parts) == 3 and parts[-2] in DOCUMENT_EXTENSIONS and ext in RISKY_EXTENSIONS
        if double:
            spam_score += 30
            indicators.append({"type": "double_extension", "filename": att["filename"], "severity": "critical"})
            _signal(signals, "double_extension", f"Disguised attachment: {att['filename']}", "critical", 30, "A document-looking name hiding an executable or script extension.", att["filename"])
        elif ext in RISKY_EXTENSIONS:
            spam_score += 20
            indicators.append({"type": "risky_attachment", "filename": att["filename"], "severity": "high"})
            _signal(signals, "risky_attachment", f"Risky attachment type: .{ext}", "high", 20, "Executables, scripts, disk images, HTML and macro documents are common malware carriers.", att["filename"])

    # Sender identity
    display, addr = parseaddr(parsed.get("from", ""))
    from_domain = extract_domain(parsed.get("from", ""))
    display_l = display.lower()
    if display:
        embedded = re.search(r"[\w.+-]+@([\w.-]+\.[a-z]{2,})", display_l)
        if embedded and registrable_domain(embedded.group(1)) != registrable_domain(from_domain):
            spam_score += 20
            indicators.append({"type": "display_name_address", "shown": embedded.group(0), "severity": "high"})
            _signal(signals, "display_name_spoof", f"Display name shows a different address: {embedded.group(0)}", "high", 20,
                    f"The name field pretends to be {embedded.group(0)}, but the mail really comes from {from_domain}.", parsed.get("from", ""))
        else:
            for brand, domains in BRANDS.items():
                if re.search(rf"\b{brand}\b", _skeleton(display_l)) and registrable_domain(from_domain) not in domains:
                    spam_score += 20
                    indicators.append({"type": "display_name_brand", "brand": brand, "severity": "high"})
                    _signal(signals, "display_name_spoof", f'Display name uses "{brand}" but the sender is {from_domain}', "high", 20,
                            f"{from_domain} is not a domain {brand} sends from.", parsed.get("from", ""))
                    break
    local = addr.split("@")[0].lower() if "@" in addr else ""
    if len(re.findall(r"\d", local)) >= 4 and re.search(r"[a-z]", local):
        spam_score += 5
        indicators.append({"type": "generated_sender", "severity": "low"})
        _signal(signals, "generated_sender", "Machine-generated sender address", "low", 5,
                "A sender name stuffed with digits is typical of throwaway bulk-mail accounts.", addr)
    brand = lookalike_brand(from_domain)
    if brand:
        spam_score += 25
        indicators.append({"type": "lookalike_sender", "domain": from_domain, "brand": brand, "severity": "critical"})
        _signal(signals, "lookalike_sender", f"Sender domain imitates {brand}: {from_domain}", "critical", 25, "A typosquatted or look-alike domain registered to impersonate a brand.", from_domain)
    if "xn--" in from_domain:
        spam_score += 15
        indicators.append({"type": "punycode_sender", "domain": from_domain, "severity": "high"})
        _signal(signals, "punycode_sender", f"Sender uses an internationalized domain: {from_domain}", "high", 15, "Can display as a look-alike of a real domain.", from_domain)

    reply_domain = extract_domain(parsed.get("reply_to", "")) if parsed.get("reply_to") else ""
    if reply_domain and from_domain and not (in_thread or list_headers) and registrable_domain(reply_domain) != registrable_domain(from_domain):
        spam_score += 5
        indicators.append({"type": "reply_to_mismatch", "domain": reply_domain, "severity": "medium"})
        _signal(signals, "reply_to_mismatch", "Replies go to a different domain", "medium", 5, f"Reply-To points at {reply_domain}, not {from_domain}.", parsed.get("reply_to", ""))

    if not parsed.get("message_id") and parsed.get("received"):
        spam_score += 5
        indicators.append({"type": "missing_message_id", "severity": "low"})
        _signal(signals, "missing_message_id", "No Message-ID header", "low", 5, "Every standards-compliant mail server adds one; its absence suggests a bulk or hand-crafted sender.")

    return {"spam_score": min(spam_score, 100), "indicators": indicators, "signals": signals}


def check_reputation(sender_domain: str, authenticated: bool = False) -> dict:
    """
    Reputation is only granted to authenticated mail: a trusted brand
    domain earns trust when DMARC passed, never just because the From
    header says so. Free mailbox providers are neutral (anyone can sign up).
    """
    sender_domain = registrable_domain(sender_domain.lower().strip()) if sender_domain else ""
    if authenticated and sender_domain in TRUSTED_DOMAINS:
        return {"status": "trusted", "trust_score": 100}
    if sender_domain in FREEMAIL:
        return {"status": "freemail", "trust_score": 50}
    return {"status": "unknown", "trust_score": 50}


# ============================================
# MAIN ANALYSIS
# ============================================


def analyze_email(raw_email: str) -> dict:
    """
    Complete email analysis (rule-based, no ML).

    score = 0.7 * heuristics + 0.3 * reputation penalty + authentication
    penalties. Authentication only counts when a receiver-added
    Authentication-Results header exists, so corpora without those headers
    aren't punished for missing data; a sender-forged header is penalised.
    """
    parsed = parse_email(raw_email)
    if "error" in parsed:
        return {"error": parsed["error"]}

    auth_eval = evaluate_authentication(parsed)
    parsed["_auth"] = auth_eval
    auth = check_authentication(parsed)
    heuristic = check_heuristics(parsed)
    signals = list(heuristic["signals"])

    sender_domain = extract_domain(parsed.get("from", ""))
    reputation = check_reputation(sender_domain, authenticated=auth["dmarc_pass"] and auth_eval["trust"] != "none")
    reputation_penalty = 100 - reputation["trust_score"]

    combined = heuristic["spam_score"] * 0.7 + reputation_penalty * 0.3
    # What each content signal actually adds to the final score
    for sig in signals:
        sig["contribution"] = round(sig["points"] * 0.7, 1)
    if reputation_penalty:
        _signal(signals, "sender_unrecognized",
                "Sender isn't an authenticated, recognized organisation" if reputation["status"] != "freemail" else "Sent from a free mailbox provider",
                "low", reputation_penalty * 0.3,
                f"{sender_domain or 'The sender'} earns no reputation credit"
                + (": anyone can register an address there." if reputation["status"] == "freemail" else " (trust is only given to DMARC-authenticated senders)."))

    if auth_eval["forged_headers"]:
        combined += 30
        _signal(signals, "forged_auth_results", "Forged authentication results", "critical", 30,
                "An Authentication-Results header was added by the sender (it sits below every relay hop). Senders use this to fake SPF/DKIM/DMARC passes.")
    if auth_eval["trust"] != "none":
        failed = []
        if auth_eval["dmarc"] in ("fail", "none") or (auth_eval["dmarc"] is None and not auth["dkim_pass"] and not auth["spf_pass"]):
            combined += 20
            failed.append("DMARC")
        if auth_eval["spf"] in ("fail", "softfail", "permerror"):
            combined += 10
            failed.append("SPF")
        if auth_eval["dkim"] in ("fail", "none", "permerror", "neutral") or auth_eval["dkim"] is None:
            combined += 10
            failed.append("DKIM")
        if failed:
            _signal(signals, "auth_failed", f"{', '.join(failed)} did not pass", "high" if "DMARC" in failed else "medium",
                    (20 if "DMARC" in failed else 0) + (10 if "SPF" in failed else 0) + (10 if "DKIM" in failed else 0),
                    f"Reported by {auth_eval['authserv_id'] or 'the receiving server'}"
                    + (" (not verified as the final receiver)." if auth_eval["trust"] == "unverified" else "."))

    for sig in signals:
        sig.setdefault("contribution", round(sig["points"], 1))
    combined = min(round(combined, 1), 100)

    if combined >= 60:
        verdict = "LIKELY SPAM"
    elif combined >= 40:
        verdict = "SUSPICIOUS"
    elif combined >= 20:
        verdict = "CAUTION"
    else:
        verdict = "LIKELY GENUINE"

    parsed.pop("_headers", None)
    parsed.pop("_auth", None)
    return {
        "parsed": parsed,
        "auth": auth,
        "auth_details": auth_eval,
        "heuristic": {"spam_score": heuristic["spam_score"], "indicators": heuristic["indicators"]},
        "reputation": reputation,
        "sender_domain": sender_domain,
        "spam_score": combined,
        "verdict": verdict,
        "trust_score": max(0, 100 - combined),
        "indicators": heuristic["indicators"],
        "signals": sorted(signals, key=lambda s: -s["contribution"]),
    }
