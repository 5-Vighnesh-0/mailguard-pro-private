"""
app.py — MailGuard Pro Flask Application

Serves the JSON API under /api/ and the compiled React frontend
(frontend/dist) for every other path.
"""

import asyncio
import base64
import hmac
import json
import logging
import os
import re
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from dotenv import load_dotenv

# Load .env before importing modules that read settings at import time.
load_dotenv()

if os.getenv("SENTRY_DSN"):
    import sentry_sdk

    # Unhandled errors only; send_default_pii=False keeps IP addresses, cookies and
    # request bodies (pasted emails, passwords) out of the reports
    sentry_sdk.init(
        dsn=os.getenv("SENTRY_DSN"),
        environment=os.getenv("SENTRY_ENVIRONMENT", "production"),
        send_default_pii=False,
        max_request_body_size="never",
        traces_sample_rate=float(os.getenv("SENTRY_TRACES_SAMPLE_RATE", "0")),
    )

from email_checker.resolvers import (active_resolver_info, check_propagation,
                                     configure_from_env)

# Route every DNS query through the resolvers chosen in DNS_RESOLVERS
configure_from_env()

from email_checker.advisor import generate_rollout_plan
from email_checker.audit import log_audit_event
from email_checker.auth import require_api_key
from email_checker.blacklist_analyzer import analyze_blacklists
from email_checker.store import SharedCache
from email_checker.dkim_analyzer import analyze_dkim
from email_checker.dmarc_analyzer import analyze_dmarc
from email_checker.domain_limiter import domain_limiter
from email_checker.domains import registrable_domain
from email_checker.errors import DNSLookupError, DomainValidationError
from email_checker.generator import generate_records
from email_checker import accounts, dns_host, history, logos, monitor, oauth, turnstile, usage
from email_checker import metrics
from email_checker.mx_analyzer import analyze_mx
# Rate limiting
from email_checker.rate_limiter import get_client_ip, limiter
# Scoring
from email_checker.scoring import ACTIVE_CHECKS, HEALTH_CHECKS, calculate_overall_score
# Analyzers
from email_checker.spf_analyzer import analyze_spf
# Validators and errors
from email_checker.validators import sanitize_selector, validate_domain, validate_domain_safe
from functools import wraps
from html import escape

from flask import Flask, jsonify, redirect, request, send_from_directory

# Configure logging (LOG_FORMAT=json for log aggregators)
class _JsonFormatter(logging.Formatter):
    def format(self, record):
        return json.dumps(
            {
                "ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S%z"),
                "level": record.levelname,
                "logger": record.name,
                "msg": record.getMessage(),
            }
        )


_handler = logging.StreamHandler()
_handler.setFormatter(
    _JsonFormatter()
    if os.getenv("LOG_FORMAT", "").lower() == "json"
    else logging.Formatter("%(asctime)s - %(name)s - %(levelname)s - %(message)s")
)
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO").upper(), handlers=[_handler])
logger = logging.getLogger(__name__)

FRONTEND_DIST = Path(__file__).resolve().parent / "frontend" / "dist"

app = Flask(__name__, static_folder=None)

# Behind a load balancer the socket peer is the proxy, so every visitor would
# share one rate-limit bucket. Trust X-Forwarded-For from exactly this many
# proxies (0 = direct, the safe default: the header can be forged).
_trusted_proxies = int(os.getenv("TRUSTED_PROXY_COUNT", "0"))
if _trusted_proxies > 0:
    from werkzeug.middleware.proxy_fix import ProxyFix

    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=_trusted_proxies, x_proto=_trusted_proxies)
# No sessions are used, but never fall back to a guessable constant
app.secret_key = os.getenv("SECRET_KEY") or secrets.token_hex(32)
app.config["MAX_CONTENT_LENGTH"] = 1024 * 1024  # 1 MB request bodies

# Initialize rate limiter
limiter.init_app(app)

# Separate pool for benchmark fan-out so it never starves request analyzers
benchmark_executor = ThreadPoolExecutor(max_workers=6)

# Full assessments are reused for 5 minutes (same as the DNS cache TTL), so
# navigating between Compare, Benchmark and Results doesn't re-query DNS.
assessment_cache = SharedCache("scan", ttl=300, capacity=500)

MAX_EMAIL_BYTES = 256 * 1024
SCAN_DEADLINE = float(os.getenv("SCAN_DEADLINE", "20"))


# ============================================
# SECURITY HEADERS
# ============================================


# Browser origins allowed to call /api cross-origin, e.g. the mobile app's
# web preview in development (http://localhost:8081). Native apps don't need
# CORS. Empty (the default) = same-origin only.
CORS_ORIGINS = {o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()}


@app.after_request
def add_cors_headers(response):
    origin = request.headers.get("Origin")
    if origin and origin in CORS_ORIGINS and request.path.startswith("/api/"):
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, DELETE, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        response.headers["Access-Control-Max-Age"] = "600"
        response.headers.add("Vary", "Origin")
    return response


@app.after_request
def count_usage(response):
    # Anonymous daily counters for successful key actions (email_checker/usage.py)
    event = usage.ENDPOINT_EVENTS.get(request.endpoint or "")
    if event and response.status_code < 300:
        usage.count(event)
    return response


@app.after_request
def add_security_headers(response):
    """Add security headers to all responses."""
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
    # Domain icons are public images the app shows from another origin (its web build)
    response.headers["Cross-Origin-Resource-Policy"] = "cross-origin" if request.path.startswith("/api/logo/") else "same-origin"
    # With Turnstile on, its script and challenge iframe come from challenges.cloudflare.com
    cf = " https://challenges.cloudflare.com" if turnstile.enabled() else ""
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        f"script-src 'self'{cf}; "
        f"frame-src 'self'{cf}; "
        "style-src 'self' 'unsafe-inline'; "
        "font-src 'self' data:; "
        "img-src 'self' data:; "
        "connect-src 'self'; "
        "object-src 'none'; "
        "base-uri 'self'; "
        "form-action 'self'; "
        "frame-ancestors 'none'"
    )
    if request.is_secure:
        response.headers["Strict-Transport-Security"] = (
            "max-age=31536000; includeSubDomains"
        )
    return response


# ============================================
# ASYNC ANALYZER RUNNER
# ============================================


async def _run_in_thread(pool, func, *args):
    """Run a synchronous function in a thread pool."""
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(pool, func, *args)


async def _run_all_analyzers(domain: str, dkim_selectors: list = None) -> dict:
    """Run the active analyzers concurrently, retrying once any check that failed."""
    runners = {
        "spf": lambda: analyze_spf(domain),
        "dkim": lambda: analyze_dkim(domain, extra_selectors=dkim_selectors),
        "dmarc": lambda: analyze_dmarc(domain),
        "mx": lambda: analyze_mx(domain),
        "blacklist": lambda: analyze_blacklists(domain),
    }
    runners = {k: runners[k] for k in ACTIVE_CHECKS + HEALTH_CHECKS}
    started = time.monotonic()
    # Fresh threads per scan: an analyzer that blows the deadline keeps its
    # thread until its own I/O times out, and in a shared pool a few slow
    # (or hostile) domains would starve every other scan.
    pool = ThreadPoolExecutor(max_workers=len(runners))
    try:
        return await _scan_with(pool, runners, domain, started)
    finally:
        pool.shutdown(wait=False, cancel_futures=True)


