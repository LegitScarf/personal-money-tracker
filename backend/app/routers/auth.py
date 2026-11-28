from __future__ import annotations

import os
import time

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field

from ..config import is_lock_enabled
from ..security import (
    SESSION_COOKIE_NAME,
    SESSION_TTL_SECONDS,
    create_session_token,
    is_request_authenticated,
    verify_passcode,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


class AuthStatusResponse(BaseModel):
    lock_enabled: bool
    authenticated: bool


class UnlockRequest(BaseModel):
    passcode: str = Field(min_length=1, max_length=256)


def _should_use_secure_cookie(request: Request) -> bool:
    if os.getenv("VERCEL") == "1":
        return True
    forwarded_proto = request.headers.get("x-forwarded-proto", "")
    if "https" in forwarded_proto.lower():
        return True
    return request.url.scheme == "https"


@router.get("/status", response_model=AuthStatusResponse)
def auth_status(request: Request) -> AuthStatusResponse:
    return AuthStatusResponse(
        lock_enabled=is_lock_enabled(),
        authenticated=is_request_authenticated(request),
    )


@router.post("/unlock", response_model=AuthStatusResponse)
def unlock_ledger(
    payload: UnlockRequest,
    request: Request,
    response: Response,
) -> AuthStatusResponse:
    if not is_lock_enabled():
        return AuthStatusResponse(lock_enabled=False, authenticated=True)

    if not verify_passcode(payload.passcode):
        time.sleep(0.35)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect passcode.",
        )

    token = create_session_token()
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        secure=_should_use_secure_cookie(request),
        samesite="lax",
        path="/",
    )
    return AuthStatusResponse(lock_enabled=True, authenticated=True)


@router.post("/lock", response_model=AuthStatusResponse)
def lock_ledger(response: Response) -> AuthStatusResponse:
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    locked = is_lock_enabled()
    return AuthStatusResponse(lock_enabled=locked, authenticated=not locked)
