"""
dns_host.py — Who hosts a domain's DNS, from its NS records, so fixes can say exactly where to click.

The answer comes from the registrable domain's nameservers (mail.example.co.uk is edited in
example.co.uk's zone). Unknown hosts return None and the website falls back to generic steps.
"""

from email_checker.dns_collecter import safe_dns_query
from email_checker.domains import registrable_domain

# (id, name, nameserver marker, where its DNS records are edited)
HOSTS = [
    ("cloudflare", "Cloudflare", "ns.cloudflare.com", "https://dash.cloudflare.com/"),
    ("godaddy", "GoDaddy", "domaincontrol.com", "https://dcc.godaddy.com/control/portfolio"),
    ("namecheap", "Namecheap", "registrar-servers.com", "https://ap.www.namecheap.com/domains/list/"),
    ("route53", "Amazon Route 53", "awsdns-", "https://console.aws.amazon.com/route53/v2/hostedzones"),
    # Google Cloud DNS and Squarespace Domains (formerly Google Domains) share these nameservers
    ("google", "Squarespace or Google Cloud DNS", "googledomains.com", "https://account.squarespace.com/domains"),
    ("azure", "Azure DNS", "azure-dns.", "https://portal.azure.com/#browse/Microsoft.Network%2FdnsZones"),
    ("digitalocean", "DigitalOcean", "digitalocean.com", "https://cloud.digitalocean.com/networking/domains"),
    ("vercel", "Vercel", "vercel-dns.com", "https://vercel.com/dashboard/domains"),
    ("hostinger", "Hostinger", "dns-parking.com", "https://hpanel.hostinger.com/domains"),
    ("porkbun", "Porkbun", "porkbun.com", "https://porkbun.com/account/domainsSpeedy"),
    ("namecom", "Name.com", ".name.com", "https://www.name.com/account/domain"),
    ("ovh", "OVHcloud", "ovh.net", "https://www.ovh.com/manager/"),
    ("ionos", "IONOS", "ui-dns.", "https://my.ionos.com/domains"),
    ("wix", "Wix", "wixdns.net", "https://manage.wix.com/account/domains"),
    ("hetzner", "Hetzner", "ns.hetzner.", "https://dns.hetzner.com/"),
    ("dnsimple", "DNSimple", "dnsimple.com", "https://dnsimple.com/dashboard"),
]


def match(nameservers: list) -> dict | None:
    text = " ".join(n.lower().rstrip(".") for n in nameservers)
    for host_id, name, marker, url in HOSTS:
        if marker in text:
            return {"id": host_id, "name": name, "dns_url": url}
    return None


def detect(domain: str) -> dict:
    """{"zone", "nameservers", "host": {"id", "name", "dns_url"} or None}. Never raises."""
    zone = registrable_domain(domain)
    try:
        nameservers = sorted(n.lower().rstrip(".") for n in safe_dns_query(zone, "NS"))
    except Exception:
        nameservers = []
    return {"zone": zone, "nameservers": nameservers, "host": match(nameservers)}