async def _scan_with(pool, runners: dict, domain: str, started: float) -> dict:
    tasks = {name: asyncio.create_task(_run_in_thread(pool, run)) for name, run in runners.items()}

    # One slow analyzer (a DNS server that drops packets) must not hold
    # the whole report hostage
    await asyncio.wait(tasks.values(), timeout=SCAN_DEADLINE)
    results = {name: _task_result(name, task, domain) for name, task in tasks.items()}

    # Retry checks that errored (not ones that ran out the clock). By now the
    # resolver layer has sidelined whichever DNS server failed, so a second
    # pass usually lands instead of scoring the check as unknown.
    retry = [n for n, r in results.items() if r["analysis"].get("error") and not r["analysis"].get("timed_out")]
    remaining = SCAN_DEADLINE - (time.monotonic() - started)
    if retry and remaining > 1:
        again = {name: asyncio.create_task(_run_in_thread(pool, runners[name])) for name in retry}
        await asyncio.wait(again.values(), timeout=remaining)
        for name, task in again.items():
            second = _task_result(name, task, domain)
            if not second["analysis"].get("error"):
                results[name] = second
    return results


def _task_result(name: str, task, domain: str) -> dict:
    if not task.done():
        task.cancel()
        metrics.inc("mailguard_analyzer_timeouts_total", analyzer=name)
        logger.warning(f"{name} analyzer missed the {SCAN_DEADLINE}s deadline for {domain}")
        return _failed_result(f"Timed out after {SCAN_DEADLINE:g}s", timeout=True)
    try:
        result = task.result()
    except Exception as e:
        logger.error(f"{name} analyzer failed for {domain}: {e}")
        return _failed_result(str(e))
    result.setdefault("analysis", {})
    return result


def _failed_result(message: str, timeout: bool = False) -> dict:
    """Placeholder for an analyzer that errored: scored as unknown, clearly flagged."""
    return {
        "exists": False,
        "raw_record": "",
        "analysis": {"error": message, "timed_out": timeout},
        "issues": [
            {
                "type": "analyzer_unavailable",
                "severity": "low",
                "description": f"This check couldn't complete ({message}). Rescan to retry.",
            }
        ],
        "score": 0,
        "max_score": 0,
    }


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
        "weak_policy": "Move to p=reject",
        "too_many_void_lookups": "Remove include:/a/mx terms that point at names with no DNS records",
        "include_without_spf": "Remove the include (or fix the target); an include of a domain without SPF is a PermError",
        "include_invalid_spf": "Fix the included record (or remove the include); a syntax error there is a PermError for you too",
        "psd_policy_only": "Publish your own _dmarc record (start with p=none and a rua= you read), then move to p=reject",
        "single_mx": "Add a second MX host at a higher preference value",
        "unauthorized_external_rua": "Ask the report provider to publish <yourdomain>._report._dmarc.<their domain> TXT \"v=DMARC1\"",
        "only_revoked_dkim": "Enter your active DKIM selector (s= in a sent message's DKIM-Signature) to verify it",
        "dkim_selector_unknown": "Enter your DKIM selector (s= in a sent message's DKIM-Signature) to verify it",
        "blacklisted": "Request removal from blacklist",
    }
    return fixes.get(issue.get("type", ""), "Review this issue per RFC standards.")


def _get_effort(issue_type: str) -> str:
    """Estimate effort."""
    easy = {"softfail_all", "no_reporting", "testing_mode", "weak_policy"}
    medium = {"no_spf_record", "no_dkim_record", "no_dmarc_record", "single_mx"}
    return (
        "easy" if issue_type in easy else "medium" if issue_type in medium else "hard"
    )


MAX_CUSTOM_SELECTORS = 5


def parse_selectors(raw) -> list:
    """Accept a list or comma-separated string; sanitize, dedupe, cap at 5."""
    if isinstance(raw, str):
        raw = raw.split(",")
    if not isinstance(raw, list):
        return []
    cleaned = []
    for item in raw:
        sel = sanitize_selector(str(item)).strip(".").lower()
        if sel and ".." not in sel and sel not in cleaned:
            cleaned.append(sel)
    return cleaned[:MAX_CUSTOM_SELECTORS]


def _assess(domain: str, selectors: list = None) -> dict:
    """Run every analyzer for an already-validated domain and build the report."""
    start_time = time.time()
    results = asyncio.run(_run_all_analyzers(domain, selectors or None))
    analysis_time = round(time.time() - start_time, 2)

    # If even SPF, DMARC and MX got no answer, DNS itself is down for us:
    # report that rather than grading the domain on nothing
    if all(results[k]["analysis"].get("error") for k in ("spf", "dmarc", "mx")):
        raise DNSLookupError(f"DNS lookups for {domain} didn't answer. Please try again in a minute.")

    report = build_report(domain, results, analysis_time)
    report["dns_host"] = dns_host.detect(domain)  # where the fixes get published: provider-specific steps
    try:
        history.record(report)
    except Exception as e:  # history is a nice-to-have; never fail the scan over it
        logger.warning(f"Could not record scan history for {domain}: {e}")
    return report


def build_report(domain: str, results: dict, analysis_time: float = 0.0) -> dict:
    """Score analyzer results and assemble the report (no network)."""
    overall = calculate_overall_score(
        spf_result=results.get("spf"),
        dkim_result=results.get("dkim"),
        dmarc_result=results.get("dmarc"),
        mx_result=results.get("mx"),
        blacklist_result=results.get("blacklist"),
    )

    recommendations = _build_recommendations(_collect_all_issues(results))

    severity_counts = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    for rec in recommendations:
        if rec["severity"] in severity_counts:
            severity_counts[rec["severity"]] += 1

    return {
        "domain": domain,
        "analysis_time": analysis_time,
        "scanned_at": int(time.time()),
        "results": results,
        "overall": overall,
        "recommendations": recommendations,
        "rollout_plan": generate_rollout_plan(results.get("dmarc", {})),
        "severity_counts": severity_counts,
        "resolver": active_resolver_info(),
        "generated_records": generate_records(domain, results),
    }


class DomainRateLimited(Exception):
    """Raised when a domain has been scanned too often recently."""


