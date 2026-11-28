from __future__ import annotations

import hashlib
import hmac
import secrets
import time

from fastapi import HTTPException, Request, status

from .config import get_access_passcode, get_session_secret, is_lock_enabled

SESSION_COOKIE_NAME = "tracker_session"
SESSION_TTL_SECONDS = 30 * 24 * 3600  # 30 days


def verify_passcode(candidate: str) -> bool:
    expected = get_access_passcode()
    if not expected:
        return True
    return secrets.compare_digest(candidate.encode("utf-8"), expected.encode("utf-8"))


def create_session_token(ttl_seconds: int = SESSION_TTL_SECONDS) -> str:
    expires_at = int(time.time()) + ttl_seconds
    payload = f"v1:{expires_at}".encode("utf-8")
    sig = hmac.new(get_session_secret(), payload, hashlib.sha256).hexdigest()
    return f"{expires_at}.{sig}"


def verify_session_token(token: str | None) -> bool:
    if not token or "." not in token:
        return False
    exp_str, sig = token.split(".", 1)
    try:
        expires_at = int(exp_str)
    except ValueError:
        return False
    if expires_at <= int(time.time()):
        return False
    payload = f"v1:{expires_at}".encode("utf-8")
    expected_sig = hmac.new(get_session_secret(), payload, hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, expected_sig)


def is_request_authenticated(request: Request) -> bool:
    if not is_lock_enabled():
        return True
    cookie_val = request.cookies.get(SESSION_COOKIE_NAME)
    return verify_session_token(cookie_val)


def require_auth(request: Request) -> None:
    if not is_request_authenticated(request):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Ledger is locked. Enter your access passcode to continue.",
        )
