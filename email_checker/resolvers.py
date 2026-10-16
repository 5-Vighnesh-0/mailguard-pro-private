"""
resolvers.py — Which DNS servers MailGuard asks, and a multi-resolver
propagation check.

Configure with DNS_RESOLVERS in .env:
    DNS_RESOLVERS=system                 # the OS resolver (default)
    DNS_RESOLVERS=google                 # 8.8.8.8, 8.8.4.4
    DNS_RESOLVERS=google,cloudflare      # tried in order, falls over on failure
    DNS_RESOLVERS=9.9.9.9,1.1.1.1        # raw IPs work too

Blocklist (DNSBL) queries deliberately stay on the system resolver unless
DNSBL_RESOLVERS is set: Spamhaus and others refuse queries relayed through
big public resolvers, which would make every lookup come back "unknown".
"""

import ipaddress
import logging
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import dns.exception
import dns.flags
import dns.message
import dns.query
import dns.rcode
import dns.rdatatype
import dns.resolver

from email_checker.validators import is_public_ip

logger = logging.getLogger(__name__)

PUBLIC_RESOLVERS = {
    "google": {"name": "Google Public DNS", "ips": ["8.8.8.8", "8.8.4.4"]},
    "cloudflare": {"name": "Cloudflare", "ips": ["1.1.1.1", "1.0.0.1"]},
    "quad9": {"name": "Quad9", "ips": ["9.9.9.9", "149.112.112.112"]},
    "opendns": {"name": "Cisco OpenDNS", "ips": ["208.67.222.222", "208.67.220.220"]},
}

QUERY_TIMEOUT = float(os.getenv("DNS_TIMEOUT", "3.0"))


def parse_spec(spec: str) -> list:
    """
    Turn 'google,cloudflare' into nameserver IPs. [] means system.

    Providers are interleaved (8.8.8.8, 1.1.1.1, 8.8.4.4, 1.0.0.1) so the
    first retry goes to a *different company*. If one provider rate-limits
    or drops us, the next attempt still succeeds quickly.
    """
    groups = []
    for part in (spec or "").split(","):
        part = part.strip().lower()
        if not part or part == "system":
            continue
        if part in PUBLIC_RESOLVERS:
            groups.append(list(PUBLIC_RESOLVERS[part]["ips"]))
            continue
        try:
            groups.append([str(ipaddress.ip_address(part))])
        except ValueError:
            raise ValueError(
                f"Unknown DNS resolver '{part}'. Use system, {', '.join(PUBLIC_RESOLVERS)} or an IP address."
            ) from None
    ips = []
    for i in range(max((len(g) for g in groups), default=0)):
        ips.extend(g[i] for g in groups if i < len(g))
    return list(dict.fromkeys(ips))


BENCH_SECONDS = 60


class FailoverResolver(dns.resolver.Resolver):
    """
    A resolver that learns which servers are failing.

    dnspython always tries nameservers in list order, so if the first one is
    rate-limiting us every query waits a full timeout before failing over.
    When an answer comes from a later server, the ones before it are
    benched (moved to the back) for BENCH_SECONDS, then given another chance.
    """

    def __init__(self, ips: list):
        super().__init__(configure=False)
        self._preferred = list(ips)
        self._benched: dict = {}
        self._health_lock = threading.Lock()
        self.nameservers = list(ips)

    def _current_order(self) -> list:
        now = time.monotonic()
        with self._health_lock:
            healthy = [ip for ip in self._preferred if self._benched.get(ip, 0) <= now]
            benched = [ip for ip in self._preferred if self._benched.get(ip, 0) > now]
            order = healthy + benched
            if order != [str(n) for n in self.nameservers]:
                self.nameservers = order
            return order

    def benched(self) -> list:
        now = time.monotonic()
        return [ip for ip, until in self._benched.items() if until > now]

    def resolve(self, *args, **kwargs):
        order = self._current_order()
        answer = super().resolve(*args, **kwargs)
        answered = str(getattr(answer, "nameserver", "") or "")
        if answered in order and order.index(answered) > 0:
            with self._health_lock:
                until = time.monotonic() + BENCH_SECONDS
                for ip in order[: order.index(answered)]:
                    if self._benched.get(ip, 0) <= time.monotonic():
                        logger.warning(f"DNS server {provider_of(ip)} ({ip}) not answering; using others for {BENCH_SECONDS}s")
                    self._benched[ip] = until
        return answer


