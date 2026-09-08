"""
app.py — MailGuard Pro Flask Application
Production version with async processing, rate limiting, and security.
"""

import asyncio
import logging
import os
import time
from concurrent.futures import ThreadPoolExecutor

from email_checker.advisor import (generate_recommendations,
                                   generate_rollout_plan)
from email_checker.audit import log_audit_event
from email_checker.auth import require_api_key
from email_checker.bimi_analyzer import analyze_bimi
from email_checker.blacklist_analyzer import analyze_blacklists
from email_checker.dkim_analyzer import analyze_dkim
from email_checker.dmarc_analyzer import analyze_dmarc
from email_checker.dnssec_analyzer import analyze_dnssec
from email_checker.domain_limiter import domain_limiter
from email_checker.errors import DomainValidationError, MailGuardError
from email_checker.mx_analyzer import analyze_mx
# Rate limiting
from email_checker.rate_limiter import (get_client_ip, limiter,
                                        log_rate_limit_exceeded)
# Scoring and advisor
from email_checker.scoring import calculate_overall_score
from email_checker.spam_analyzer import analyze_spam_signals
# Analyzers
from email_checker.spf_analyzer import analyze_spf
from email_checker.tlsrpt_analyzer import analyze_tlsrpt
# Validators and errors
from email_checker.validators import sanitize_selector, validate_domain_safe
from flask import Flask, jsonify, render_template, request

# Configure logging
logging.basicConfig(
    level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)

app = Flask(__name__)
app.secret_key = os.getenv("SECRET_KEY", "dev-secret-key")

# Initialize rate limiter
limiter.init_app(app)

# Thread pool for concurrent analysis
executor = ThreadPoolExecutor(max_workers=10)


# ============================================
# SECURITY HEADERS
# ============================================


@app.after_request
def add_security_headers(response):
    """Add security headers to all responses."""
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdn.tailwindcss.com; "
        "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; "
        "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com; "
        "img-src 'self' data:;"
    )
    return response


# ============================================
# ASYNC ANALYZER RUNNER
# ============================================


async def _run_in_thread(func, *args):
    """Run a synchronous function in a thread pool."""
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(executor, func, *args)


async def _run_all_analyzers(domain: str) -> dict:
    """Run all analyzers concurrently."""
    tasks = {
        "spf": asyncio.create_task(_run_in_thread(analyze_spf, domain)),
        "dkim": asyncio.create_task(_run_in_thread(analyze_dkim, domain)),
        "dmarc": asyncio.create_task(_run_in_thread(analyze_dmarc, domain)),
        "mx": asyncio.create_task(_run_in_thread(analyze_mx, domain)),
        "dnssec": asyncio.create_task(_run_in_thread(analyze_dnssec, domain)),
        "tlsrpt": asyncio.create_task(_run_in_thread(analyze_tlsrpt, domain)),
        "bimi": asyncio.create_task(_run_in_thread(analyze_bimi, domain)),
        "spam": asyncio.create_task(_run_in_thread(analyze_spam_signals, domain)),
        "blacklist": asyncio.create_task(_run_in_thread(analyze_blacklists, domain)),
    }

    results = {}
    for name, task in tasks.items():
        try:
            results[name] = await task
        except Exception as e:
            logger.error(f"{name} analyzer failed for {domain}: {e}")
            results[name] = {
                "exists": False,
                "raw_record": "",
                "analysis": {"error": str(e)},
                "issues": [],
                "score": 0,
                "max_score": 0,
            }

    return results


# ============================================
# HELPER FUNCTIONS
# ============================================


def _collect_all_issues(results: dict) -> list:
    """Collect and sort issues by severity."""
    all_issues = []
    for component_name, component_result in results.items():
        for issue in component_result.get("issues", []):
            issue_copy = issue.copy()
            issue_copy["source"] = component_name
            all_issues.append(issue_copy)

    severity_order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    all_issues.sort(key=lambda x: severity_order.get(x.get("severity", "low"), 99))
    return all_issues


def _build_recommendations(all_issues: list) -> list:
    """Build recommendation objects."""
    recommendations = []
    for idx, issue in enumerate(all_issues):
        recommendations.append(
            {
                "priority": idx + 1,
                "source": issue.get("source", "unknown"),
                "issue_type": issue.get("type", "unknown"),
                "severity": issue.get("severity", "low"),
                "description": issue.get("description", ""),
                "fix": _get_fix_advice(issue),
                "effort": _get_effort(issue.get("type", "")),
            }
        )
    return recommendations


def _get_fix_advice(issue: dict) -> str:
    """Generate fix advice."""
    fixes = {
        "no_spf_record": "Publish SPF: v=spf1 mx -all",
        "permissive_all": "Change +all to -all",
        "softfail_all": "Change ~all to -all",
        "too_many_lookups": "Reduce DNS lookups below 10",
        "no_dkim_record": "Set up DKIM signing",
        "weak_key": "Rotate DKIM key to 2048+ bits",
        "no_dmarc_record": "Publish DMARC with p=none",
        "monitoring_only": "Move to p=quarantine",
        "blacklisted": "Request removal from blacklist",
    }
    return fixes.get(issue.get("type", ""), "Review this issue per RFC standards.")


def _get_effort(issue_type: str) -> str:
    """Estimate effort."""
    easy = {"softfail_all", "no_reporting", "testing_mode"}
    medium = {"no_spf_record", "no_dkim_record", "no_dmarc_record"}
    return (
        "easy" if issue_type in easy else "medium" if issue_type in medium else "hard"
    )