def get_assessment(domain: str, fresh: bool = False, selectors: list = None) -> dict:
    """Return a cached assessment, or run a new one (subject to the domain limiter)."""
    selectors = selectors or []
    key = f"{domain}|{','.join(sorted(selectors))}"
    if not fresh:
        cached = assessment_cache.get(key)
        metrics.inc("mailguard_cache_total", result="hit" if cached is not None else "miss")
        if cached is not None:
            return {**cached, "cached": True}

    if not domain_limiter.allow(domain):
        raise DomainRateLimited(
            f"'{domain}' has been analyzed too many times. Please wait 5 minutes."
        )

    try:
        with metrics.timed("mailguard_scan_seconds"):
            report = _assess(domain, selectors)
        metrics.inc("mailguard_scans_total", outcome="ok")
    except Exception:
        metrics.inc("mailguard_scans_total", outcome="error")
        raise
    report["dkim_selectors"] = selectors
    # A partial scan (a check failed twice) isn't cached, so a rescan retries it
    if not report["overall"].get("incomplete"):
        assessment_cache.set(key, report)
    return {**report, "cached": False}


def _json_error(message: str, status: int):
    return jsonify({"error": message}), status


def require_turnstile(view):
    """
    Cloudflare Turnstile bot check on browser requests, on only when TURNSTILE_SECRET is set.

    The token comes from the X-Turnstile-Token header, a JSON "turnstile" field
    or the widget's own cf-turnstile-response form field.

    Who is checked: requests from a web page (browsers always send Sec-Fetch-Site
    or Origin on these POSTs). Requests with a valid account bearer token (the
    app's sign-in) and non-browser clients (the native mobile app, signed in or
    not, which can't run the widget) are not. Trade-off: a script that simply
    omits those headers skips the check too, so for anonymous non-browser
    clients the per-IP and per-domain rate limits remain the protection; what
    Turnstile adds is stopping automated browsers driving the website itself.
    """

    @wraps(view)
    def wrapped(*args, **kwargs):
        from_browser = bool(request.headers.get("Sec-Fetch-Site") or request.headers.get("Origin"))
        if not turnstile.enabled() or not from_browser or (_bearer() and accounts.user_for(_bearer())):
            return view(*args, **kwargs)
        payload = request.get_json(silent=True) if request.is_json else None
        token = (
            request.headers.get("X-Turnstile-Token")
            or (payload.get("turnstile") if isinstance(payload, dict) else None)
            or request.form.get("cf-turnstile-response")
            or ""
        )
        if not turnstile.verify(str(token), get_client_ip()):
            return _json_error("The bot check failed or expired. Reload the page and try again.", 403)
        return view(*args, **kwargs)

    return wrapped


# ============================================
# API ROUTES
# ============================================


@app.route("/api/scan", methods=["POST"])
@limiter.limit("20 per minute")
@require_turnstile
def api_scan():
    """Full domain assessment used by the web frontend."""
    payload = request.get_json(silent=True) or {}
    domain = str(payload.get("domain", "")).strip()
    fresh = bool(payload.get("fresh", False))
    selectors = parse_selectors(payload.get("selectors", []))

    log_audit_event(
        ip=get_client_ip(),
        method=request.method,
        path=request.path,
        event="analysis_request",
        # repr() escapes newlines/control characters: no forged log lines
        details=f"domain={domain[:255]!r}",
    )

    if not domain:
        return _json_error("Please enter a domain.", 400)

    try:
        domain = validate_domain_safe(domain)
        return jsonify(get_assessment(domain, fresh=fresh, selectors=selectors))
    except DomainValidationError as e:
        return _json_error(str(e), 400)
    except DomainRateLimited as e:
        return _json_error(str(e), 429)
    except DNSLookupError as e:
        return _json_error(str(e), 503)
    except Exception as e:
        logger.exception(f"Unexpected error scanning {domain}: {e}")
        return _json_error("Analysis failed. Please try again.", 500)


@app.route("/api/history/<domain>")
@limiter.limit("30 per minute")
def api_history(domain):
    """Score history for a domain (newest first), for trend charts."""
    try:
        domain = validate_domain_safe(domain)
    except DomainValidationError as e:
        return _json_error(str(e), 400)
    return jsonify({"domain": domain, "scans": history.recent(domain)})


@app.route("/api/check/<domain>")
@limiter.limit("10 per minute")
@require_api_key
def api_check(domain):
    """Authenticated programmatic access (X-API-Key / X-API-Secret)."""
    try:
        domain = validate_domain_safe(domain)
        selectors = parse_selectors(request.args.get("selector", ""))
        return jsonify(get_assessment(domain, selectors=selectors))
    except DomainValidationError as e:
        return _json_error(str(e), 400)
    except DomainRateLimited as e:
        return _json_error(str(e), 429)
    except DNSLookupError as e:
        return _json_error(str(e), 503)
    except Exception as e:
        logger.exception(f"Unexpected error scanning {domain}: {e}")
        return _json_error("Analysis failed. Please try again.", 500)


@app.route("/api/analyze-email", methods=["POST"])
@limiter.limit("20 per minute")
@require_turnstile
def api_analyze_email():
    """Rule-based triage of a pasted raw message. Nothing is stored."""
    from email_checker.email_analyzer import analyze_email

    payload = request.get_json(silent=True) or {}
    raw_email = str(payload.get("raw_email", ""))

    if len(raw_email.strip()) < 10:
        return _json_error("Please paste a valid raw email.", 400)
    if len(raw_email.encode(errors="replace")) > MAX_EMAIL_BYTES:
        return _json_error("Message is larger than 256 KB. Paste headers only.", 413)

    start = time.time()
    result = analyze_email(raw_email)
    if "error" in result:
        return _json_error(f"Could not parse message: {result['error']}", 400)
    result["latency_ms"] = round((time.time() - start) * 1000)
    metrics.inc("mailguard_messages_total", verdict=result["verdict"])
    return jsonify(result)


@app.route("/api/dmarc-report", methods=["POST"])
@limiter.limit("20 per minute")
@require_turnstile
def api_dmarc_report():
    """Summarize an uploaded DMARC aggregate report. Read in memory, never stored or logged."""
    from email_checker.dmarc_reports import ReportError, own_host, summarize_report

    upload = request.files.get("file")
    if upload is None or not upload.filename:
        return _json_error("Choose a DMARC aggregate report to upload.", 400)
    if not upload.filename.lower().endswith((".xml", ".gz", ".zip")):
        return _json_error("Upload a .xml, .xml.gz or .zip DMARC aggregate report.", 400)
    try:
        return jsonify(summarize_report(upload.read(), upload.filename, is_own=own_host))
    except ReportError as e:
        return _json_error(str(e), 400)


# Benchmark results are shared by all visitors (and workers, with Redis) and
# refreshed every 6 hours.
_benchmark_lock = threading.Lock()
BENCHMARK_TTL = 6 * 60 * 60
benchmark_cache = SharedCache("benchmark", ttl=BENCHMARK_TTL, capacity=2)


