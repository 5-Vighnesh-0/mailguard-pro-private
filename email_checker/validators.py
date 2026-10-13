"""
validators.py — Input validation with security hardening.
"""

import ipaddress
import re
import socket

from email_checker.errors import DomainValidationError

DOMAIN_PATTERN = re.compile(
    r"^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+" r"[a-zA-Z]{2,}$"
)


def validate_domain(domain: str) -> str:
    """Basic domain validation."""
    if not domain or not isinstance(domain, str):
        raise DomainValidationError("Domain is empty or invalid type")

    domain = domain.strip().lower()
    if domain.endswith("."):
        domain = domain[:-1]

    if len(domain) > 253:
        raise DomainValidationError("Domain exceeds 253 characters")
    if len(domain) < 4:
        raise DomainValidationError("Domain is too short")

    if not DOMAIN_PATTERN.match(domain):
        raise DomainValidationError(f"Invalid domain format: {domain}")

    labels = domain.split(".")
    for label in labels:
        if len(label) > 63:
            raise DomainValidationError(f"Label '{label}' exceeds 63 characters")

    return domain


_NAT64 = ipaddress.ip_network("64:ff9b::/96")


def is_public_ip(ip: str) -> bool:
    """Globally routable unicast only (audit L5: is_private alone lets 100.64.0.0/10 through).
    IPv4 hidden inside IPv6 (mapped ::ffff:a.b.c.d, NAT64 64:ff9b::a.b.c.d) is judged as IPv4."""
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    if addr.version == 6:
        inner = addr.ipv4_mapped or (ipaddress.IPv4Address(int(addr) & 0xFFFFFFFF) if addr in _NAT64 else None)
        if inner is not None:
            addr = inner
    return addr.is_global and not addr.is_multicast


def is_private_ip(ip: str) -> bool:
    """Check if IP is private/reserved (DNS rebinding protection)."""
    try:
        ipaddress.ip_address(ip)
    except ValueError:
        return False
    return not is_public_ip(ip)


def validate_domain_safe(domain: str) -> str:
    """Secure domain validation with DNS rebinding protection."""
    domain = validate_domain(domain)

    # Reject IP literals
    if domain.replace(".", "").isdigit():
        raise DomainValidationError("IP addresses not allowed. Use a domain name.")

    if ":" in domain:
        raise DomainValidationError("IPv6 addresses not allowed.")

    # Check for private IPs
    try:
        resolved = socket.getaddrinfo(domain, None)
        for addr in resolved:
            ip = addr[4][0]
            if is_private_ip(ip):
                raise DomainValidationError(
                    f"Domain resolves to private IP ({ip}). Possible DNS rebinding."
                )
    except socket.gaierror:
        pass

    return domain


def sanitize_selector(selector: str) -> str:
    """Sanitize DKIM selector input."""
    return re.sub(r"[^a-zA-Z0-9._-]", "", selector)[:50]
