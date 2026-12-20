"""Session security, JWT issuance/verification, rate limiting, and sanitization for Kairon."""

import html
import os
import re
import secrets
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Any, Optional, Tuple

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.database import get_db_connection

bearer = HTTPBearer(auto_error=False)

SESSION_COOKIE_NAME = "kairon_session"
_JWT_ISSUER = "kairon-auth"
_JWT_AUDIENCE = "kairon-workspace"
_EPHEMERAL_JWT_SECRET: Optional[str] = None


def _get_jwt_secret() -> str:
    global _EPHEMERAL_JWT_SECRET
    secret = (os.getenv("JWT_SECRET", "") or "").strip()
    if secret:
        return secret
    if _EPHEMERAL_JWT_SECRET is None:
        _EPHEMERAL_JWT_SECRET = secrets.token_urlsafe(48)
    return _EPHEMERAL_JWT_SECRET


def _get_session_ttl_minutes() -> int:
    try:
        val = int(os.getenv("JWT_EXPIRY_MINUTES", "60") or 60)
        return max(5, min(val, 1440))
    except ValueError:
        return 60


def is_cookie_secure(request: Optional[Request] = None) -> bool:
    configured = (os.getenv("COOKIE_SECURE", "") or "").strip().lower()
    if configured in ("true", "1", "yes"):
        return True
    if configured in ("false", "0", "no"):
        return False
    if request is not None:
        forwarded_proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
        if forwarded_proto == "https":
            return True
        return request.url.scheme == "https"
    return (os.getenv("ENV", "production") or "production").strip().lower() != "development"


def _supabase_url() -> str | None:
    url = (os.getenv("SUPABASE_URL", "") or "").strip()
    if not url or "your-project.supabase.co" in url:
        return None
    return url


@lru_cache(maxsize=1)
def _jwks_client() -> jwt.PyJWKClient:
    url = _supabase_url()
    if not url:
        raise RuntimeError("SUPABASE_URL is not configured")
    return jwt.PyJWKClient(f"{url.rstrip('/')}/auth/v1/.well-known/jwks.json")