def _benchmark_row(domain: str) -> dict:
    report = _assess(domain)
    report["dkim_selectors"] = []
    assessment_cache.set(f"{domain}|", report)
    r = report["results"]
    spf_a = r["spf"].get("analysis", {})
    return {
        "domain": domain,
        "score": report["overall"]["overall_score"],
        "grade": report["overall"]["grade"],
        "components": {
            k: v["percentage"] for k, v in report["overall"]["components"].items()
        },
        "spf_exists": r["spf"].get("exists", False),
        "spf_lookups": spf_a.get("lookup_count"),
        "spf_limit": spf_a.get("lookup_limit", 10),
        "dmarc_exists": r["dmarc"].get("exists", False),
        "dmarc_policy": r["dmarc"].get("analysis", {}).get("policy")
        if r["dmarc"].get("exists")
        else None,
        "dkim_exists": r["dkim"].get("exists", False),
        "dkim_key_bits": r["dkim"].get("analysis", {}).get("best_key_length"),
        "severity_counts": report["severity_counts"],
        "top_issue": report["recommendations"][0]["description"]
        if report["recommendations"]
        else None,
    }


def _run_benchmark() -> dict:
    from email_checker.real_world_benchmark import TOP_DOMAINS

    start = time.time()
    rows = []
    for row in benchmark_executor.map(_safe_benchmark_row, TOP_DOMAINS):
        if row is not None:
            rows.append(row)
    rows.sort(key=lambda x: x["score"], reverse=True)
    return {
        "generated_at": int(time.time()),
        "elapsed_seconds": round(time.time() - start, 2),
        "domains": rows,
    }


def _safe_benchmark_row(domain: str):
    try:
        return _benchmark_row(domain)
    except Exception as e:
        logger.error(f"Benchmark failed for {domain}: {e}")
        return None


# The last good copy, served instantly while a refresh runs. Kept in the shared cache (Redis when
# configured) for a month, so a restart, a new worker or a free-tier wake-up still has it.
BENCHMARK_KEEP = 30 * 24 * 60 * 60


def _build_benchmark():
    try:
        data = _run_benchmark()
        benchmark_cache.set("latest", data)
        benchmark_cache.set("last", data, ttl=BENCHMARK_KEEP)
    finally:
        _benchmark_lock.release()


@app.route("/api/benchmark")
@limiter.limit("30 per minute")
def api_benchmark():
    """Live benchmark of well-known domains (cached for 6 hours, rebuilt in the background)."""
    data = benchmark_cache.get("latest")
    if data is not None:
        return jsonify(data)
    if os.getenv("VERCEL"):
        # Serverless: the process is frozen once a response is sent, so a background
        # build never finishes. Build inside the request; concurrent visitors wait for it.
        with _benchmark_lock:
            data = benchmark_cache.get("latest")
            if data is None:
                data = _run_benchmark()
                benchmark_cache.set("latest", data)
                benchmark_cache.set("last", data, ttl=BENCHMARK_KEEP)
        return jsonify(data)
    # One background build at a time; requests never wait the ~80s it takes
    if _benchmark_lock.acquire(blocking=False):
        try:
            threading.Thread(target=_build_benchmark, daemon=True).start()
        except BaseException:
            _benchmark_lock.release()
            raise
    last = benchmark_cache.get("last")
    if last is not None:
        return jsonify(last)
    # Only the very first build ever gets here; the website retries by itself
    return (*_json_error("The benchmark is being built. It will appear in about a minute.", 503), {"Retry-After": "15"})


# Records the propagation check may look up, relative to the domain
# name template, type, and (for TXT) the prefix that identifies the record
PROPAGATION_RECORDS = {
    "spf": ("{d}", "TXT", "v=spf1"),
    "dmarc": ("_dmarc.{d}", "TXT", "v=dmarc1"),
    "mx": ("{d}", "MX", None),
    "dkim": ("{s}._domainkey.{d}", "TXT", None),
    "ns": ("{d}", "NS", None),
    "a": ("{d}", "A", None),
}


@app.route("/api/propagation")
@limiter.limit("20 per minute")
def api_propagation():
    """Live lookup of one record across public resolvers and the authoritative server."""
    domain = request.args.get("domain", "").strip()
    record = request.args.get("record", "spf").lower()
    if record not in PROPAGATION_RECORDS:
        return _json_error(f"record must be one of: {', '.join(PROPAGATION_RECORDS)}", 400)
    try:
        domain = validate_domain_safe(domain)
    except DomainValidationError as e:
        return _json_error(str(e), 400)

    selector = ""
    if record == "dkim":
        picked = parse_selectors(request.args.get("selector", ""))
        if not picked:
            return _json_error("A DKIM selector is required for record=dkim.", 400)
        selector = picked[0]

    template, rtype, prefix = PROPAGATION_RECORDS[record]
    name = template.format(d=domain, s=selector)
    try:
        result = check_propagation(name, rtype, zone=registrable_domain(domain), prefix=prefix)
    except Exception as e:
        logger.exception(f"Propagation check failed for {name}: {e}")
        return _json_error("Propagation check failed. Please try again.", 500)
    result["record"] = record
    return jsonify(result)


# ============================================
# MONITORING
# ============================================


def _monitor_assess(domain: str) -> dict:
    """Scheduled checks are trusted, so they skip the per-domain limiter."""
    report = _assess(domain)
    report["dkim_selectors"] = []
    assessment_cache.set(f"{domain}|", report)
    return report


@app.route("/api/monitor", methods=["POST"])
@limiter.limit("5 per minute; 30 per day")
def api_monitor_subscribe():
    payload = request.get_json(silent=True) or {}
    try:
        domain = validate_domain_safe(str(payload.get("domain", "")))
        monitor.subscribe(domain, str(payload.get("email", "")))
    except (DomainValidationError, monitor.MonitorError) as e:
        return _json_error(str(e), 400)
    # Same response whether or not the address was already subscribed
    return jsonify({"status": "pending", "message": "Check your inbox for a confirmation link."})


@app.route("/api/monitor/<token>", methods=["GET"])
@limiter.limit("30 per minute")
def api_monitor_status(token):
    try:
        return jsonify(monitor.status(token))
    except monitor.MonitorError as e:
        return _json_error(str(e), 404)


@app.route("/api/monitor/<token>/confirm", methods=["POST"])
@limiter.limit("10 per minute")
def api_monitor_confirm(token):
    try:
        info = monitor.confirm(token)
        if not info["events"]:
            # Take the baseline snapshot right away so the page isn't empty
            with monitor.connect() as conn:
                row = monitor._row(conn, token)
                if monitor._claim(conn, row, int(time.time())):
                    monitor.check_watch(conn, row, lambda d: get_assessment(d), int(time.time()))
            info = monitor.status(token)
        return jsonify(info)
    except monitor.MonitorError as e:
        return _json_error(str(e), 404)
    except DomainRateLimited as e:
        return _json_error(str(e), 429)


@app.route("/api/monitor/<token>", methods=["DELETE"])
@limiter.limit("10 per minute")
def api_monitor_delete(token):
    try:
        monitor.unsubscribe(token)
        return jsonify({"status": "removed"})
    except monitor.MonitorError as e:
        return _json_error(str(e), 404)


# ============================================
# Hosted DMARC reports: an inbox per domain, opened by an emailed private link
# ============================================


def _report_inbox(token):
    from email_checker import report_store
    inbox = report_store.inbox_for_token(token)
    if inbox is None:
        raise LookupError("This report inbox link is invalid or the inbox was deleted.")
    return inbox


