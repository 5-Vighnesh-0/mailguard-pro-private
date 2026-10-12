SEVERITY_ORDER = {
    "critical": 0,
    "high": 1,
    "medium": 2,
    "low": 3,
}


def collect_all_issues(spf_result: dict, dkim_result: dict, dmarc_result: dict) -> list:
    all_issues = []

    for issue in spf_result.get("issues", []):
        issue_copy = issue.copy()
        issue_copy["source"] = "spf"
        all_issues.append(issue_copy)

    for issue in dkim_result.get("issues", []):
        issue_copy = issue.copy()
        issue_copy["source"] = "dkim"
        all_issues.append(issue_copy)

    for issue in dmarc_result.get("issues", []):
        issue_copy = issue.copy()
        issue_copy["source"] = "dmarc"
        all_issues.append(issue_copy)

    return all_issues


def sort_issues_by_severity(issues: list) -> list:

    return sorted(
        issues, key=lambda x: SEVERITY_ORDER.get(x.get("severity", "low"), 99)
    )


def estimate_effort(issue_type: str) -> str:

    easy_fixes = {
        "soft_fail_all",
        "no_reporting",
        "weak_policy",
        "partial_enforcement",
        "monitoring_only",
    }

    medium_fixes = {
        "no_dmarc_record",
        "no_spf_record",
        "weak_subdomain_policy",
        "multiple_spf_records",
        "testing_mode",
    }

    # Everything else (too_many_lookups, deprecated_ptr, weak_key,
    # multiple_dmarc_records, permissive_all, ...) is rated "hard".

    if issue_type in easy_fixes:
        return "easy"
    elif issue_type in medium_fixes:
        return "medium"
    else:
        return "hard"


def generate_recommendations(
    spf_result: dict, dkim_result: dict, dmarc_result: dict
) -> list:

    issues = collect_all_issues(spf_result, dkim_result, dmarc_result)
    issues = sort_issues_by_severity(issues)

    recommendations = []

    for idx, issue in enumerate(issues):
        fix = generate_fix_advice(issue)

        recommendations.append(
            {
                "priority": idx + 1,
                "source": issue["source"],
                "issue_type": issue["type"],
                "severity": issue["severity"],
                "description": issue["description"],
                "fix": fix,
                "effort": estimate_effort(issue["type"]),
            }
        )
    return recommendations


def generate_fix_advice(issue: dict) -> str:
    issue_type = issue["type"]

    advice = {
        "no_spf_record": "Publish an SPF record. Start with 'v=spf1 mx -all' if you only send from your own mail server.",
        "multiple_spf_records": "Consolidate into a single SPF record. Remove the type-99 SPF record if both TXT and SPF exist.",
        "permissive_all": "Change '+all' to '-all' in your SPF record. '+all' allows anyone to send email for your domain.",
        "softfail_all": "Consider changing '~all' to '-all' for stronger protection once you've verified all legitimate senders are listed.",
        "soft_fail_all": "Consider changing '~all' to '-all' for stronger protection once you've verified all legitimate senders are listed.",
        "too_many_lookups": "Simplify your SPF record. Use fewer 'include' statements, or use IP addresses directly.",
        "deprecated_ptr": "Remove the 'ptr' mechanism. Replace with 'ip4' or 'ip6' entries for your servers.",
        "no_dkim_record": "Set up DKIM signing on your mail server and publish the DKIM public key in DNS.",
        "weak_key": "Rotate your DKIM key to at least 2048 bits. 1024-bit keys are vulnerable to brute-force attacks.",
        "testing_mode": "Remove the 't=y' flag from your DKIM record once testing is complete.",
        "no_dmarc_record": "Publish a DMARC record. Start with 'v=DMARC1; p=none; rua=mailto:dmarc@yourdomain.com' to monitor first.",
        "monitoring_only": "Move from 'p=none' to 'p=quarantine' after reviewing DMARC reports for a few weeks.",
        "weak_policy": "Move from 'p=quarantine' to 'p=reject' once you're confident all legitimate email passes SPF or DKIM.",
        "weak_subdomain_policy": "Add 'sp=reject' to your DMARC record to protect subdomains.",
        "no_reporting": "Add 'rua=mailto:dmarc@yourdomain.com' to your DMARC record to receive aggregate reports.",
        "partial_enforcement": "Increase 'pct' to 100 once you've verified all legitimate email passes authentication.",
        "multiple_dmarc_records": "Remove duplicate DMARC records. Keep only one.",
        "invalid_policy": "Fix the DMARC 'p=' value. It must be 'none', 'quarantine', or 'reject'.",
        "invalid_pct": "Fix the DMARC 'pct=' value. It must be an integer between 0 and 100.",
        "record_too_long": "Shorten your SPF record to under 255 characters. Split into multiple 'include' statements if needed.",
    }

    return advice.get(
        issue_type,
        "Review this issue and apply the appropriate fix per RFC 7489 or RFC 7208.",
    )


