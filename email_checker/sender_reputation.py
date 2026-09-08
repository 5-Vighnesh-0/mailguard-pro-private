"""
sender_reputation.py — Sender reputation checking using public sources.
"""

import logging
from typing import Dict, List

import dns.resolver

logger = logging.getLogger(__name__)

# Known trusted senders (partial list)
TRUSTED_DOMAINS = {
    "google.com": "Google",
    "gmail.com": "Gmail",
    "microsoft.com": "Microsoft",
    "outlook.com": "Outlook",
    "yahoo.com": "Yahoo",
    "apple.com": "Apple",
    "amazon.com": "Amazon",
    "paypal.com": "PayPal",
    "linkedin.com": "LinkedIn",
    "github.com": "GitHub",
}

# Known suspicious domains (example — in production use threat intel feeds)
SUSPICIOUS_DOMAINS = {
    "paypal-account-verify.com": "Known phishing domain",
    "apple-id-verify.com": "Known phishing domain",
    "bank-secure-login.com": "Known phishing domain",
}


def check_sender_reputation(sender_domain: str) -> Dict:
    """
    Check sender domain reputation.

    Returns:
        Dict with reputation assessment
    """
    sender_domain = sender_domain.lower().strip()

    # Check trusted list
    if sender_domain in TRUSTED_DOMAINS:
        return {
            "domain": sender_domain,
            "status": "trusted",
            "organization": TRUSTED_DOMAINS[sender_domain],
            "trust_score": 100,
        }

    # Check suspicious list
    if sender_domain in SUSPICIOUS_DOMAINS:
        return {
            "domain": sender_domain,
            "status": "known_malicious",
            "reason": SUSPICIOUS_DOMAINS[sender_domain],
            "trust_score": 0,
        }

    # Check if domain has proper MX records (basic legitimacy check)
    try:
        mx_records = dns.resolver.resolve(sender_domain, "MX", lifetime=3)
        has_mx = len(mx_records) > 0
    except:
        has_mx = False

    if not has_mx:
        return {
            "domain": sender_domain,
            "status": "suspicious_no_mx",
            "reason": "Domain cannot receive email (no MX records)",
            "trust_score": 10,
        }

    return {
        "domain": sender_domain,
        "status": "unknown",
        "reason": "Not in known databases",
        "trust_score": 50,
    }
