"""
senders.py — Put a name on the IPs in DMARC reports: "Google", "SendGrid", or "unknown".

Two signals, both spoof-resistant:
  1. Forward-confirmed reverse DNS: the IP's PTR name must resolve back to the same IP. Anyone can
     set their own PTR to mail.google.com; only Google can make mail.google.com point at the IP.
  2. A passing DKIM signature from a provider's domain (d=sendgrid.net): cryptographic proof.
A PTR that doesn't confirm is shown as the bare host name, never as a provider.
"""

import ipaddress
from concurrent.futures import ThreadPoolExecutor

from email_checker.dns_collecter import safe_dns_query

# Host or signing-domain suffix -> provider name
SENDERS = {
    "google.com": "Google", "googlemail.com": "Google",
    "outlook.com": "Microsoft 365", "office365.com": "Microsoft 365",
    "amazonses.com": "Amazon SES",
    "sendgrid.net": "SendGrid",
    "mailgun.net": "Mailgun", "mailgun.org": "Mailgun",
    "mcsv.net": "Mailchimp", "mcdlv.net": "Mailchimp", "rsgsv.net": "Mailchimp", "mandrillapp.com": "Mailchimp",
    "zendesk.com": "Zendesk",
    "hubspotemail.net": "HubSpot", "hubspot.com": "HubSpot",
    "mtasv.net": "Postmark", "postmarkapp.com": "Postmark",
    "mimecast.com": "Mimecast",
    "zoho.com": "Zoho", "zoho.eu": "Zoho", "zohomail.com": "Zoho",
    "sendinblue.com": "Brevo", "brevo.com": "Brevo",
    "protonmail.ch": "Proton", "proton.ch": "Proton",
    "messagingengine.com": "Fastmail",
    "yahoo.com": "Yahoo", "yahoodns.net": "Yahoo",
    "icloud.com": "Apple iCloud", "apple.com": "Apple iCloud",
    "mx.cloudflare.net": "Cloudflare Email Routing", "cloudflare-email.net": "Cloudflare Email Routing",
    "klaviyomail.com": "Klaviyo",
    "exacttarget.com": "Salesforce Marketing Cloud",
}


def provider_for(host: str) -> str | None:
    host = host.lower().rstrip(".")
    return next((name for suffix, name in SENDERS.items() if host == suffix or host.endswith("." + suffix)), None)


def confirmed_ptr(ip: str) -> tuple[str | None, bool]:
    """(PTR name, forward-confirmed?). (None, False) when there is no PTR or the lookup fails."""
    try:
        addr = ipaddress.ip_address(ip)
        names = [n.rstrip(".").lower() for n in safe_dns_query(addr.reverse_pointer, "PTR")]
        for name in names:
            forward = safe_dns_query(name, "A" if addr.version == 4 else "AAAA")
            if any(ipaddress.ip_address(a) == addr for a in forward):
                return name, True
        return (names[0] if names else None), False
    except Exception:  # bad IP or DNS failure: unnamed, not an error
        return None, False


def identify(ip: str, detail: dict | None = None) -> dict:
    """{"name", "host", "how"}: how is "reverse DNS", "DKIM" or None (name is then None too)."""
    host, confirmed = confirmed_ptr(ip)
    if confirmed and host and (name := provider_for(host)):
        return {"name": name, "host": host, "how": "reverse DNS"}
    for sig in ((detail or {}).get("auth_results") or {}).get("dkim", []):
        if sig.get("result") == "pass" and (name := provider_for(sig.get("domain") or "")):
            return {"name": name, "host": host if confirmed else None, "how": "DKIM"}
    # A confirmed host is still useful to show (mail.example.net); an unconfirmed one could be a lie
    return {"name": None, "host": host if confirmed else None, "how": None}


def identify_all(sources: list) -> dict:
    """{ip: identify(...)} for report sources ({"source_ip", "detail"}), looked up in parallel."""
    unique = {s["source_ip"]: s.get("detail") for s in sources}
    with ThreadPoolExecutor(max_workers=8) as pool:
        return dict(zip(unique, pool.map(lambda kv: identify(*kv), unique.items())))