@app.route("/api/report-inboxes", methods=["POST"])
@limiter.limit("5 per minute; 20 per day")
def api_report_inbox_create():
    from email_checker import report_store
    payload = request.get_json(silent=True) or {}
    try:
        domain = validate_domain_safe(str(payload.get("domain", "")))
        report_store.sign_up(domain, str(payload.get("email", "")))
    except (DomainValidationError, report_store.InboxError) as e:
        return _json_error(str(e), 400)
    return jsonify({"status": "pending", "message": "Check your inbox for the private link to your report inbox."}), 201


@app.route("/api/report-inboxes/<token>", methods=["GET"])
@limiter.limit("30 per minute")
def api_report_inbox(token):
    from email_checker import report_store
    from email_checker.dmarc_analyzer import find_dmarc_records
    from email_checker.report_verdict import verdict
    try:
        inbox = _report_inbox(token)
    except LookupError as e:
        return _json_error(str(e), 404)
    if not inbox["confirmed"]:
        report_store.confirm(inbox)  # opening the emailed link proves the address
    addr = report_store.address(inbox["tag"])
    try:
        records, at = find_dmarc_records(inbox["domain"])
        current = records[0] if records and at == inbox["domain"] else None
    except Exception:
        current = None  # DNS hiccup: still show the inbox
    return jsonify({
        "domain": inbox["domain"], "address": addr, "created_at": inbox["created_at"],
        "dmarc_record": current, "suggested_record": report_store.suggested_record(current, addr),
        "receiving": current is not None and addr.lower() in current.lower(),
        "verdict": verdict(inbox["id"]),
    })


@app.route("/api/report-inboxes/<token>/reports", methods=["POST"])
@limiter.limit("20 per minute; 300 per day")
def api_report_inbox_upload(token):
    from email_checker import report_store
    from email_checker.dmarc_reports import ReportError
    try:
        inbox = _report_inbox(token)
    except LookupError as e:
        return _json_error(str(e), 404)
    upload = request.files.get("file")
    if upload is None or not upload.filename:
        return _json_error("Choose a DMARC aggregate report to upload.", 400)
    if not upload.filename.lower().endswith((".xml", ".gz", ".zip")):
        return _json_error("Upload a .xml, .xml.gz or .zip DMARC aggregate report.", 400)
    try:
        saved = report_store.store_report(inbox, upload.read(), upload.filename)
    except ReportError as e:
        return _json_error(str(e), 400)
    if saved["stored"]:
        from email_checker.report_alerts import after_report
        after_report(inbox, saved["summary"])
    return jsonify({"stored": saved["stored"], "duplicate": saved["duplicate"]}), 201 if saved["stored"] else 200


@app.route("/api/inbound/dmarc", methods=["POST"])
@limiter.limit("600 per minute")
def api_inbound_dmarc():
    """Emailed DMARC reports, handed over by the Cloudflare Email Worker (cloudflare/dmarc-inbound-worker.js).

    Authorization: Bearer $INBOUND_TOKEN, X-Recipient: the address it was sent to, body: the raw email.
    Always 200 for mail we take or drop (so the worker never retries junk); 401 / 503 otherwise.
    """
    from email_checker import report_store
    token = os.getenv("INBOUND_TOKEN", "")
    supplied = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
    if not token:
        return _json_error("Inbound reports aren't set up on this server.", 503)
    if not hmac.compare_digest(supplied, token):
        return _json_error("Unauthorized", 401)
    result = report_store.receive_email(request.headers.get("X-Recipient", ""), request.get_data())
    logger.info(f"inbound dmarc: inbox={result['inbox']} stored={result['stored']} dup={result['duplicates']} rejected={result['rejected']}")
    return jsonify(result)


@app.route("/api/report-inboxes/<token>", methods=["DELETE"])
@limiter.limit("10 per minute")
def api_report_inbox_delete(token):
    from email_checker import report_store
    try:
        report_store.delete_inbox(_report_inbox(token))
    except LookupError as e:
        return _json_error(str(e), 404)
    return jsonify({"status": "removed"})


# Domain icons for the app's lists; misses are cached too so a site without one isn't refetched
# ponytail: in-process/Redis cache of up to 300 icons (<=100 KB each); move to object storage if it grows
logo_cache = SharedCache("logo", ttl=24 * 3600, capacity=300)


@app.route("/api/logo/<domain>")
@limiter.limit("120 per minute")
def api_logo(domain):
    try:
        domain = validate_domain(domain)
    except DomainValidationError:
        return _json_error("Invalid domain.", 400)
    cached = logo_cache.get(domain)
    if cached is None:
        found = logos.find_logo(domain)
        cached = {"mime": found[1], "data": base64.b64encode(found[0]).decode()} if found else {"mime": None}
        logo_cache.set(domain, cached)
    if not cached["mime"]:
        resp = _json_error("No icon found.", 404)[0]
        resp.status_code = 404
        resp.headers["Cache-Control"] = "public, max-age=86400"
        return resp
    resp = app.response_class(base64.b64decode(cached["data"]), mimetype=cached["mime"])
    resp.headers["Cache-Control"] = "public, max-age=86400"
    return resp


# ============================================
# Accounts (mobile app): bearer-token sessions, synced scan history
# ============================================


def _bearer() -> str:
    auth = request.headers.get("Authorization", "")
    return auth[7:].strip() if auth.startswith("Bearer ") else ""


def _signed_in():
    """The signed-in user, or None; routes return 401 when it is None."""
    return accounts.user_for(_bearer())


@app.route("/api/auth/signup", methods=["POST"])
@limiter.limit("5 per minute; 20 per day")
def api_signup():
    payload = request.get_json(silent=True) or {}
    try:
        return jsonify(accounts.sign_up(str(payload.get("email", "")), str(payload.get("password", "")))), 201
    except accounts.AccountError as e:
        return _json_error(str(e), 400)


@app.route("/api/auth/login", methods=["POST"])
@limiter.limit("10 per minute; 100 per day")
def api_login():
    payload = request.get_json(silent=True) or {}
    try:
        return jsonify(accounts.sign_in(str(payload.get("email", "")), str(payload.get("password", ""))))
    except accounts.AccountError as e:
        return _json_error(str(e), 401)


@app.route("/api/auth/providers")
def api_auth_providers():
    return jsonify({"providers": oauth.enabled()})


def _to_app(app_redirect: str, **params):
    from urllib.parse import urlencode
    return redirect(f"{app_redirect}{'&' if '?' in app_redirect else '?'}{urlencode(params)}")


@app.route("/api/auth/oauth/<provider>/start")
@limiter.limit("20 per minute")
def api_oauth_start(provider):
    app_redirect, challenge = request.args.get("redirect", ""), request.args.get("challenge", "")
    if provider not in oauth.PROVIDERS or provider not in oauth.enabled():
        return _json_error("This sign-in option isn't set up on this server.", 404)
    if not oauth.redirect_allowed(app_redirect) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", challenge):
        return _json_error("Invalid sign-in request.", 400)
    state = secrets.token_urlsafe(32)
    accounts.put_pending(state, {"provider": provider, "redirect": app_redirect, "challenge": challenge}, ttl=600)
    return redirect(oauth.authorize_url(provider, state))


