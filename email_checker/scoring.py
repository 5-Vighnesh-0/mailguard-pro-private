"""
scoring.py — Calculates overall email security score.
"""


def calculate_component_score(result: dict) -> dict:
    """Convert a component result into a percentage."""
    if result is None:
        return {"score": 0, "max_score": 0, "percentage": 0.0}

    score = result.get("score", 0)
    max_score = result.get("max_score", 1)

    if max_score == 0:
        percentage = 0.0
    else:
        percentage = (score / max_score) * 100

    return {
        "score": score,
        "max_score": max_score,
        "percentage": round(percentage, 1),
    }


def calculate_overall_score(
    spf_result=None,
    dkim_result=None,
    dmarc_result=None,
    mx_result=None,
    dnssec_result=None,
    tlsrpt_result=None,
    bimi_result=None,
    mtasts_result=None,
) -> dict:
    """
    Calculate overall score with all analyzers.

    Weighting:
        SPF: 25%
        DKIM: 20%
        DMARC: 25%
        MX: 10%
        DNSSEC: 5%
        TLS-RPT: 5%
        BIMI: 5%
        MTA-STS: 5%
    """

    spf = calculate_component_score(spf_result)
    dkim = calculate_component_score(dkim_result)
    dmarc = calculate_component_score(dmarc_result)
    mx = calculate_component_score(mx_result)
    dnssec = calculate_component_score(dnssec_result)
    tlsrpt = calculate_component_score(tlsrpt_result)
    bimi = calculate_component_score(bimi_result)
    mtasts = calculate_component_score(mtasts_result)

    # Weighted average
    overall = (
        spf["percentage"] * 0.25
        + dkim["percentage"] * 0.20
        + dmarc["percentage"] * 0.25
        + mx["percentage"] * 0.10
        + dnssec["percentage"] * 0.05
        + tlsrpt["percentage"] * 0.05
        + bimi["percentage"] * 0.05
        + mtasts["percentage"] * 0.05
    )

    overall = min(round(overall), 100)

    return {
        "overall_score": overall,
        "max_score": 100,
        "grade": get_grade(overall),
        "components": {
            "spf": spf,
            "dkim": dkim,
            "dmarc": dmarc,
            "mx": mx,
            "dnssec": dnssec,
            "tlsrpt": tlsrpt,
            "bimi": bimi,
            "mtasts": mtasts,
        },
    }


def get_grade(score: int) -> str:
    """Convert score to letter grade."""
    if score >= 90:
        return "A"
    elif score >= 80:
        return "B"
    elif score >= 70:
        return "C"
    elif score >= 60:
        return "D"
    else:
        return "F"