def build_resolver(ips: list, timeout: float = QUERY_TIMEOUT) -> dns.resolver.Resolver:
    if not ips:
        resolver = dns.resolver.Resolver(configure=True)
    elif len(ips) == 1:
        resolver = dns.resolver.Resolver(configure=False)
        resolver.nameservers = ips
    else:
        resolver = FailoverResolver(ips)
    per_try = min(timeout, 2.0)
    resolver.timeout = per_try  # per nameserver attempt
    # Enough total time to actually reach the next servers in the list
    resolver.lifetime = min(per_try * max(len(resolver.nameservers), 2), 8.0)
    return resolver


def provider_of(ip: str) -> str:
    for key, info in PUBLIC_RESOLVERS.items():
        if ip in info["ips"]:
            return info["name"]
    return ip


_active = {"spec": "system", "nameservers": []}
_dnsbl_resolver = None


def configure_from_env() -> None:
    """Point every dns.resolver.resolve() call at the configured servers."""
    global _dnsbl_resolver
    spec = os.getenv("DNS_RESOLVERS", "system")
    ips = parse_spec(spec)
    resolver = build_resolver(ips)
    dns.resolver.default_resolver = resolver
    _active.update(spec=spec, nameservers=list(resolver.nameservers))

    dnsbl_ips = parse_spec(os.getenv("DNSBL_RESOLVERS", "system"))
    _dnsbl_resolver = build_resolver(dnsbl_ips, timeout=2.0)
    if ips:
        logger.info(f"DNS queries use {', '.join(provider_of(i) for i in ips)}")


def dnsbl_resolver() -> dns.resolver.Resolver:
    if _dnsbl_resolver is None:
        configure_from_env()
    return _dnsbl_resolver


def active_resolver_info() -> dict:
    ns = _active["nameservers"]
    mode = "system" if not parse_spec(_active["spec"]) else "public"
    providers = list(dict.fromkeys(provider_of(ip) for ip in ns)) if mode == "public" else ["System resolver"]
    resolver = dns.resolver.default_resolver
    benched = resolver.benched() if isinstance(resolver, FailoverResolver) else []
    return {"mode": mode, "providers": providers, "nameservers": ns, "unhealthy": benched}


# ---------------------------------------------------------------- DNSSEC validation


_validator_bench: dict = {}
_validation_cache = None


def _validators() -> list:
    """
    Validating resolvers: configured public ones first, then known validators,
    skipping any that timed out in the last BENCH_SECONDS (circuit breaker).
    """
    # DNSSEC_VALIDATORS=127.0.0.2 uses only your own validating resolver (bulk scans: spares the public ones)
    own = [ip.strip() for ip in os.getenv("DNSSEC_VALIDATORS", "").split(",") if ip.strip()]
    configured = [ip for ip in _active["nameservers"] if any(ip in p["ips"] for p in PUBLIC_RESOLVERS.values())]
    candidates = own or list(dict.fromkeys(configured + ["1.1.1.1", "8.8.8.8", "9.9.9.9"]))
    now = time.monotonic()
    healthy = [ip for ip in candidates if _validator_bench.get(ip, 0) <= now]
    return healthy or candidates


def _cache():
    global _validation_cache
    if _validation_cache is None:
        from email_checker.store import SharedCache

        _validation_cache = SharedCache("dnssec-validation", ttl=300, capacity=2000)
    return _validation_cache