# DNS shows the policy, not who sends for the domain: only aggregate reports can
# show that tightening won't block legitimate mail (RFC 7489 §4.2: DMARC passes
# on aligned SPF or aligned DKIM)
EVIDENCE_GATE = ("Only once your aggregate (rua) reports show every legitimate sender passing "
                 "aligned SPF or aligned DKIM (RFC 7489 §4.2).")
NO_REPORTS_GATE = ("Blocked until rua reports arrive: without them there is no evidence "
                   "that legitimate mail would still pass.")


def generate_rollout_plan(dmarc_result: dict) -> list:
    analysis = dmarc_result.get("analysis", {})
    policy = analysis.get("policy", "none")
    if any(i.get("type") == "multiple_dmarc_records" for i in dmarc_result.get("issues", [])):
        policy = analysis.get("tags", {}).get("p", "none").lower()  # declared, not the effective "none" from duplicates

    plan = []

    if policy == "none":
        plan.append(
            {
                "phase": 1,
                "action": "Stay at p=none for 2-4 weeks",
                "goal": "Collect DMARC reports and identify all legitimate sending sources",
            }
        )
        plan.append(
            {
                "phase": 2,
                "action": "Move to p=quarantine",
                "goal": "Start blocking suspicious emails while monitoring for false positives",
            }
        )
        plan.append(
            {
                "phase": 3,
                "action": "Move to p=reject",
                "goal": "Fully enforce DMARC. All non-authenticated emails are rejected",
            }
        )
    elif policy == "quarantine":
        plan.append(
            {
                "phase": 1,
                "action": "Stay at p=quarantine for 2-4 weeks",
                "goal": "Monitor reports for any legitimate email being quarantined",
            }
        )
        plan.append(
            {
                "phase": 2,
                "action": "Move to p=reject",
                "goal": "Fully enforce DMARC. All non-authenticated emails are rejected",
            }
        )
    elif policy == "reject":
        plan.append(
            {
                "phase": 1,
                "action": "Maintain p=reject",
                "goal": "Continue monitoring reports and maintain your strong DMARC posture",
            }
        )
    else:
        plan.append(
            {
                "phase": 1,
                "action": "Publish a DMARC record",
                "goal": "Start with p=none to begin monitoring",
            }
        )

    if policy in ("none", "quarantine"):
        tags = analysis.get("tags", {})
        has_reports = analysis.get("has_reporting", "rua" in tags)
        for p in plan[1:]:
            p["gate"] = EVIDENCE_GATE if has_reports else NO_REPORTS_GATE
        if not has_reports:
            plan[0]["gate"] = NO_REPORTS_GATE
            plan.insert(0, {"action": "Add rua= reporting to your DMARC record",
                            "goal": "Receive aggregate reports that show every service sending as your domain"})
            for n, p in enumerate(plan, 1):
                p["phase"] = n

    return plan