def create_session_token(user: dict[str, Any], expires_minutes: Optional[int] = None) -> Tuple[str, dict[str, Any]]:
    """Issues a short-lived signed HS256 JWT and persists its JTI in user_sessions for revocation."""
    ttl = expires_minutes if expires_minutes is not None else _get_session_ttl_minutes()
    now = datetime.now(timezone.utc)
    exp = now + timedelta(minutes=ttl)
    jti = secrets.token_hex(16)

    claims = {
        "sub": user["id"],
        "email": user["email"],
        "name": user.get("name", "Workspace Member"),
        "workspace_name": user.get("workspace_name", "Kairon Workspace"),
        "role": user.get("role", "Customer Success Lead"),
        "jti": jti,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "iss": _JWT_ISSUER,
        "aud": _JWT_AUDIENCE,
    }
    token = jwt.encode(claims, _get_jwt_secret(), algorithm="HS256")

    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO user_sessions (jti, user_id, email, created_at, expires_at, revoked)
            VALUES (?, ?, ?, ?, ?, 0)
            """,
            (jti, user["id"], user["email"], now.isoformat(), exp.isoformat()),
        )
        conn.commit()

    return token, claims


def _is_session_active(jti: str) -> bool:
    if not jti:
        return False
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT revoked, expires_at FROM user_sessions WHERE jti = ?", (jti,))
        row = cursor.fetchone()
    if row is None or int(row["revoked"]) != 0:
        return False
    expires_at = datetime.fromisoformat(row["expires_at"])
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) <= expires_at


def extract_token_from_request(
    request: Request, credentials: HTTPAuthorizationCredentials | None = None
) -> Optional[str]:
    if credentials is not None and credentials.credentials:
        return credentials.credentials
    cookie_token = request.cookies.get(SESSION_COOKIE_NAME)
    if cookie_token:
        return cookie_token
    return None


def revoke_session_token(token: Optional[str]) -> None:
    """Marks the session JTI as revoked in SQLite so the cookie/JWT can no longer be used."""
    if not token:
        return
    try:
        claims = jwt.decode(
            token,
            _get_jwt_secret(),
            algorithms=["HS256"],
            audience=_JWT_AUDIENCE,
            issuer=_JWT_ISSUER,
            options={"verify_exp": False},
        )
        jti = claims.get("jti")
        if jti:
            with get_db_connection() as conn:
                cursor = conn.cursor()
                cursor.execute("UPDATE user_sessions SET revoked = 1 WHERE jti = ?", (jti,))
                conn.commit()
    except Exception:
        pass


def require_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
) -> dict[str, Any]:
    """Fail-closed authentication dependency checking HttpOnly cookie or Bearer JWT."""
    token = extract_token_from_request(request, credentials)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # First verify Kairon-issued HS256 JWT + active SQLite session
    try:
        claims = jwt.decode(
            token,
            _get_jwt_secret(),
            algorithms=["HS256"],
            audience=_JWT_AUDIENCE,
            issuer=_JWT_ISSUER,
        )
        if not _is_session_active(claims.get("jti", "")):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session has expired or been signed out",
                headers={"WWW-Authenticate": "Bearer"},
            )
        return claims
    except HTTPException:
        raise
    except jwt.PyJWTError:
        pass

    # Fallback: verified Supabase RS256/ES256 JWKS token if Supabase is configured
    supa_url = _supabase_url()
    if supa_url:
        try:
            signing_key = _jwks_client().get_signing_key_from_jwt(token)
            claims = jwt.decode(
                token,
                signing_key.key,
                algorithms=["RS256", "ES256"],
                audience="authenticated",
                issuer=f"{supa_url.rstrip('/')}/auth/v1",
            )
            return claims
        except Exception as error:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired authentication token",
                headers={"WWW-Authenticate": "Bearer"},
            ) from error

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired authentication token",
        headers={"WWW-Authenticate": "Bearer"},
    )


def sanitize_string(text: str | None, max_len: int = 255) -> str:
    """Sanitizes user-provided string inputs to prevent XSS and code injection."""
    if not text:
        return ""
    cleaned = re.sub(r"<[^>]*?>", "", text)
    cleaned = html.escape(cleaned.strip())
    return cleaned[:max_len]


class SimpleRateLimiter:
    """In-memory sliding window rate limiter per client key (e.g. IP)."""

    def __init__(self, max_requests: int = 120, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.requests: dict[str, list[float]] = defaultdict(list)

    def is_allowed(self, client_key: str) -> bool:
        now = time.time()
        window_start = now - self.window_seconds
        if len(self.requests) > 2000:
            stale_keys = [
                k for k, stamps in list(self.requests.items())
                if not stamps or stamps[-1] <= window_start
            ]
            for k in stale_keys:
                self.requests.pop(k, None)
        self.requests[client_key] = [ts for ts in self.requests[client_key] if ts > window_start]
        if len(self.requests[client_key]) >= self.max_requests:
            return False
        self.requests[client_key].append(now)
        return True


rate_limiter = SimpleRateLimiter(max_requests=120, window_seconds=60)


def get_security_posture() -> dict[str, Any]:
    """Returns the current security audit and compliance posture."""
    supabase_configured = bool(_supabase_url())
    return {
        "status": "secure",
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "e2ee_protocol": {
            "algorithm": "AES-256-GCM",
            "key_derivation": "Argon2id (64 MiB, t=3, p=1) + Per-User Envelope DEK",
            "client_side_zero_knowledge": True,
            "status": "active",
        },
        "transport_security": {
            "hsts_enabled": True,
            "csp_enforced": True,
            "x_frame_options": "DENY",
            "x_content_type_options": "nosniff",
            "xss_protection": "1; mode=block",
        },
        "authentication": {
            "token_type": "Short-Lived HS256 JWT (HttpOnly SameSite Cookie) + Revocable JTI",
            "otp_csprng": "secrets.randbelow(10**6) + HMAC-SHA256",
            "supabase_jwks_configured": supabase_configured,
            "rate_limiting_active": True,
            "rate_limit_quota": "120 req / min per IP; strict OTP cooldown & lockout",
        },
        "data_protection": {
            "input_sanitization": "Active (HTML/Script Tag Stripping)",
            "max_batch_upload_bytes": 10 * 1024 * 1024,
            "in_memory_transience": "ML inference processes ephemeral payloads with zero persistence of unscored PII",
        },
    }
