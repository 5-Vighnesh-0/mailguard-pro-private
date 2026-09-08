"""
real_world_benchmark.py — Tests tool against real top domains.
"""

import logging
import time
from typing import Dict, List

logger = logging.getLogger(__name__)

# Top domains from Tranco list (sample)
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
    "wikipedia.org",
    "paypal.com",
    "dropbox.com",
    "adobe.com",
    "salesforce.com",
    "shopify.com",
    "zoom.us",
    "slack.com",
    "discord.com",
]


def benchmark_domains(domains: List[str] = TOP_DOMAINS) -> Dict:
    """
    Run analyzer on top domains and collect statistics.
    """
    from email_checker.dmarc_analyzer import analyze_dmarc
    from email_checker.spf_analyzer import analyze_spf

    results = []
    start_time = time.time()

    for domain in domains:
        try:
            spf = analyze_spf(domain)
            dmarc = analyze_dmarc(domain)

            results.append(
                {
                    "domain": domain,
                    "spf_score": spf["score"],
                    "spf_max": spf["max_score"],
                    "dmarc_score": dmarc["score"],
                    "dmarc_policy": dmarc["analysis"].get("policy", "none"),
                    "spf_exists": spf["exists"],
                    "dmarc_exists": dmarc["exists"],
                }
            )
        except Exception as e:
            logger.error(f"Failed to analyze {domain}: {e}")

    elapsed = time.time() - start_time

    # Calculate statistics
    total = len(results)
    spf_present = sum(1 for r in results if r["spf_exists"])
    dmarc_present = sum(1 for r in results if r["dmarc_exists"])
    dmarc_reject = sum(1 for r in results if r["dmarc_policy"] == "reject")

    return {
        "domains_analyzed": total,
        "analysis_time_seconds": round(elapsed, 2),
        "avg_time_per_domain": round(elapsed / max(total, 1), 2),
        "spf_present_percentage": round(spf_present / max(total, 1) * 100, 1),
        "dmarc_present_percentage": round(dmarc_present / max(total, 1) * 100, 1),
        "dmarc_enforcement_percentage": round(dmarc_reject / max(total, 1) * 100, 1),
        "results": results,
    }
