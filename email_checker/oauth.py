"""
oauth.py — Sign in with Google, GitHub (server-side OAuth) and Apple (native).

Google and GitHub run through this server so the client secrets never
ship in the app and the same flow works in Expo Go and in store builds:

  app ──start(redirect, PKCE challenge)──▶ /api/auth/oauth/<p>/start ──▶ provider
  provider ──code──▶ /api/auth/oauth/<p>/callback  (exchange with our secret)
  callback ──one-time code──▶ app redirect ──code + PKCE verifier──▶ /finish ──▶ session

The app redirect must match an APP_REDIRECT_PREFIXES entry exactly, and the hand-off
code only becomes a session with the verifier the app kept, so a code
intercepted on the way back to the app is useless on its own.

Apple signs a JWT on the device; we verify it against Apple's public keys.

Each provider is enabled by its env vars (see .env.example); unset = hidden.
"""

import base64
import hashlib
import json
import os
from urllib.parse import urlencode

import certifi
import jwt
import urllib3

_http = urllib3.PoolManager(cert_reqs="CERT_REQUIRED", ca_certs=certifi.where(), timeout=urllib3.Timeout(total=10), retries=False)

PROVIDERS = {
    "google": {
        "authorize": "https://accounts.google.com/o/oauth2/v2/auth",
        "token": "https://oauth2.googleapis.com/token",
        "scope": "openid email",
    },
    "github": {
        "authorize": "https://github.com/login/oauth/authorize",
        "token": "https://github.com/login/oauth/access_token",
        "scope": "read:user user:email",
    },
}


class OAuthError(Exception):
    """User-facing sign-in error."""


def _creds(provider: str):
    p = provider.upper()
    cid, secret = os.getenv(f"{p}_CLIENT_ID", "").strip(), os.getenv(f"{p}_CLIENT_SECRET", "").strip()
    return (cid, secret) if cid and secret else None


def apple_audiences() -> list:
    # The app's bundle id; add host.exp.Exponent to accept tokens from Expo Go in development
    return [a.strip() for a in os.getenv("APPLE_AUDIENCES", "").split(",") if a.strip()]


def enabled() -> list:
    return [p for p in PROVIDERS if _creds(p)] + (["apple"] if apple_audiences() else [])


def redirect_allowed(url: str) -> bool:
    """Exact match per APP_REDIRECT_PREFIXES entry; an entry ending in * is a prefix (dev only).

    Exact, not prefix (audit M1): the app only ever returns to mailguard://auth, so nothing else
    under the scheme should receive a code. A bare scheme ("mailguard://", the old setting)
    means that one route. Full fix: verified https App Links / Universal Links.
    """
    for p in (p.strip() for p in os.getenv("APP_REDIRECT_PREFIXES", "mailguard://auth").split(",")):
        if not p:
            continue
        if p.endswith("*"):
            if url.startswith(p[:-1]):
                return True
        elif url == (p + "auth" if p.endswith("://") else p):
            return True
    return False


def callback_url(provider: str) -> str:
    return f"{os.getenv('PUBLIC_BASE_URL', 'http://127.0.0.1:5002').rstrip('/')}/api/auth/oauth/{provider}/callback"


def authorize_url(provider: str, state: str) -> str:
    cfg, creds = PROVIDERS[provider], _creds(provider)
    assert creds, "start only runs for enabled providers"
    params = {"client_id": creds[0], "redirect_uri": callback_url(provider), "state": state, "scope": cfg["scope"], "response_type": "code"}
    if provider == "google":
        params["prompt"] = "select_account"
    return f"{cfg['authorize']}?{urlencode(params)}"


def pkce_matches(verifier: str, challenge: str) -> bool:
    digest = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return bool(verifier) and len(verifier) >= 43 and digest == challenge


# ---------------------------------------------------------------- provider calls


def _json(method: str, url: str, **kw) -> dict:
    try:
        r = _http.request(method, url, **kw)
        data = json.loads(r.data or b"{}")
    except Exception:
        raise OAuthError("Couldn't reach the sign-in provider. Please try again.")
    if r.status >= 400:
        raise OAuthError("The sign-in provider rejected the request. Please try again.")
    return data


def exchange(provider: str, code: str) -> tuple:
    """Trade the authorization code for the user's (subject, verified email or None)."""
    creds = _creds(provider)
    if not creds:
        raise OAuthError("This sign-in option isn't set up on this server.")
    cid, secret = creds
    cfg = PROVIDERS[provider]
    form = {"client_id": cid, "client_secret": secret, "code": code, "redirect_uri": callback_url(provider), "grant_type": "authorization_code"}

    if provider == "google":
        tok = _json("POST", cfg["token"], fields=form, encode_multipart=False)
        # Received straight from Google's token endpoint over TLS with our secret,
        # so the ID token's claims can be read without re-checking its signature (OIDC Core 3.1.3.7)
        claims = jwt.decode(tok.get("id_token", ""), options={"verify_signature": False})
        if claims.get("aud") != cid or claims.get("iss") not in ("https://accounts.google.com", "accounts.google.com"):
            raise OAuthError("Google sign-in failed. Please try again.")
        return str(claims["sub"]), claims.get("email") if claims.get("email_verified") else None

    if provider == "github":
        tok = _json("POST", cfg["token"], fields=form, encode_multipart=False, headers={"Accept": "application/json"})
        if "access_token" not in tok:
            raise OAuthError("GitHub sign-in failed. Please try again.")
        h = {"Authorization": f"Bearer {tok['access_token']}", "Accept": "application/vnd.github+json", "User-Agent": "MailGuard"}
        user = _json("GET", "https://api.github.com/user", headers=h)
        emails = _json("GET", "https://api.github.com/user/emails", headers=h)
        primary = next((e["email"] for e in emails if e.get("primary") and e.get("verified")), None)
        return str(user["id"]), primary

    raise OAuthError("Unknown sign-in provider.")


_apple_keys = jwt.PyJWKClient("https://appleid.apple.com/auth/keys", cache_keys=True, lifespan=24 * 3600)


def verify_apple(identity_token: str) -> tuple:
    """Check Apple's signature, issuer, audience and expiry; return (subject, email or None)."""
    try:
        key = _apple_keys.get_signing_key_from_jwt(identity_token)
        claims = jwt.decode(identity_token, key.key, algorithms=["RS256"], audience=apple_audiences(), issuer="https://appleid.apple.com")
    except Exception:
        raise OAuthError("Apple sign-in failed. Please try again.")
    verified = claims.get("email_verified") in (True, "true")
    return str(claims["sub"]), claims.get("email") if verified else None
