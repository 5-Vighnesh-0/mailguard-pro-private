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


# The checks MailGuard runs, and what each is worth. The single source of truth
# for which analyzers run and which keys a report carries.
WEIGHTS = {
    "spf": 0.30,
    "dkim": 0.25,
    "dmarc": 0.30,
    "mx": 0.15,
}
ACTIVE_CHECKS = tuple(WEIGHTS)
# Run and reported, but unscored: they only cap the grade
HEALTH_CHECKS = ("blacklist",)


def dkim_unverified(dkim) -> bool:
    """Keys are published under _domainkey but none of the probed selectors
    matched. DNS can't enumerate selectors, so this is unknown, not missing."""
    dkim = dkim or {}
    return not dkim.get("exists") and dkim.get("analysis", {}).get("domainkey_zone") == "present"


def grade_caps(spf=None, dkim=None, dmarc=None, blacklist=None) -> list:
    """
    Hard ceilings for flaws that no amount of other hardening makes up for,
    in the style of SSL Labs grade caps. Each has the reason shown to users.
    """
    caps = []

    def unknown(r):
        # An analyzer that errored or timed out tells us nothing: never cap on it
        return bool((r or {}).get("analysis", {}).get("error"))

    dmarc_a = (dmarc or {}).get("analysis", {})
    if unknown(dmarc):
        pass
    elif not (dmarc or {}).get("exists") or dmarc_a.get("policy") not in ("quarantine", "reject"):
        caps.append({"id": "dmarc_not_enforced", "max": 69, "reason": "DMARC isn't enforced, so anyone can send mail that appears to come from this domain."})
    elif dmarc_a.get("percentage", 100) < 100:
        caps.append({"id": "dmarc_partial", "max": 79, "reason": f"DMARC only applies to {dmarc_a.get('percentage')}% of mail."})

    spf_a = (spf or {}).get("analysis", {})
    if unknown(spf):
        pass
    elif not (spf or {}).get("exists"):
        caps.append({"id": "spf_missing", "max": 69, "reason": "No SPF record: receivers can't tell which servers may send for this domain."})
    elif spf_a.get("permerror"):
        caps.append({"id": "spf_permerror", "max": 69, "reason": "SPF evaluates to PermError (too many lookups, void lookups or duplicate records), so it fails for all mail."})
    elif spf_a.get("effective_all") == "+":
        caps.append({"id": "spf_plus_all", "max": 59, "reason": "SPF ends in +all, which authorizes every server on the internet."})

    # Only cap when DKIM is known to be missing; keys under an unguessable
    # selector (_domainkey exists) are unverified, not absent
    if dkim is not None and not dkim.get("exists") and not dkim_unverified(dkim) and not unknown(dkim):
        caps.append({"id": "dkim_missing", "max": 79, "reason": "No active DKIM key found: DMARC relies on SPF alone, which breaks when mail is forwarded."})
    if (blacklist or {}).get("analysis", {}).get("blacklisted"):
        caps.append({"id": "blacklisted", "max": 59, "reason": "A mail server is on a DNS blocklist, so its mail is likely rejected or junked."})
    return caps


def calculate_overall_score(
    spf_result=None,
    dkim_result=None,
    dmarc_result=None,
    mx_result=None,
    blacklist_result=None,
) -> dict:
    """
    Weighted score over the protocols, then capped by fatal flaws.

    Weighting:
        SPF: 30%   DKIM: 25%   DMARC: 30%   MX: 15%
    """
    results = {"spf": spf_result, "dkim": dkim_result, "dmarc": dmarc_result, "mx": mx_result}
    components = {k: calculate_component_score(r) for k, r in results.items()}

    # A check we couldn't complete (error, timeout) or DKIM under an
    # unguessable selector is unknown, not 0%: leave it out and spread its
    # weight over the rest instead of penalizing a network blip
    unverified = dkim_unverified(dkim_result)
    excluded = [k for k, r in results.items() if (r or {}).get("analysis", {}).get("error")]
    if unverified:
        excluded.append("dkim")
    weights = {k: (0 if k in excluded else w) for k, w in WEIGHTS.items()}
    total = sum(weights.values())
    if total:
        weights = {k: w / total for k, w in weights.items()}

    breakdown = {
        key: {
            "weight": round(weights[key] * 100),
            "earned": round(components[key]["percentage"] * weights[key], 1),
        }
        for key in weights
    }
    uncapped = min(round(sum(b["earned"] for b in breakdown.values())), 100)

    caps = grade_caps(spf_result, dkim_result, dmarc_result, blacklist_result)
    overall = min([uncapped] + [c["max"] for c in caps])
    binding = [c for c in caps if c["max"] == overall and overall < uncapped]
    # A check failed even after a retry: the grade rests on fewer checks
    incomplete = any(k != "dkim" or not unverified for k in excluded)

    return {
        "overall_score": overall,
        "uncapped_score": uncapped,
        "max_score": 100,
        # Unknown, not a confident letter, when a scored check couldn't be completed
        "grade": "?" if incomplete else get_grade(overall),
        "components": components,
        "breakdown": breakdown,
        "caps": caps,
        "capped_by": binding[0]["id"] if binding else None,
        "dkim_unverified": unverified,
        "excluded": excluded,
        "incomplete": incomplete,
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