@app.route("/api/auth/oauth/<provider>/callback")
@limiter.limit("20 per minute")
def api_oauth_callback(provider):
    pending = accounts.take_pending(request.args.get("state", ""))
    if not pending or pending["provider"] != provider:
        return _json_error("This sign-in link has expired. Start again from the app.", 400)
    if request.args.get("error") or not request.args.get("code"):
        return _to_app(pending["redirect"], error="Sign-in was cancelled.")
    try:
        subject, email = oauth.exchange(provider, request.args["code"])
        user_id = accounts.user_for_identity(provider, subject, email)
    except (oauth.OAuthError, accounts.AccountError) as e:
        return _to_app(pending["redirect"], error=str(e))
    code = secrets.token_urlsafe(32)
    # Only the user id waits here; the session is created at /finish, so an abandoned hand-off
    # never leaves a live session token in the database (audit L3)
    accounts.put_pending(code, {"user_id": user_id, "challenge": pending["challenge"]}, ttl=120)
    return _to_app(pending["redirect"], code=code)


@app.route("/api/auth/oauth/finish", methods=["POST"])
@limiter.limit("20 per minute")
def api_oauth_finish():
    payload = request.get_json(silent=True) or {}
    pending = accounts.take_pending(str(payload.get("code", "")))
    if not pending or not oauth.pkce_matches(str(payload.get("verifier", "")), pending["challenge"]):
        return _json_error("Sign-in expired. Please try again.", 401)
    return jsonify(accounts.start_session(pending["user_id"]))


@app.route("/api/auth/apple", methods=["POST"])
@limiter.limit("20 per minute")
def api_auth_apple():
    if "apple" not in oauth.enabled():
        return _json_error("Sign in with Apple isn't set up on this server.", 404)
    token = str((request.get_json(silent=True) or {}).get("identity_token", ""))
    try:
        subject, email = oauth.verify_apple(token)
        return jsonify(accounts.sign_in_with("apple", subject, email))
    except (oauth.OAuthError, accounts.AccountError) as e:
        return _json_error(str(e), 401)


@app.route("/api/auth/logout", methods=["POST"])
def api_logout():
    accounts.sign_out(_bearer())
    return jsonify({"status": "signed_out"})


@app.route("/api/auth/me", methods=["GET", "PATCH", "DELETE"])
@limiter.limit("60 per minute")
def api_me():
    user = _signed_in()
    if not user:
        return _json_error("Sign in again.", 401)
    if request.method == "DELETE":
        accounts.delete_account(user["id"])
        return jsonify({"status": "deleted"})
    if request.method == "PATCH":
        try:
            return jsonify({"user": accounts.set_name(user["id"], str((request.get_json(silent=True) or {}).get("name", "")))})
        except accounts.AccountError as e:
            return _json_error(str(e), 400)
    return jsonify({"user": {k: v for k, v in user.items() if k != "id"}})


@app.route("/api/auth/password", methods=["POST"])
@limiter.limit("5 per minute; 20 per day")
def api_change_password():
    user = _signed_in()
    if not user:
        return _json_error("Sign in again.", 401)
    p = request.get_json(silent=True) or {}
    try:
        return jsonify({"user": accounts.change_password(user["id"], _bearer(), str(p.get("current", "")), str(p.get("new", "")))})
    except accounts.AccountError as e:
        return _json_error(str(e), 400)


@app.route("/api/auth/forgot", methods=["POST"])
@limiter.limit("5 per minute; 20 per day")
def api_forgot():
    accounts.request_reset(str((request.get_json(silent=True) or {}).get("email", "")))
    # Same answer whether or not the address has an account
    return jsonify({"status": "sent", "message": "If that email has an account, a reset code is on its way."})


@app.route("/api/auth/reset", methods=["POST"])
@limiter.limit("10 per minute; 50 per day")
def api_reset():
    p = request.get_json(silent=True) or {}
    try:
        return jsonify(accounts.reset_password(str(p.get("email", "")), str(p.get("code", "")), str(p.get("password", "")), source=get_client_ip()))
    except accounts.AccountError as e:
        return _json_error(str(e), 400)


@app.route("/api/auth/verify/send", methods=["POST"])
@limiter.limit("3 per minute; 20 per day")
def api_verify_send():
    user = _signed_in()
    if not user:
        return _json_error("Sign in again.", 401)
    if not user["verified"]:
        accounts.send_code(user["email"], "verify")
    return jsonify({"status": "sent"})


@app.route("/api/auth/verify", methods=["POST"])
@limiter.limit("10 per minute")
def api_verify():
    user = _signed_in()
    if not user:
        return _json_error("Sign in again.", 401)
    try:
        return jsonify({"user": accounts.verify_email(user, str((request.get_json(silent=True) or {}).get("code", "")))})
    except accounts.AccountError as e:
        return _json_error(str(e), 400)


@app.route("/api/me/scans", methods=["GET", "POST"])
@limiter.limit("60 per minute")
def api_my_scans():
    user = _signed_in()
    if not user:
        return _json_error("Sign in again.", 401)
    if request.method == "GET":
        return jsonify({"scans": accounts.saved(user["id"])})
    payload = request.get_json(silent=True) or {}
    try:
        domain = validate_domain(str(payload.get("domain", "")))
        score, at = int(payload.get("score")), int(payload.get("scanned_at"))
        grade = str(payload.get("grade", ""))
    except (DomainValidationError, TypeError, ValueError):
        return _json_error("Invalid scan.", 400)
    if not 0 <= score <= 100 or grade not in {"A", "B", "C", "D", "F"}:
        return _json_error("Invalid scan.", 400)
    accounts.save(user["id"], domain, score, grade, at)
    return jsonify({"status": "saved"})


@app.route("/api/me/scans/<domain>", methods=["DELETE"])
@limiter.limit("60 per minute")
def api_forget_scan(domain):
    user = _signed_in()
    if not user:
        return _json_error("Sign in again.", 401)
    accounts.forget(user["id"], domain.lower())
    return jsonify({"status": "removed"})


@app.cli.command("monitor-run")
def monitor_run_command():
    """Check every due watched domain and email changes. Run from cron."""
    results = monitor.run_due(_monitor_assess)
    for r in results:
        print(f"{r['domain']}: {r['status']}")
    print(f"{len(results)} domain(s) checked")


@app.route("/api/metrics")
@limiter.exempt
def api_metrics():
    """Prometheus metrics. Requires 'Authorization: Bearer $METRICS_TOKEN' when set."""
    token = os.getenv("METRICS_TOKEN", "")
    if token:
        supplied = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
        if not hmac.compare_digest(supplied, token):
            return _json_error("Unauthorized", 401)
    elif request.remote_addr not in ("127.0.0.1", "::1"):
        return _json_error("Set METRICS_TOKEN to expose metrics beyond localhost.", 403)
    return metrics.render(), 200, {"Content-Type": "text/plain; version=0.0.4"}


