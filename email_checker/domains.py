"""
domains.py — Organizational-domain helpers backed by the Public Suffix List.

"Organizational domain" in RFC 7489 §3.2 is the registrable domain: one label
below the public suffix. mail.example.co.uk → example.co.uk, and
a.b.github.io → b.github.io (github.io is itself a public suffix).
"""

from functools import lru_cache

from publicsuffixlist import PublicSuffixList

_psl = PublicSuffixList()  # bundled list snapshot; no network access


@lru_cache(maxsize=4096)
def registrable_domain(domain: str) -> str:
    """Registrable (organizational) domain, or the input if it is a bare suffix."""
    domain = domain.lower().rstrip(".")
    return _psl.privatesuffix(domain) or domain


def is_public_suffix(domain: str) -> bool:
    return _psl.is_public(domain.lower().rstrip("."))
