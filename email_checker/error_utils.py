"""
error_utils.py — Standardized error handling for all analyzers.
"""

import logging
from typing import Callable

logger = logging.getLogger(__name__)


def create_error_result(
    component: str, error_type: str, message: str, max_score: int = 0
) -> dict:
    """
    Create a standardized error result dict.

    Args:
        component: Name of the analyzer (spf, dkim, dmarc, etc.)
        error_type: Machine-readable error type
        message: Human-readable error message
        max_score: Maximum score for this component

    Returns:
        Standard result dict with error info
    """
    return {
        "exists": False,
        "raw_record": "",
        "analysis": {
            "error": message,
            "error_type": error_type,
        },
        "issues": [
            {
                "type": f"{component}_{error_type}",
                "severity": "low",
                "description": message,
            }
        ],
        "score": 0,
        "max_score": max_score,
    }


def safe_analyze(
    func: Callable, component: str, domain: str, max_score: int = 0
) -> dict:
    """
    Wrapper that catches all exceptions and returns error result.

    Args:
        func: The analyzer function to call
        component: Component name
        domain: Domain being analyzed
        max_score: Maximum score for this component

    Returns:
        Analysis result or error result
    """
    try:
        return func(domain)
    except Exception as e:
        logger.error(f"{component} analyzer failed for {domain}: {e}")
        return create_error_result(
            component=component,
            error_type="analyzer_error",
            message=f"Could not complete {component} analysis: {e}",
            max_score=max_score,
        )