@app.route("/api/ready")
@limiter.exempt
def ready():
    """Readiness: DNS resolves, Redis (if configured) and the monitor DB respond."""
    from email_checker.store import redis_client

    checks = {}
    try:
        import dns.resolver

        dns.resolver.resolve("example.com", "A", lifetime=4)
        checks["dns"] = "ok"
    except Exception as e:
        checks["dns"] = f"fail: {e.__class__.__name__}"
    if os.getenv("REDIS_URL"):
        try:
            client = redis_client()
            checks["redis"] = "ok" if client is not None and client.ping() else "fail: unreachable"
        except Exception as e:
            checks["redis"] = f"fail: {e.__class__.__name__}"
    try:
        with monitor.connect() as conn:
            conn.execute("SELECT 1")
        checks["monitor_db"] = "ok"
    except Exception as e:
        checks["monitor_db"] = f"fail: {e.__class__.__name__}"
    # A leak shows up here long before scans fail: at 80% of the limit, ask to be restarted
    fds = metrics.open_files()
    if fds:
        checks["open_files"] = "ok" if fds[0] < 0.8 * fds[1] else f"fail: {fds[0]}/{fds[1]} in use"
    ok = all(v == "ok" for v in checks.values())
    return jsonify({"status": "ready" if ok else "degraded", "checks": checks}), 200 if ok else 503


@app.cli.command("report-digest")
def report_digest_command():
    """Weekly DMARC summary email for every report inbox with reports this week. Run from cron."""
    from email_checker.report_alerts import weekly_digests
    sent = weekly_digests()
    print(f"{len(sent)} weekly digest(s) sent")


@app.cli.command("monitor-backup")
def monitor_backup_command():
    """Write a consistent copy of the SQLite database (safe while running)."""
    import sqlite3

    from email_checker import db

    if not db.is_sqlite():
        print("DATABASE_URL points at Postgres: back it up with pg_dump or your provider's snapshots.")
        return
    db_path = db.database_url().removeprefix("sqlite:///")
    folder = os.path.dirname(os.path.abspath(db_path))
    dest = os.path.join(folder, f"monitor-backup-{time.strftime('%Y%m%d-%H%M%S')}.db")
    src, out = sqlite3.connect(db_path), sqlite3.connect(dest)
    with out:
        src.backup(out)
    src.close()
    out.close()
    print(f"Backup written to {dest}")


@app.route("/.well-known/security.txt")
@limiter.exempt
def security_txt():
    """RFC 9116. Contact is SECURITY_CONTACT (mailto: or https:), else the disclosure page."""
    base = os.getenv("PUBLIC_BASE_URL", request.host_url).rstrip("/")
    contact = os.getenv("SECURITY_CONTACT", "").strip() or f"{base}/security"
    # Expires must be within a year; computed per request so it never goes stale
    expires = time.strftime("%Y-%m-%dT00:00:00Z", time.gmtime(time.time() + 180 * 86400))
    body = f"Contact: {contact}\nExpires: {expires}\nPolicy: {base}/security\nPreferred-Languages: en\nCanonical: {base}/.well-known/security.txt\n"
    return body, 200, {"Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400"}


@app.route("/api/event", methods=["POST"])
@limiter.limit("60 per minute; 2000 per day")
def api_event():
    """A page view or action from the website or app, counted anonymously (allowlisted names only)."""
    event = str((request.get_json(silent=True) or {}).get("event", ""))[:60]
    if event in usage.CLIENT_EVENTS:
        usage.count(event)
    return "", 204


@app.route("/api/usage")
@limiter.limit("30 per minute")
def api_usage():
    """Usage counts for the owner. Requires 'Authorization: Bearer $METRICS_TOKEN'."""
    token = os.getenv("METRICS_TOKEN", "")
    # header only: a token in the URL would land in access logs
    supplied = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
    if not token or not hmac.compare_digest(supplied, token):
        return _json_error("Unauthorized", 401)
    try:
        days = int(request.args.get("days", "30"))
    except ValueError:
        days = 30
    return jsonify(usage.summary(days))


FEEDBACK_CHECKS = ("spf", "dkim", "dmarc", "mx", "score", "other")


@app.route("/api/feedback", methods=["POST"])
@limiter.limit("5 per minute; 30 per day")
def api_feedback_submit():
    """'This result looks wrong': kept for review. No IP, account or email is stored."""
    p = request.get_json(silent=True) or {}
    try:
        domain = validate_domain(str(p.get("domain", "")))
    except DomainValidationError as e:
        return _json_error(str(e), 400)
    check = str(p.get("check", "")).lower()
    if check not in FEEDBACK_CHECKS:
        return _json_error(f"check must be one of: {', '.join(FEEDBACK_CHECKS)}", 400)
    note = str(p.get("note") or "").strip()[:500]
    score = p.get("score") if isinstance(p.get("score"), int) and 0 <= p.get("score") <= 100 else None
    grade = str(p.get("grade") or "")[:2] or None
    source = "app" if p.get("source") == "app" else "web"
    from email_checker.db import connect

    with connect() as conn:
        conn.execute(
            "INSERT INTO result_feedback (domain, check_name, note, score, grade, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (domain, check, note, score, grade, source, int(time.time())),
        )
    usage.count("result_feedback")
    return jsonify({"status": "received", "message": "Thanks. We'll check this result."}), 201


@app.route("/api/feedback", methods=["GET"])
@limiter.limit("30 per minute")
def api_feedback_list():
    """The latest 'looks wrong' reports, newest first, for the owner (METRICS_TOKEN)."""
    token = os.getenv("METRICS_TOKEN", "")
    supplied = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
    if not token or not hmac.compare_digest(supplied, token):
        return _json_error("Unauthorized", 401)
    from email_checker.db import connect

    with connect() as conn:
        rows = conn.execute(
            "SELECT domain, check_name, note, score, grade, source, created_at FROM result_feedback ORDER BY created_at DESC, id DESC LIMIT 200"
        ).fetchall()
    return jsonify({"feedback": [dict(r) for r in rows]})


@app.route("/api/client-error", methods=["POST"])
@limiter.limit("10 per minute; 200 per day")
def api_client_error():
    """Crash reports from the website and the app, forwarded to Sentry (and the log).

    The clients carry no Sentry SDK: one DSN on the server, no third-party script or CSP change.
    Untrusted input, so every field is a capped string; there's no page content or user data.
    """
    p = request.get_json(silent=True) or {}

    def field(k: str, n: int) -> str:
        return str(p.get(k) or "")[:n]

    source = field("source", 10) if field("source", 10) in ("web", "app") else "unknown"
    message, stack = field("message", 300) or "Unknown client error", field("stack", 4000)
    # the page path only (query strings can carry domains), with monitor tokens blanked
    path = re.sub(r"(/monitor/)[^/?#\s]+", r"\1[token]", field("path", 200).split("?")[0])
    logger.warning(f"Client error ({source}) on {path}: {message}")
    if os.getenv("SENTRY_DSN"):
        import sentry_sdk

        with sentry_sdk.new_scope() as scope:
            scope.set_tag("source", source)
            scope.set_tag("release", field("release", 40))
            scope.set_tag("path", path)
            scope.set_context("client", {"stack": stack, "platform": field("platform", 40)})
            scope.fingerprint = [source, message[:120]]
            sentry_sdk.capture_message(f"[{source}] {message}", level="error")
    return "", 204


