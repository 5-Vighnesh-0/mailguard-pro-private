"""
benchmark.py — Compares a domain against known top domains.
Uses real-world data from publicly available sources.
"""

import json
import logging
import os

from email_checker.dmarc_analyzer import analyze_dmarc
from email_checker.spf_analyzer import analyze_spf

logger = logging.getLogger(__name__)

# Top domains from Tranco List (simplified sample)
# In production, you'd download the full list
TOP_DOMAINS = [
    "google.com",
    "facebook.com",
    "youtube.com",
    "twitter.com",
    "instagram.com",
    "linkedin.com",
    "apple.com",
    "microsoft.com",
    "amazon.com",
    "netflix.com",
    "github.com",
    "stackoverflow.com",
    "wikipedia.org",
    "reddit.com",
    "yahoo.com",
    "outlook.com",
]


def get_domain_benchmark(domain: str) -> dict:
    """
    Compare a domain against top domains.

    Returns:
        Dict with percentile rank and comparison data
    """

    # Analyze the target domain
    target_spf = analyze_spf(domain)
    target_dmarc = analyze_dmarc(domain)

    # Score the target
    target_spf_score = target_spf["score"] / target_spf["max_score"] * 100
    target_dmarc_score = target_dmarc["score"] / target_dmarc["max_score"] * 100

    # Analyze top domains (cache results)
    top_scores = []
    for top_domain in TOP_DOMAINS[:10]:  # Limit to 10 for speed
        try:
            top_spf = analyze_spf(top_domain)
            top_dmarc = analyze_dmarc(top_domain)

            top_scores.append(
                {
                    "domain": top_domain,
                    "spf_score": top_spf["score"] / top_spf["max_score"] * 100,
                    "dmarc_score": top_dmarc["score"] / top_dmarc["max_score"] * 100,
                    "dmarc_policy": top_dmarc["analysis"].get("policy", "none"),
                }
            )
        except Exception as e:
            logger.debug(f"Could not analyze {top_domain}: {e}")

    # Calculate percentiles
    spf_scores = [s["spf_score"] for s in top_scores]
    dmarc_scores = [s["dmarc_score"] for s in top_scores]

    spf_percentile = (
        sum(1 for s in spf_scores if s <= target_spf_score) / len(spf_scores) * 100
    )
    dmarc_percentile = (
        sum(1 for s in dmarc_scores if s <= target_dmarc_score)
        / len(dmarc_scores)
        * 100
    )

    return {
        "domain": domain,
        "spf_percentile": round(spf_percentile, 1),
        "dmarc_percentile": round(dmarc_percentile, 1),
        "comparison_domains": top_scores,
        "target": {
            "spf_score": round(target_spf_score, 1),
            "dmarc_score": round(target_dmarc_score, 1),
        },
    }
