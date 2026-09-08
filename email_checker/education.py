"""
education.py — Educational content and explanations for each protocol.

This module provides plain-English explanations so that users
who are new to email authentication can understand the results.
"""


def get_protocol_explanation(protocol: str) -> dict:
    """
    Get plain-English explanation for a protocol.

    Returns:
        Dict with explanation, analogy, and importance
    """
    explanations = {
        "spf": {
            "name": "SPF (Sender Policy Framework)",
            "what_it_is": "A list published in DNS that says which servers are allowed to send email for your domain.",
            "analogy": "It's like a bouncer at a club with a guest list — only servers on the list can send email as you.",
            "why_it_matters": "Without SPF, anyone can send email pretending to be you. SPF helps receiving servers verify the sender.",
            "common_problems": [
                "No SPF record at all",
                "SPF record ends with +all (allows anyone)",
                "Too many DNS lookups (over 10)",
                "Using deprecated mechanisms like ptr",
            ],
            "how_to_fix": "Publish an SPF record listing your mail servers and end it with -all.",
            "example_record": "v=spf1 mx include:_spf.google.com -all",
            "rfc": "RFC 7208",
        },
        "dkim": {
            "name": "DKIM (DomainKeys Identified Mail)",
            "what_it_is": "A digital signature added to your emails that proves they weren't tampered with.",
            "analogy": "It's like a wax seal on a letter — if the seal is broken, the recipient knows the letter was opened.",
            "why_it_matters": "DKIM ensures email content hasn't been modified in transit. It also helps build sender reputation.",
            "common_problems": [
                "No DKIM record published",
                "Weak key (less than 2048 bits)",
                "Testing mode still enabled",
                "Using SHA-1 instead of SHA-256",
            ],
            "how_to_fix": "Set up DKIM signing on your mail server and publish the public key in DNS.",
            "example_record": "v=DKIM1; k=rsa; p=MIGfMA0GCSqGSIb3DQEBAQUA...",
            "rfc": "RFC 6376",
        },
        "dmarc": {
            "name": "DMARC (Domain-based Message Authentication)",
            "what_it_is": "A policy that tells receiving servers what to do when email fails SPF or DKIM checks.",
            "analogy": "It's like instructions for the bouncer: 'If someone's not on the list, reject them' vs 'let them in but watch them'.",
            "why_it_matters": "DMARC ties SPF and DKIM together and adds enforcement. It's the most important email security protocol.",
            "common_problems": [
                "No DMARC record (critical)",
                "Policy set to 'none' (monitoring only)",
                "Enforcement below 100%",
                "No reporting configured",
            ],
            "how_to_fix": "Start with p=none, monitor reports, then gradually move to p=quarantine and p=reject.",
            "example_record": "v=DMARC1; p=reject; rua=mailto:dmarc@example.com",
            "rfc": "RFC 7489",
        },
        "mx": {
            "name": "MX (Mail Exchanger) Records",
            "what_it_is": "DNS records that tell the world which servers receive email for your domain.",
            "analogy": "It's like your mailing address — without it, people don't know where to send your mail.",
            "why_it_matters": "Without MX records, your domain cannot receive any email.",
            "common_problems": [
                "No MX records",
                "Only one MX server (no redundancy)",
                "MX servers unreachable",
            ],
            "how_to_fix": "Add MX records pointing to your mail servers.",
            "example_record": "10 mail.example.com",
            "rfc": "RFC 1035",
        },
        "dnssec": {
            "name": "DNSSEC (DNS Security Extensions)",
            "what_it_is": "Digital signatures for DNS records that prevent DNS spoofing attacks.",
            "analogy": "It's like a notary seal on official documents — proves the document is authentic.",
            "why_it_matters": "Without DNSSEC, attackers could redirect your email by poisoning DNS records.",
            "common_problems": [
                "DNSSEC not enabled",
                "Expired signatures",
                "Misconfigured DS records",
            ],
            "how_to_fix": "Enable DNSSEC at your domain registrar and DNS provider.",
            "example_record": "DNSKEY 257 3 8 ...",
            "rfc": "RFC 4033-4035",
        },
    }

    return explanations.get(
        protocol.lower(),
        {
            "name": protocol.upper(),
            "what_it_is": "Email authentication protocol",
            "analogy": "A security check for email",
            "why_it_matters": "Helps prevent email spoofing",
            "common_problems": [],
            "how_to_fix": "Review configuration",
            "example_record": "",
            "rfc": "Various",
        },
    )


def get_security_tips() -> list:
    """Get general email security tips."""
    return [
        {
            "tip": "Start with SPF before DKIM and DMARC",
            "explanation": "SPF is the foundation. Get it right first.",
            "difficulty": "easy",
        },
        {
            "tip": "Use -all not ~all in SPF",
            "explanation": "-all means 'reject everything not listed'. ~all means 'soft fail' which is weaker.",
            "difficulty": "easy",
        },
        {
            "tip": "Monitor DMARC reports for at least 4 weeks",
            "explanation": "Before moving to enforcement, understand who sends email on your behalf.",
            "difficulty": "medium",
        },
        {
            "tip": "Rotate DKIM keys annually",
            "explanation": "Regular key rotation limits damage if a key is compromised.",
            "difficulty": "medium",
        },
        {
            "tip": "Use 2048-bit or stronger DKIM keys",
            "explanation": "1024-bit keys can be broken by determined attackers.",
            "difficulty": "hard",
        },
    ]


def get_real_world_stats() -> dict:
    """
    Real-world statistics about email authentication adoption.

    These are approximate figures based on public research.
    Update with current data for your report.
    """
    return {
        "spf_adoption": {
            "percentage": 89,
            "description": "Percentage of domains with SPF records",
            "source": "DMARC.org 2024 survey",
        },
        "dkim_adoption": {
            "percentage": 72,
            "description": "Percentage of domains with DKIM",
            "source": "Various email security reports",
        },
        "dmarc_adoption": {
            "percentage": 54,
            "description": "Percentage of domains with DMARC",
            "source": "DMARC.org 2024 survey",
        },
        "dmarc_enforcement": {
            "percentage": 31,
            "description": "Of domains with DMARC, percentage enforcing (quarantine or reject)",
            "source": "Valimail 2024 report",
        },
        "spoofing_attempts": {
            "daily": "3.4 billion",
            "description": "Estimated phishing emails sent daily worldwide",
            "source": "Various industry reports",
        },
    }


def get_known_providers() -> list:
    """
    Known email providers and their typical configuration.
    """
    return [
        {
            "name": "Google Workspace",
            "typical_spf": "v=spf1 include:_spf.google.com ~all",
            "typical_dmarc": "v=DMARC1; p=none",
            "dkim_selector": "google",
            "notes": "Uses date-based selectors",
        },
        {
            "name": "Microsoft 365",
            "typical_spf": "v=spf1 include:spf.protection.outlook.com -all",
            "typical_dmarc": "v=DMARC1; p=none",
            "dkim_selector": "selector1/selector2",
            "notes": "Two selectors for rotation",
        },
        {
            "name": "Yahoo",
            "typical_spf": "v=spf1 include:spf.mail.yahoo.com -all",
            "typical_dmarc": "v=DMARC1; p=reject",
            "dkim_selector": "s1024/s2048",
            "notes": "Strong DMARC enforcement",
        },
        {
            "name": "ProtonMail",
            "typical_spf": "v=spf1 include:_spf.protonmail.ch mx -all",
            "typical_dmarc": "v=DMARC1; p=reject",
            "dkim_selector": "protonmail",
            "notes": "Very security-conscious",
        },
    ]