@app.route("/api/health")
@limiter.exempt
def health():
    """Liveness: fails only on what a restart fixes (a worker running out of file descriptors).

    ?deep=1 also checks each dependency (for an uptime monitor, every 30-60 minutes, not every
    few seconds: it wakes the database). Deep results never change the status code, so a slow
    database can't make the platform restart a healthy service; they say only ok/off/error.
    """
    fds = metrics.open_files()
    leaking = bool(fds and fds[0] >= 0.8 * fds[1])
    body = {
        "status": "unhealthy" if leaking else "healthy",
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
        "dns": active_resolver_info(),
        **({"open_files": f"{fds[0]}/{fds[1]}"} if fds else {}),
    }
    if request.args.get("deep") == "1":
        body["checks"] = _deep_checks()
    return jsonify(body), 503 if leaking else 200


_deep = {"at": 0.0, "checks": {}}


def _deep_checks() -> dict:
    """ok / off (not configured) / error per dependency; cached 30 s so it can't be hammered."""
    if time.time() - _deep["at"] < 30:
        return _deep["checks"]
    from email_checker.db import connect, is_sqlite
    from email_checker.store import redis_url

    checks = {}
    try:
        with connect() as conn:
            conn.execute("SELECT 1")
        checks["database"] = "ok (sqlite)" if is_sqlite() else "ok"
    except Exception as e:
        logger.error(f"Health: database check failed: {e.__class__.__name__}")
        checks["database"] = "error"
    if not redis_url():
        checks["redis"] = "error (REDIS_URL not a redis:// URL)" if os.getenv("REDIS_URL", "").strip() else "off"
    else:
        try:
            import redis

            redis.Redis.from_url(redis_url(), socket_timeout=2, socket_connect_timeout=2).ping()
            checks["redis"] = "ok"
        except Exception as e:
            # the exception class says what's wrong (auth, DNS, TLS) without echoing the URL
            logger.error(f"Health: Redis check failed: {e.__class__.__name__}: {str(e)[:120]}")
            checks["redis"] = f"error ({e.__class__.__name__})"
    backend = os.getenv("MAIL_BACKEND", "console").lower()
    key = {"brevo": "BREVO_API_KEY", "resend": "RESEND_API_KEY"}.get(backend)
    checks["mail"] = f"error ({key} missing)" if key and not os.getenv(key) else backend
    checks["error_tracking"] = "sentry" if os.getenv("SENTRY_DSN") else "off"
    _deep.update(at=time.time(), checks=checks)
    return checks


@app.errorhandler(429)
def ratelimit_handler(e):
    return _json_error("Rate limit exceeded. Please wait a minute and try again.", 429)


@app.errorhandler(413)
def too_large_handler(e):
    return _json_error("Request body too large (1 MB limit).", 413)


# ============================================
# FRONTEND (React build)
# ============================================


PAGE_META = {
    "state-of-email-security": (
        "State of email security 2026 · MailGuard Pro",
        "We checked the top 100,000 domains: 54.7% of those that receive email can still be impersonated, "
        "and only 34% are fully protected with SPF, DKIM and DMARC.",
    ),
}


@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
@limiter.exempt  # static assets; each page load fetches many chunks and fonts
def frontend(path):
    if path.startswith("api/"):
        return _json_error("Not found", 404)

    if not (FRONTEND_DIST / "index.html").exists():
        # dist/ is gitignored, so a fresh clone has no build until one succeeds
        return (
            "Frontend not built: no index.html in\n"
            f"  {FRONTEND_DIST}\n\n"
            "Build it (Node 20.19+ or 22.12+; check with: node -v), one command at a time:\n"
            "  cd frontend\n"
            "  npm ci\n"
            "  npm run build\n\n"
            "If npm run build printed errors, fix those first: the folder above is only\n"
            "created when the build succeeds. Then reload this page (no restart needed).",
            503,
            {"Content-Type": "text/plain; charset=utf-8"},
        )

    if path and (FRONTEND_DIST / path).is_file():
        response = send_from_directory(FRONTEND_DIST, path)
        if path.startswith("assets/"):
            # Vite fingerprints these filenames, so they never change in place.
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response

    if path.startswith("assets/"):
        # A missing hashed chunk must 404, not return HTML the browser tries to run.
        return "Not found", 404, {"Content-Type": "text/plain"}

    # Client-side routes (/results/x, /learn, ...) all load the SPA shell.
    meta = PAGE_META.get(path.strip("/"))
    if meta:
        # Link previews (LinkedIn, X, Slack) read the HTML without running the app, so shareable
        # pages get their own title and description here
        title, description = (escape(m, quote=True) for m in meta)
        html = (FRONTEND_DIST / "index.html").read_text(encoding="utf-8")
        html = re.sub(r"<title>.*?</title>", f"<title>{title}</title>", html, count=1, flags=re.S)
        for attr in ('name="description"', 'property="og:description"', 'name="twitter:description"'):
            html = re.sub(rf'(<meta {attr} content=")[^"]*', lambda m: m.group(1) + description, html)
        for attr in ('property="og:title"', 'name="twitter:title"'):
            html = re.sub(rf'(<meta {attr} content=")[^"]*', lambda m: m.group(1) + title, html)
        return html, 200, {"Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache"}
    response = send_from_directory(FRONTEND_DIST, "index.html")
    response.headers["Cache-Control"] = "no-cache"
    return response


def _port_is_free(host: str, port: int) -> bool:
    import socket

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        return s.connect_ex((host, port)) != 0


if __name__ == "__main__":
    host = os.getenv("HOST", "127.0.0.1")
    wanted = int(os.getenv("PORT", "5002"))
    debug = os.getenv("DEBUG", "True").lower() == "true"

    # The debug reloader re-runs this file in a child process; it inherits the
    # port the parent chose through PORT, so both agree.
    port = wanted
    if os.environ.get("WERKZEUG_RUN_MAIN") != "true":
        while not _port_is_free(host, port) and port < wanted + 20:
            port += 1
        if port != wanted:
            print(
                f"\n  Port {wanted} is already in use (another MailGuard still running?).\n"
                f"  Using port {port} instead. To free {wanted}: lsof -i :{wanted}  then kill the PID.\n"
                f"  For the Vite dev server run: API_PORT={port} npm run dev\n"
            )
        os.environ["PORT"] = str(port)
    else:
        port = int(os.environ["PORT"])

    print(f"  MailGuard running at http://{host}:{port}\n")
    app.run(debug=debug, host=host, port=port)