# ============================================
# ROUTES
# ============================================


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/learn")
def learn():
    from email_checker.education import (get_known_providers,
                                         get_protocol_explanation,
                                         get_real_world_stats,
                                         get_security_tips)

    protocols = {
        p: get_protocol_explanation(p) for p in ["spf", "dkim", "dmarc", "mx", "dnssec"]
    }
    return render_template(
        "learn.html",
        protocols=protocols,
        tips=get_security_tips(),
        stats=get_real_world_stats(),
        providers=get_known_providers(),
    )


@app.route("/check", methods=["POST"])
@limiter.limit("20 per minute")
def check():
    domain = request.form.get("domain", "").strip()

    log_audit_event(
        ip=get_client_ip(),
        method=request.method,
        path=request.path,
        event="analysis_request",
        details=f"domain={domain}",
    )

    if not domain:
        return render_template("index.html", error="Please enter a domain.")

    try:
        # Use secure validation
        domain = validate_domain_safe(domain)

        if not domain_limiter.allow(domain):
            return render_template(
                "index.html",
                error=f"Domain '{domain}' has been analyzed too many times. Please wait 5 minutes.",
            )
        start_time = time.time()
        results = asyncio.run(_run_all_analyzers(domain))
        analysis_time = round(time.time() - start_time, 2)

        overall = calculate_overall_score(
            spf_result=results.get("spf"),
            dkim_result=results.get("dkim"),
            dmarc_result=results.get("dmarc"),
            mx_result=results.get("mx"),
            dnssec_result=results.get("dnssec"),
            tlsrpt_result=results.get("tlsrpt"),
            bimi_result=results.get("bimi"),
        )

        all_issues = _collect_all_issues(results)
        recommendations = _build_recommendations(all_issues)
        rollout_plan = generate_rollout_plan(results.get("dmarc", {}))

        severity_counts = {"critical": 0, "high": 0, "medium": 0, "low": 0}
        for rec in recommendations:
            sev = rec["severity"]
            if sev in severity_counts:
                severity_counts[sev] += 1

        spf_mechanisms = []
        for mech in results.get("spf", {}).get("analysis", {}).get("mechanisms", []):
            spf_mechanisms.append(
                {
                    "type": mech["type"],
                    "qualifier": mech["qualifier"],
                    "value": mech["value"],
                    "raw": mech["raw"],
                }
            )

        return render_template(
            "results.html",
            domain=domain,
            analysis_time=analysis_time,
            spf=results.get("spf"),
            dkim=results.get("dkim"),
            dmarc=results.get("dmarc"),
            mx=results.get("mx"),
            dnssec=results.get("dnssec"),
            tlsrpt=results.get("tlsrpt"),
            bimi=results.get("bimi"),
            spam=results.get("spam"),
            blacklist=results.get("blacklist"),
            overall=overall,
            recommendations=recommendations,
            rollout_plan=rollout_plan,
            severity_counts=severity_counts,
            spf_mechanisms=spf_mechanisms,
        )

    except DomainValidationError as e:
        return render_template("index.html", error=str(e))
    except Exception as e:
        logger.error(f"Unexpected error: {e}")
        return render_template("index.html", error=f"Analysis failed: {e}")


@app.route("/api/check/<domain>")
@limiter.limit("10 per minute")
@require_api_key
def api_check(domain):
    try:
        domain = validate_domain_safe(domain)
        results = asyncio.run(_run_all_analyzers(domain))

        overall = calculate_overall_score(
            spf_result=results.get("spf"),
            dkim_result=results.get("dkim"),
            dmarc_result=results.get("dmarc"),
            mx_result=results.get("mx"),
            dnssec_result=results.get("dnssec"),
            tlsrpt_result=results.get("tlsrpt"),
            bimi_result=results.get("bimi"),
        )

        return jsonify(
            {
                "domain": domain,
                "results": results,
                "overall": overall,
            }
        )

    except DomainValidationError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/health")
def health():
    return jsonify(
        {"status": "healthy", "timestamp": time.strftime("%Y-%m-%d %H:%M:%S")}
    )


@app.errorhandler(429)
def ratelimit_handler(e):
    if request.path.startswith("/api/"):
        return jsonify({"error": "Rate limit exceeded"}), 429
    return render_template("index.html", error="Rate limit exceeded. Please wait."), 429


@app.route("/email-analyzer")
def email_analyzer_page():
    """Page for analyzing email content."""
    return render_template("email_analyzer.html")


@app.route("/analyze-email", methods=["POST"])
def analyze_email_route():
    """Analyze raw email content."""
    from email_checker.email_analyzer import analyze_email

    raw_email = request.form.get("raw_email", "")

    if not raw_email or len(raw_email) < 10:
        return render_template(
            "email_analyzer.html", error="Please paste a valid raw email."
        )

    result = analyze_email(raw_email)

    return render_template("email_results.html", result=result)


@app.route("/validate")
def validate_page():
    """Show validation results from real-world data."""
    from email_checker.real_world_benchmark import benchmark_domains

    # Run domain benchmark
    domain_results = benchmark_domains()

    return render_template(
        "validate.html",
        domain_results=domain_results,
    )


if __name__ == "__main__":
    app.run(debug=True, host="127.0.0.1", port=5002)
