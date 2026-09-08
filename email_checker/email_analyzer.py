"""
email_analyzer.py — Complete email content and header analysis.
"""

import logging
import re
from email import policy
from email.parser import BytesParser
from typing import Dict, List, Optional
from urllib.parse import urlparse

from email_checker.ml_spam_classifier import ml_classifier

logger = logging.getLogger(__name__)

# Spam indicators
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

SUSPICIOUS_TLDS = [".tk", ".ml", ".ga", ".cf", ".gq", ".xyz", ".top", ".loan", ".work"]

SHORTENERS = ["bit.ly", "tinyurl.com", "goo.gl", "t.co", "ow.ly", "is.gd", "buff.ly"]

TRUSTED_DOMAINS = {
    "google.com",
    "gmail.com",
    "microsoft.com",
    "outlook.com",
    "yahoo.com",
    "apple.com",
    "amazon.com",
    "paypal.com",
    "linkedin.com",
    "github.com",
}


def parse_email(raw_email: str) -> dict:
    """Parse raw email into components."""
    try:
        msg = BytesParser(policy=policy.default).parsebytes(raw_email.encode())
        return {
            "from": msg.get("From", ""),
            "to": msg.get("To", ""),
            "subject": msg.get("Subject", ""),
            "date": msg.get("Date", ""),
            "auth_results": msg.get("Authentication-Results", ""),
            "spf_results": msg.get("Received-SPF", ""),
            "body": _get_body(msg),
        }
    except Exception as e:
        return {"error": str(e)}


def _get_body(msg) -> str:
    """Extract email body."""
    body = ""
    if msg.is_multipart():
        for part in msg.walk():
            if part.get_content_type() == "text/plain":
                body += part.get_content()[:3000]
    else:
        body = msg.get_content()[:3000]
    return body


def extract_urls(text: str) -> List[str]:
    """Extract URLs from text."""
    return re.findall(r'https?://[^\s<>"\'\)\]]+', text)


def extract_domain(email_addr: str) -> str:
    """Extract domain from email address."""
    if "@" in email_addr:
        return email_addr.split("@")[1].strip("<>")
    return email_addr


def analyze_email(raw_email: str) -> dict:
    """Complete email analysis."""
    parsed = parse_email(raw_email)
    if "error" in parsed:
        return parsed

    spam_score = 0
    indicators = []
    subject = parsed["subject"].lower()
    body = parsed["body"].lower()
    sender = parsed["from"].lower()
    domain = extract_domain(sender)

    # 1. Authentication check
    auth = {
        "spf_pass": "spf=pass" in parsed["auth_results"].lower()
        or "spf=pass" in parsed["spf_results"].lower(),
        "dkim_pass": "dkim=pass" in parsed["auth_results"].lower(),
        "dmarc_pass": "dmarc=pass" in parsed["auth_results"].lower(),
    }

    # 2. Spam keywords in subject
    for kw in SPAM_KEYWORDS:
        if kw in subject:
            spam_score += 10
            indicators.append(
                {"type": "spam_keyword", "keyword": kw, "location": "subject"}
            )

    # 3. Spam keywords in body
    body_hits = sum(1 for kw in SPAM_KEYWORDS if kw in body)
    if body_hits >= 5:
        spam_score += 20
        indicators.append({"type": "many_spam_keywords", "count": body_hits})
    elif body_hits >= 2:
        spam_score += 10
        indicators.append({"type": "some_spam_keywords", "count": body_hits})

        # ML Prediction
    combined_text = f"{parsed.get('subject', '')} {parsed.get('body', '')}"
    ml_result = ml_classifier.predict(combined_text)
    ml_spam_probability = ml_result.get("spam_probability", 0)

    # Combine heuristic score with ML score
    spam_score = (spam_score * 0.5) + (ml_spam_probability * 0.5)

    # 4. URL analysis
    urls = extract_urls(parsed["body"])
    for url in urls:
        url_domain = urlparse(url).netloc.lower()
        if any(s in url_domain for s in SHORTENERS):
            spam_score += 15
            indicators.append({"type": "url_shortener", "url": url})
        if any(url_domain.endswith(t) for t in SUSPICIOUS_TLDS):
            spam_score += 10
            indicators.append({"type": "suspicious_tld", "domain": url_domain})

    # 5. Sender reputation
    if domain in TRUSTED_DOMAINS:
        reputation = "trusted"
        spam_score = max(0, spam_score - 20)
    else:
        reputation = "unknown"

    # 6. Authentication penalties
    if not auth["spf_pass"] and not auth["dkim_pass"]:
        spam_score += 15
        indicators.append(
            {"type": "auth_failed", "detail": "Neither SPF nor DKIM passed"}
        )

    # 7. Determine verdict
    if spam_score >= 60:
        verdict = "LIKELY SPAM"
    elif spam_score >= 40:
        verdict = "SUSPICIOUS"
    elif spam_score >= 20:
        verdict = "CAUTION"
    else:
        verdict = "LIKELY GENUINE"

    return {
        "parsed": parsed,
        "spam_score": min(spam_score, 100),
        "verdict": verdict,
        "indicators": indicators,
        "auth": auth,
        "reputation": reputation,
        "trust_score": max(0, 100 - spam_score),
    }


def comprehensive_email_analysis(raw_email: str) -> dict:
    """
    Complete email analysis using ALL detection methods.
    """
    from email_checker.ml_spam_classifier import ml_classifier
    from email_checker.sender_reputation import check_sender_reputation

    # Parse email
    parsed = parse_email(raw_email)
    if "error" in parsed:
        return parsed

    # 1. Heuristic analysis
    spam_analysis = analyze_email_spam_indicators(parsed)

    # 2. Authentication check
    auth_analysis = analyze_email_authentication(parsed)

    # 3. ML prediction
    combined_text = f"{parsed.get('subject', '')} {parsed.get('body', '')}"
    ml_result = ml_classifier.predict(combined_text)

    # 4. Sender reputation
    sender_domain = extract_domain_from_email(parsed.get("from", ""))
    reputation = check_sender_reputation(sender_domain)

    # 5. Combine scores
    spam_score = spam_analysis["spam_score"]
    ml_spam_probability = ml_result.get("spam_probability", 0)

    # Weighted combination
    combined_spam_score = (
        spam_score * 0.3
        + ml_spam_probability * 0.4
        + (100 - reputation["trust_score"]) * 0.3
    )

    # Determine verdict
    if combined_spam_score >= 60:
        verdict = "LIKELY SPAM"
    elif combined_spam_score >= 40:
        verdict = "SUSPICIOUS"
    elif not auth_analysis["spf_pass"] and not auth_analysis["dkim_pass"]:
        verdict = "CAUTION — Authentication Failed"
    else:
        verdict = "LIKELY GENUINE"

    return {
        "parsed": parsed,
        "heuristic_analysis": spam_analysis,
        "ml_analysis": ml_result,
        "auth_analysis": auth_analysis,
        "reputation": reputation,
        "combined_spam_score": round(combined_spam_score, 1),
        "verdict": verdict,
        "trust_score": round(max(0, 100 - combined_spam_score), 1),
    }


def extract_domain_from_email(email_address: str) -> str:
    """Extract domain from email address."""
    if "@" in email_address:
        return email_address.split("@")[1].strip("<>")
    return email_address