def validating_query(name: str, rtype: str) -> dict:
    """
    Ask a DNSSEC-validating resolver and read the AD (authenticated data)
    flag. status is one of:
      secure   - answer (or proof of no answer) validated back to the root
      insecure - resolved fine, but not signed / not validated
      bogus    - fails validation (SERVFAIL that disappears with CD set):
                 validating resolvers refuse to return this name at all
      error    - no validator answered
    """
    key = f"{rtype}:{name.lower()}"
    cached = _cache().get(key)
    if cached is not None:
        return cached

    for ip in _validators()[:2]:
        try:
            query = dns.message.make_query(name, rtype, want_dnssec=True)
            query.flags |= dns.flags.AD
            response, _ = dns.query.udp_with_fallback(query, ip, timeout=2.0)
            rcode = response.rcode()
            if rcode == dns.rcode.SERVFAIL:
                check = dns.message.make_query(name, rtype, want_dnssec=True)
                check.flags |= dns.flags.CD  # checking disabled: skip validation
                retry, _ = dns.query.udp_with_fallback(check, ip, timeout=2.0)
                if retry.rcode() in (dns.rcode.NOERROR, dns.rcode.NXDOMAIN):
                    bogus = {"status": "bogus", "validator": ip, "answers": []}
                    _cache().set(key, bogus)
                    return bogus
                continue
            rtype_num = dns.rdatatype.from_text(rtype)
            answers = [rdata_text(r) for rs in response.answer if rs.rdtype == rtype_num for r in rs]
            result = {
                "status": "secure" if response.flags & dns.flags.AD else "insecure",
                "validator": ip,
                "answers": answers,
                "nxdomain": rcode == dns.rcode.NXDOMAIN,
            }
            _cache().set(key, result)
            return result
        except dns.exception.Timeout:
            logger.warning(f"Validator {provider_of(ip)} ({ip}) timed out; skipping it for {BENCH_SECONDS}s")
            _validator_bench[ip] = time.monotonic() + BENCH_SECONDS
        except Exception as e:
            logger.debug(f"Validator {ip} failed for {name}/{rtype}: {e}")
    return {"status": "error", "validator": None, "answers": []}


# ---------------------------------------------------------------- propagation


def rdata_text(rdata) -> str:
    """Normalize one answer: TXT strings joined (RFC 7208 §3.3), names lowercased."""
    if hasattr(rdata, "strings"):
        return b"".join(rdata.strings).decode("utf-8", errors="replace")
    return rdata.to_text().lower().rstrip(".")


def _query_resolver(ip: str, name: str, rtype: str) -> dict:
    resolver = build_resolver([ip], timeout=QUERY_TIMEOUT)
    resolver.lifetime = QUERY_TIMEOUT
    start = time.perf_counter()
    out = {"server": ip, "answers": [], "ttl": None}
    try:
        answer = resolver.resolve(name, rtype, raise_on_no_answer=False)
        out["answers"] = sorted(rdata_text(r) for r in answer) if answer.rrset else []
        out["ttl"] = answer.rrset.ttl if answer.rrset else None
        out["status"] = "ok" if out["answers"] else "no_answer"
    except dns.resolver.NXDOMAIN:
        out["status"] = "nxdomain"
    except (dns.exception.Timeout, dns.resolver.LifetimeTimeout):
        out["status"] = "timeout"
    except Exception as e:
        out["status"] = "error"
        out["error"] = e.__class__.__name__
    out["ms"] = round((time.perf_counter() - start) * 1000)
    return out


def _is_public_ip(ip: str) -> bool:
    return is_public_ip(ip)


