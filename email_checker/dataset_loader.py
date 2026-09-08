"""
dataset_loader.py — Loads real-world email datasets for testing.
"""

import logging
import os
from typing import List, Tuple

logger = logging.getLogger(__name__)


def load_spamassassin_dataset(data_dir: str = "data") -> Tuple[List[str], List[str]]:
    """Load SpamAssassin public corpus."""
    spam_emails = []
    ham_emails = []

    # Try multiple possible spam folder names
    spam_dirs = ["spam", "spam_2", "20050311_spam_2"]
    ham_dirs = ["easy_ham", "ham", "easy_ham_2", "20030228_easy_ham_2"]

    for dirname in spam_dirs:
        spam_dir = os.path.join(data_dir, dirname)
        if os.path.exists(spam_dir):
            for filename in os.listdir(spam_dir)[:500]:
                try:
                    with open(
                        os.path.join(spam_dir, filename), "r", errors="ignore"
                    ) as f:
                        spam_emails.append(f.read())
                except:
                    pass
            break

    for dirname in ham_dirs:
        ham_dir = os.path.join(data_dir, dirname)
        if os.path.exists(ham_dir):
            for filename in os.listdir(ham_dir)[:500]:
                try:
                    with open(
                        os.path.join(ham_dir, filename), "r", errors="ignore"
                    ) as f:
                        ham_emails.append(f.read())
                except:
                    pass
            break

    logger.info(f"Loaded {len(spam_emails)} spam and {len(ham_emails)} ham emails")
    return spam_emails, ham_emails


def evaluate_on_real_data() -> dict:
    """Evaluate email analyzer on real-world data."""
    from email_checker.email_analyzer import analyze_email

    spam_emails, ham_emails = load_spamassassin_dataset()

    results = {
        "total_spam": len(spam_emails),
        "total_ham": len(ham_emails),
        "correctly_detected_spam": 0,
        "correctly_detected_ham": 0,
        "false_positives": 0,
        "false_negatives": 0,
        "spam_detection_rate": 0,
        "ham_accuracy": 0,
        "false_positive_rate": 0,
    }

    # Test spam emails
    for email_text in spam_emails[:100]:
        result = analyze_email(email_text)
        verdict = result.get("verdict", "")
        if verdict in ["LIKELY SPAM", "SUSPICIOUS", "CAUTION"]:
            results["correctly_detected_spam"] += 1
        else:
            results["false_negatives"] += 1

    # Test ham emails
    for email_text in ham_emails[:100]:
        result = analyze_email(email_text)
        if result.get("verdict") == "LIKELY GENUINE":
            results["correctly_detected_ham"] += 1
        else:
            results["false_positives"] += 1

    # Calculate metrics (safe division)
    total_spam_tested = results["correctly_detected_spam"] + results["false_negatives"]
    if total_spam_tested > 0:
        results["spam_detection_rate"] = round(
            results["correctly_detected_spam"] / total_spam_tested * 100, 1
        )

    total_ham_tested = results["correctly_detected_ham"] + results["false_positives"]
    if total_ham_tested > 0:
        results["ham_accuracy"] = round(
            results["correctly_detected_ham"] / total_ham_tested * 100, 1
        )
        results["false_positive_rate"] = round(
            results["false_positives"] / total_ham_tested * 100, 1
        )

    return results