def _authoritative_ips(zone: str) -> list:
    """IPv4 addresses of the zone's nameservers (via the default resolver)."""
    ips = []
    try:
        for ns in dns.resolver.resolve(zone, "NS", lifetime=QUERY_TIMEOUT * 2):
            host = ns.target.to_text()
            try:
                # Only public addresses: a hostile zone could point its NS at
                # 10.x / 169.254.169.254 to make us send packets inside our network
                ips.extend(
                    a.to_text()
                    for a in dns.resolver.resolve(host, "A", lifetime=QUERY_TIMEOUT)
                    if _is_public_ip(a.to_text())
                )
            except Exception:
                continue
            if len(ips) >= 2:
                break
    except Exception as e:
        logger.debug(f"NS lookup failed for {zone}: {e}")
    return ips


def _query_authoritative(zone: str, name: str, rtype: str) -> dict:
    ips = _authoritative_ips(zone)
    if not ips:
        return {"server": None, "status": "error", "error": "no nameservers", "answers": [], "ttl": None, "ms": 0}
    ip = ips[0]
    start = time.perf_counter()
    out = {"server": ip, "answers": [], "ttl": None}
    try:
        query = dns.message.make_query(name, rtype)
        query.flags &= ~dns.flags.RD  # ask the zone itself, not a recursive cache
        response, _ = dns.query.udp_with_fallback(query, ip, timeout=QUERY_TIMEOUT)
        rtype_num = dns.rdatatype.from_text(rtype)
        rrsets = [r for r in response.answer if r.rdtype == rtype_num]
        if response.rcode() == dns.rcode.NXDOMAIN:
            out["status"] = "nxdomain"
        else:
            out["answers"] = sorted(rdata_text(r) for rs in rrsets for r in rs)
            out["ttl"] = rrsets[0].ttl if rrsets else None
            out["status"] = "ok" if out["answers"] else "no_answer"
    except dns.exception.Timeout:
        out["status"] = "timeout"
    except Exception as e:
        out["status"] = "error"
        out["error"] = e.__class__.__name__
    out["ms"] = round((time.perf_counter() - start) * 1000)
    return out


def _only(answer: dict, prefix: str | None) -> dict:
    """Keep only answers starting with prefix (e.g. v=spf1 among many TXT records)."""
    if prefix and answer["answers"]:
        answer["answers"] = [a for a in answer["answers"] if a.lower().replace(" ", "").startswith(prefix)]
        if answer["status"] == "ok" and not answer["answers"]:
            answer["status"] = "no_answer"
    return answer


def check_propagation(name: str, rtype: str, zone: str, prefix: str | None = None) -> dict:
    """
    Ask each public resolver (primary IP) and the zone's authoritative server
    for the same record, in parallel, and report whether they agree. With
    prefix, only matching TXT strings are compared (SPF among verification
    tokens, for example).
    """
    jobs = {key: info["ips"][0] for key, info in PUBLIC_RESOLVERS.items()}
    with ThreadPoolExecutor(max_workers=len(jobs) + 1) as pool:
        auth_future = pool.submit(_query_authoritative, zone, name, rtype)
        futures = {key: pool.submit(_query_resolver, ip, name, rtype) for key, ip in jobs.items()}
        authoritative = _only(auth_future.result(), prefix)
        results = []
        for key, fut in futures.items():
            r = _only(fut.result(), prefix)
            r.update(key=key, provider=PUBLIC_RESOLVERS[key]["name"])
            results.append(r)

    truth = authoritative["answers"] if authoritative["status"] in ("ok", "no_answer", "nxdomain") else None
    for r in results:
        if r["status"] in ("timeout", "error") or truth is None:
            r["matches"] = None
        else:
            r["matches"] = r["answers"] == truth
    answered = [r for r in results if r["matches"] is not None]
    return {
        "name": name,
        "type": rtype,
        "checked_at": int(time.time()),
        "authoritative": authoritative,
        "resolvers": results,
        "consistent": bool(answered) and all(r["matches"] for r in answered),
        "stale": [r["provider"] for r in answered if not r["matches"]],
    }
