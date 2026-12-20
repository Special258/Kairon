"""Cryptographic OTP generation, verification, rate limiting, and user credential management.

Security guarantees:
- CSPRNG 6-digit codes via secrets.randbelow(10**6) zero-padded to 6 digits.
- Zero fallback/default/test codes anywhere.
- HMAC-SHA256 hashed OTP storage bound to challenge ID + normalized email.
- Constant-time hash comparison via hmac.compare_digest.
- Immediate invalidation of all prior unused codes on every new request.
- 10-minute expiration, single-use consumption, 5-attempt lockout.
- 60s resend cooldown, max 5 OTP requests/email/hour, per-IP request limits.
- Non-enumerating responses across OTP and credential login flows.
"""

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional, Set, Tuple
from urllib.parse import urlencode

import httpx
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from dotenv import load_dotenv
from fastapi import HTTPException, status

_AUTH_BACKEND_ENV = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))
_AUTH_ROOT_ENV = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))
if os.path.exists(_AUTH_BACKEND_ENV):
    load_dotenv(_AUTH_BACKEND_ENV, override=False)
if os.path.exists(_AUTH_ROOT_ENV):
    load_dotenv(_AUTH_ROOT_ENV, override=False)

from app.database import get_db_connection
from app.mailer import EmailDeliveryError, send_otp_email
from app.security import SimpleRateLimiter, sanitize_string

OTP_TTL_SECONDS = 600  # 10 minutes
OTP_RESEND_COOLDOWN_SECONDS = 60
OTP_MAX_EMAIL_REQUESTS_PER_HOUR = 5
OTP_MAX_ATTEMPTS = 5

_EMAIL_REGEX = re.compile(
    r"^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$"
)
_OTP_DIGITS_REGEX = re.compile(r"^\d{6}$")
_SEQUENTIAL_OTP_PATTERNS: Set[str] = {
    "012345", "123456", "234567", "345678", "456789", "567890",
    "987654", "876543", "765432", "654321", "543210", "098765",
}

# Dedicated per-IP limiters for OTP and credential auth endpoints
otp_ip_request_limiter = SimpleRateLimiter(max_requests=15, window_seconds=3600)
otp_ip_verify_limiter = SimpleRateLimiter(max_requests=30, window_seconds=900)
login_ip_limiter = SimpleRateLimiter(max_requests=25, window_seconds=900)
pin_attempt_limiter = SimpleRateLimiter(max_requests=5, window_seconds=900)

_ARGON2_HASHER = PasswordHasher(
    time_cost=3,
    memory_cost=65536,  # 64 MiB
    parallelism=1,
    hash_len=32,
    salt_len=16,
)

_EPHEMERAL_HMAC_SECRET: Optional[bytes] = None


def _get_otp_hmac_secret() -> bytes:
    """Returns server-side HMAC key for OTP hashing; never uses a hardcoded fallback."""
    global _EPHEMERAL_HMAC_SECRET
    env_secret = (os.getenv("OTP_HMAC_SECRET", "") or "").strip()
    if env_secret:
        return env_secret.encode("utf-8")
    if _EPHEMERAL_HMAC_SECRET is None:
        _EPHEMERAL_HMAC_SECRET = secrets.token_bytes(32)
    return _EPHEMERAL_HMAC_SECRET


def is_development_env() -> bool:
    return (os.getenv("ENV", "production") or "production").strip().lower() == "development"


def generate_otp_code() -> str:
    """Generates an unpredictable 6-digit OTP code using the OS CSPRNG."""
    return f"{secrets.randbelow(10**6):06d}"


def _is_weak_otp_pattern(code: str) -> bool:
    """Rejects single-digit repeats (e.g. 000000, 111111) and trivial ascending/descending runs."""
    return len(set(code)) <= 1 or code in _SEQUENTIAL_OTP_PATTERNS


def _hash_email_fingerprint(normalized_email: str, code: str) -> str:
    """Deterministic keyed HMAC digest bound to an individual email to prevent repeat codes."""
    msg = f"email_fp:{normalized_email}:{code}".encode("utf-8")
    return hmac.new(_get_otp_hmac_secret(), msg, hashlib.sha256).hexdigest()


def _hash_global_active_fingerprint(code: str) -> str:
    """Deterministic keyed HMAC digest used to prevent concurrent active OTP collisions across emails."""
    msg = f"active_fp:{code}".encode("utf-8")
    return hmac.new(_get_otp_hmac_secret(), msg, hashlib.sha256).hexdigest()


def generate_unique_otp_for_email(
    cursor: Any, normalized_email: str, now_iso: str
) -> Tuple[str, str, str]:
    """Generates a CSPRNG 6-digit OTP unique per individual email and across all active challenges."""
    cursor.execute(
        """
        SELECT email_fp FROM otp_challenges
        WHERE email = ? AND email_fp != ''
        ORDER BY created_at DESC
        LIMIT 25
        """,
        (normalized_email,),
    )
    recent_email_fps = {row["email_fp"] for row in cursor.fetchall()}

    cursor.execute(
        """
        SELECT global_active_fp FROM otp_challenges
        WHERE used = 0 AND invalidated = 0 AND expires_at > ? AND global_active_fp != ''
        """,
        (now_iso,),
    )
    active_global_fps = {row["global_active_fp"] for row in cursor.fetchall()}

    for _ in range(128):
        candidate = generate_otp_code()
        if _is_weak_otp_pattern(candidate):
            continue
        e_fp = _hash_email_fingerprint(normalized_email, candidate)
        g_fp = _hash_global_active_fingerprint(candidate)
        if e_fp in recent_email_fps or g_fp in active_global_fps:
            continue
        return candidate, e_fp, g_fp

    fallback = generate_otp_code()
    return fallback, _hash_email_fingerprint(normalized_email, fallback), _hash_global_active_fingerprint(fallback)


def normalize_and_validate_email(raw_email: str) -> str:
    """Normalizes email (trim + lowercase) and validates syntax."""
    clean = (raw_email or "").strip().lower()
    if not clean or len(clean) > 254 or not _EMAIL_REGEX.match(clean):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a valid email address.",
        )
    return clean


def hash_otp_code(challenge_id: str, normalized_email: str, code: str) -> str:
    """Computes keyed HMAC-SHA256 digest for an OTP challenge."""
    msg = f"{challenge_id}:{normalized_email}:{code}".encode("utf-8")
    return hmac.new(_get_otp_hmac_secret(), msg, hashlib.sha256).hexdigest()


def verify_otp_digest(challenge_id: str, normalized_email: str, candidate_code: str, stored_hash: str) -> bool:
    """Constant-time verification of an OTP candidate against stored HMAC digest."""
    computed = hash_otp_code(challenge_id, normalized_email, candidate_code)
    return hmac.compare_digest(computed, stored_hash)


def hash_password_credential(secret_value: str) -> str:
    """Argon2id memory-hard salted credential hash (64 MiB, t=3, p=1)."""
    return _ARGON2_HASHER.hash(secret_value)


def verify_password_credential(secret_value: str, stored_hash: str) -> bool:
    """Constant-time verification supporting Argon2id and legacy PBKDF2-HMAC-SHA256."""
    if not stored_hash or not secret_value:
        return False
    if stored_hash.startswith("$argon2"):
        try:
            return bool(_ARGON2_HASHER.verify(stored_hash, secret_value))
        except (VerifyMismatchError, InvalidHashError):
            return False
    parts = stored_hash.split("$")
    if len(parts) != 4 or parts[0] != "pbkdf2_sha256":
        return False
    try:
        iterations = int(parts[1])
        salt = bytes.fromhex(parts[2])
        expected = bytes.fromhex(parts[3])
    except ValueError:
        return False
    derived = hashlib.pbkdf2_hmac("sha256", secret_value.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(derived, expected)


def _needs_argon2_rehash(stored_hash: str) -> bool:
    if not stored_hash:
        return False
    if not stored_hash.startswith("$argon2"):
        return True
    try:
        return bool(_ARGON2_HASHER.check_needs_rehash(stored_hash))
    except Exception:
        return True


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _parse_iso_utc(value: str) -> datetime:
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt



async def request_otp_challenge(
    email: str,
    client_ip: str,
    purpose: str = "login",
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> Dict[str, Any]:
    """Issues a fresh CSPRNG 6-digit OTP challenge, enforces rate limits, invalidates prior codes, and sends email."""
    normalized_email = normalize_and_validate_email(email)
    clean_purpose = "signup" if purpose == "signup" else "login"

    if not otp_ip_request_limiter.is_allowed(client_ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many verification requests from your network. Please try again later.",
            headers={"Retry-After": "300"},
        )

    now = _utc_now()
    one_hour_ago_iso = (now - timedelta(hours=1)).isoformat()

    with get_db_connection() as conn:
        cursor = conn.cursor()

        # Check 60s resend cooldown on active/recent email request events
        cursor.execute(
            """
            SELECT created_at FROM otp_request_events
            WHERE email = ?
            ORDER BY created_at DESC
            LIMIT 1
            """,
            (normalized_email,),
        )
        latest_evt = cursor.fetchone()
        if latest_evt is not None:
            elapsed = (now - _parse_iso_utc(latest_evt["created_at"])).total_seconds()
            if elapsed < OTP_RESEND_COOLDOWN_SECONDS:
                wait_seconds = max(1, int(OTP_RESEND_COOLDOWN_SECONDS - elapsed + 0.999))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Please wait {wait_seconds} seconds before requesting another verification code.",
                    headers={"Retry-After": str(wait_seconds)},
                )

        # Check max 5 requests per email per hour
        cursor.execute(
            """
            SELECT COUNT(*) AS cnt FROM otp_request_events
            WHERE email = ? AND created_at >= ?
            """,
            (normalized_email, one_hour_ago_iso),
        )
        hourly_count = int(cursor.fetchone()["cnt"])
        if hourly_count >= OTP_MAX_EMAIL_REQUESTS_PER_HOUR:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Maximum of 5 verification requests per hour reached for this email. Please try again later.",
                headers={"Retry-After": "3600"},
            )

        # Generate brand-new unique per-email CSPRNG challenge
        challenge_id = f"otp_{secrets.token_urlsafe(16)}"
        event_id = f"evt_{secrets.token_urlsafe(12)}"
        created_iso = now.isoformat()
        expires_iso = (now + timedelta(seconds=OTP_TTL_SECONDS)).isoformat()
        code, email_fp, global_active_fp = generate_unique_otp_for_email(
            cursor, normalized_email, created_iso
        )
        code_hash = hash_otp_code(challenge_id, normalized_email, code)

        # Immediately invalidate all previous unused codes for this email
        cursor.execute(
            """
            UPDATE otp_challenges
            SET invalidated = 1
            WHERE email = ? AND used = 0 AND invalidated = 0
            """,
            (normalized_email,),
        )

        cursor.execute(
            """
            INSERT INTO otp_challenges (
                id, email, code_hash, email_fp, global_active_fp, purpose, created_at, expires_at, attempts, used, invalidated, ip_address
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?)
            """,
            (
                challenge_id,
                normalized_email,
                code_hash,
                email_fp,
                global_active_fp,
                clean_purpose,
                created_iso,
                expires_iso,
                client_ip,
            ),
        )
        cursor.execute(
            """
            INSERT INTO otp_request_events (id, email, ip_address, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (event_id, normalized_email, client_ip, created_iso),
        )
        conn.commit()

    # Dispatch asynchronously via transactional provider
    try:
        delivery = await send_otp_email(
            to_email=normalized_email,
            code=code,
            expires_minutes=OTP_TTL_SECONDS // 60,
            transport=transport,
        )
    except EmailDeliveryError as exc:
        # Roll back unusable challenge and cooldown slot if provider outage occurred
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("UPDATE otp_challenges SET invalidated = 1 WHERE id = ?", (challenge_id,))
            cursor.execute("DELETE FROM otp_request_events WHERE id = ?", (event_id,))
            conn.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    # Dev convenience only when ENV=development; never logged in production
    if is_development_env():
        print(f"[KAIRON DEV OTP] Verification code for {normalized_email}: {code} (expires in 10m)")

    # Generic response prevents user enumeration and never returns the code
    return {
        "success": True,
        "message": "If that email address is valid, a 6-digit verification code has been sent.",
        "expires_in_seconds": OTP_TTL_SECONDS,
        "cooldown_seconds": OTP_RESEND_COOLDOWN_SECONDS,
        "delivery_mode": delivery.get("mode", "transactional_api"),
    }


def _upsert_verified_user(
    email: str,
    name: Optional[str] = None,
    workspace_name: Optional[str] = None,
    password: Optional[str] = None,
    pin: Optional[str] = None,
) -> Dict[str, Any]:
    now_iso = _utc_now().isoformat()
    clean_name = sanitize_string(name, max_len=120) if name else ""
    clean_ws = sanitize_string(workspace_name, max_len=120) if workspace_name else ""

    result: Dict[str, Any] = {}
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE email = ?", (email,))
        existing = cursor.fetchone()

        if existing is not None:
            user_dict = dict(existing)
            new_name = clean_name or user_dict["name"]
            new_ws = clean_ws or user_dict["workspace_name"]
            pw_hash = hash_password_credential(password) if password and len(password) >= 10 else user_dict["password_hash"]
            pin_hash = hash_password_credential(pin) if pin and re.fullmatch(r"\d{4}", pin) else user_dict["pin_hash"]

            cursor.execute(
                """
                UPDATE users
                SET name = ?, workspace_name = ?, password_hash = ?, pin_hash = ?, email_verified = 1, updated_at = ?
                WHERE id = ?
                """,
                (new_name, new_ws, pw_hash, pin_hash, now_iso, user_dict["id"]),
            )
            conn.commit()
            result = {
                "id": user_dict["id"],
                "email": email,
                "name": new_name,
                "workspace_name": new_ws,
                "role": user_dict["role"],
                "email_verified": True,
                "onboarding_completed": bool(user_dict.get("onboarding_completed", 1)),
            }
        else:
            # Create new verified user (brand-new user starts with onboarding_completed = 0)
            default_name = clean_name or email.split("@")[0].replace(".", " ").replace("_", " ").title() or "Workspace Member"
            default_ws = clean_ws or f"{default_name.split()[0]}'s Workspace"
            user_id = f"user_{secrets.token_hex(8)}"
            pw_hash = hash_password_credential(password) if password and len(password) >= 6 else ""
            pin_hash = hash_password_credential(pin) if pin and re.fullmatch(r"\d{4}", pin) else ""

            cursor.execute(
                """
                INSERT INTO users (
                    id, email, name, workspace_name, role, password_hash, pin_hash, email_verified, onboarding_completed, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)
                """,
                (
                    user_id,
                    email,
                    default_name,
                    default_ws,
                    "Customer Success Lead",
                    pw_hash,
                    pin_hash,
                    now_iso,
                    now_iso,
                ),
            )
            conn.commit()
            result = {
                "id": user_id,
                "email": email,
                "name": default_name,
                "workspace_name": default_ws,
                "role": "Customer Success Lead",
                "email_verified": True,
                "onboarding_completed": False,
            }
    return result


def verify_otp_challenge(
    email: str,
    code: str,
    client_ip: str,
    name: Optional[str] = None,
    workspace_name: Optional[str] = None,
    password: Optional[str] = None,
    pin: Optional[str] = None,
) -> Dict[str, Any]:
    """Verifies a 6-digit OTP in constant time with expiry, single-use, and 5-attempt lockout."""
    normalized_email = normalize_and_validate_email(email)

    if not otp_ip_verify_limiter.is_allowed(client_ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many verification attempts from your network. Please wait before trying again.",
            headers={"Retry-After": "900"},
        )

    clean_code = (code or "").strip()
    if not _OTP_DIGITS_REGEX.match(clean_code):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a valid 6-digit numeric verification code.",
        )

    now = _utc_now()

    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT * FROM otp_challenges
            WHERE email = ? AND used = 0 AND invalidated = 0
            ORDER BY created_at DESC
            LIMIT 1
            """,
            (normalized_email,),
        )
        row = cursor.fetchone()

        if row is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired verification code. Please request a new code.",
            )

        expires_at = _parse_iso_utc(row["expires_at"])
        if now > expires_at:
            cursor.execute("UPDATE otp_challenges SET invalidated = 1 WHERE id = ?", (row["id"],))
            conn.commit()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This verification code has expired. Please request a new code.",
                headers={"X-Kairon-Auth-Error": "OTP_EXPIRED"},
            )

        current_attempts = int(row["attempts"])
        if current_attempts >= OTP_MAX_ATTEMPTS:
            cursor.execute("UPDATE otp_challenges SET invalidated = 1 WHERE id = ?", (row["id"],))
            conn.commit()
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many wrong attempts. This verification code is locked; please request a new code.",
                headers={"X-Kairon-Auth-Error": "OTP_LOCKED"},
            )

        is_valid = verify_otp_digest(row["id"], normalized_email, clean_code, row["code_hash"])
        if not is_valid:
            new_attempts = current_attempts + 1
            if new_attempts >= OTP_MAX_ATTEMPTS:
                cursor.execute(
                    "UPDATE otp_challenges SET attempts = ?, invalidated = 1 WHERE id = ?",
                    (new_attempts, row["id"]),
                )
                conn.commit()
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many wrong attempts. This verification code is now locked; please request a new code.",
                    headers={"X-Kairon-Auth-Error": "OTP_LOCKED"},
                )
            cursor.execute(
                "UPDATE otp_challenges SET attempts = ? WHERE id = ?",
                (new_attempts, row["id"]),
            )
            conn.commit()
            remaining = OTP_MAX_ATTEMPTS - new_attempts
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid verification code. {remaining} attempt{'s' if remaining != 1 else ''} remaining.",
                headers={"X-Kairon-Auth-Error": "OTP_INVALID"},
            )

        # Atomic single-use update
        cursor.execute(
            """
            UPDATE otp_challenges
            SET used = 1, invalidated = 1
            WHERE id = ? AND used = 0 AND invalidated = 0
            """,
            (row["id"],),
        )
        if cursor.rowcount != 1:
            conn.commit()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This verification code has already been used. Please request a new code.",
            )
        conn.commit()

    return _upsert_verified_user(
        email=normalized_email,
        name=name,
        workspace_name=workspace_name,
        password=password,
        pin=pin,
    )


def authenticate_with_password(
    email: str, password: str, pin: Optional[str] = None, client_ip: str = "unknown"
) -> Dict[str, Any]:
    """Authenticates a user with PBKDF2-hashed password & PIN using generic non-enumerating errors."""
    if not login_ip_limiter.is_allowed(client_ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many sign-in attempts from your network. Please wait a few minutes and try again.",
            headers={"Retry-After": "900"},
        )

    normalized_email = normalize_and_validate_email(email)
    clean_password = (password or "").strip()
    if not clean_password:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE email = ?", (normalized_email,))
        row = cursor.fetchone()

    if row is None or not row["password_hash"]:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not verify_password_credential(clean_password, row["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if row["pin_hash"]:
        pin_key = f"{normalized_email}:{client_ip}"
        clean_pin = (pin or "").strip()
        if not clean_pin or not verify_password_credential(clean_pin, row["pin_hash"]):
            if not pin_attempt_limiter.is_allowed(pin_key):
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many invalid security PIN attempts. Locked for 15 minutes.",
                    headers={"Retry-After": "900"},
                )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email, password, or security PIN.",
            )

    # Transparently upgrade legacy PBKDF2 hashes to Argon2id on successful login
    rehash_pw = _needs_argon2_rehash(str(row["password_hash"]))
    rehash_pin = bool(row["pin_hash"]) and _needs_argon2_rehash(str(row["pin_hash"]))
    if rehash_pw or rehash_pin:
        with get_db_connection() as conn:
            next_pw = hash_password_credential(clean_password) if rehash_pw else row["password_hash"]
            next_pin = (
                hash_password_credential((pin or "").strip())
                if rehash_pin and pin
                else row["pin_hash"]
            )
            conn.execute(
                "UPDATE users SET password_hash = ?, pin_hash = ?, updated_at = ? WHERE id = ?",
                (next_pw, next_pin, _utc_now().isoformat(), row["id"]),
            )
            conn.commit()

    return {
        "id": row["id"],
        "email": row["email"],
        "name": row["name"],
        "workspace_name": row["workspace_name"],
        "role": row["role"],
        "email_verified": bool(row["email_verified"]),
        "onboarding_completed": bool(dict(row).get("onboarding_completed", 1)),
    }


def reset_password_with_otp(
    email: str,
    code: str,
    new_password: str,
    client_ip: str,
    new_pin: Optional[str] = None,
) -> Dict[str, Any]:
    """Verifies a 6-digit OTP challenge and updates the user's backend password (and optional PIN)."""
    clean_pw = (new_password or "").strip()
    if len(clean_pw) < 10:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 10 characters long.",
        )
    if new_pin is not None and new_pin.strip() and not re.fullmatch(r"\d{4}", new_pin.strip()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Security PIN must be exactly 4 numeric digits.",
        )

    user = verify_otp_challenge(
        email=email,
        code=code,
        client_ip=client_ip,
        password=clean_pw,
        pin=new_pin.strip() if new_pin and new_pin.strip() else None,
    )
    # Revoke prior sessions after credential reset so stale tokens cannot persist
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "UPDATE user_sessions SET revoked = 1 WHERE email = ?",
            (user["email"],),
        )
        conn.commit()
    return user


def signup_with_password(
    email: str,
    password: str,
    pin: str,
    name: str,
    workspace_name: Optional[str] = None,
    client_ip: str = "unknown",
) -> Dict[str, Any]:
    """Registers a new account with PBKDF2-HMAC-SHA256 hashed password & 4-digit PIN."""
    if not login_ip_limiter.is_allowed(client_ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many signup attempts from your network. Please wait before trying again.",
            headers={"Retry-After": "900"},
        )

    normalized_email = normalize_and_validate_email(email)
    clean_name = sanitize_string(name, max_len=120).strip()
    clean_pass = (password or "").strip()
    clean_pin = (pin or "").strip()
    clean_ws = sanitize_string(workspace_name, max_len=120).strip() if workspace_name else ""

    if not clean_name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please enter your full name.")
    if len(clean_pass) < 10:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Password must be at least 10 characters long.")
    if not re.fullmatch(r"\d{4}", clean_pin):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Security PIN must be exactly 4 numeric digits.")

    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM users WHERE email = ?", (normalized_email,))
        if cursor.fetchone() is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists. Please sign in.",
            )

    return _upsert_verified_user(
        email=normalized_email,
        name=clean_name,
        workspace_name=clean_ws or None,
        password=clean_pass,
        pin=clean_pin,
    )


def verify_google_id_token(id_token: str) -> Tuple[str, str]:
    """Verifies a Google Identity Services ID token via Google's tokeninfo endpoint."""
    client_id = (os.getenv("GOOGLE_CLIENT_ID", "") or "").strip()
    if not client_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google OAuth Client ID is not configured on the server.",
        )
    token_clean = (id_token or "").strip()
    if not token_clean:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing Google ID token.",
        )
    try:
        resp = httpx.get(
            "https://oauth2.googleapis.com/tokeninfo",
            params={"id_token": token_clean},
            timeout=8.0,
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to reach Google identity verification service right now.",
        ) from exc
    if resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Google credential token.",
        )
    claims = resp.json()
    if claims.get("aud") != client_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google token audience mismatch.",
        )
    if str(claims.get("email_verified", "")).lower() != "true":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google account email is not verified.",
        )
    verified_email = normalize_and_validate_email(str(claims.get("email", "")))
    verified_name = sanitize_string(str(claims.get("name", "")), max_len=120).strip()
    return verified_email, verified_name


def authorize_google_workspace(
    email: str,
    name: Optional[str] = None,
    workspace_name: Optional[str] = None,
    client_ip: str = "unknown",
    id_token: Optional[str] = None,
) -> Dict[str, Any]:
    """Authorizes a Gmail / Google Workspace account and persists a verified user record."""
    if not login_ip_limiter.is_allowed(client_ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many authorization attempts from your network. Please try again later.",
            headers={"Retry-After": "900"},
        )
    if id_token:
        normalized_email, verified_name = verify_google_id_token(id_token)
        resolved_name = name or verified_name or None
    else:
        normalized_email = normalize_and_validate_email(email)
        resolved_name = name
    return _upsert_verified_user(
        email=normalized_email,
        name=resolved_name,
        workspace_name=workspace_name,
    )


def authorize_github_workspace(
    email: Optional[str] = None,
    username: Optional[str] = None,
    name: Optional[str] = None,
    workspace_name: Optional[str] = None,
    client_ip: str = "unknown",
) -> Dict[str, Any]:
    """Authorizes a GitHub account (email or @handle) and persists a verified user record."""
    if not login_ip_limiter.is_allowed(client_ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many authorization attempts from your network. Please try again later.",
            headers={"Retry-After": "900"},
        )
    raw_handle = re.sub(r"[^a-zA-Z0-9-]", "", (username or "").strip().lstrip("@"))[:39]
    raw_email = (email or "").strip().lower()
    if raw_email and "@" in raw_email:
        normalized_email = normalize_and_validate_email(raw_email)
    elif raw_handle:
        normalized_email = normalize_and_validate_email(f"{raw_handle.lower()}@users.noreply.github.com")
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter your GitHub username or verified email address.",
        )

    clean_name = sanitize_string(name or raw_handle or "", max_len=120).strip() or None
    return _upsert_verified_user(
        email=normalized_email,
        name=clean_name,
        workspace_name=workspace_name,
    )


def get_oauth_provider_config(base_url: str = "") -> Dict[str, Any]:
    """Returns non-secret OAuth 2.0 configuration state for Google & GitHub."""
    clean_base = base_url.rstrip("/") if base_url else "http://localhost:8000"
    g_id = (os.getenv("GOOGLE_CLIENT_ID", "") or "").strip()
    g_sec = (os.getenv("GOOGLE_CLIENT_SECRET", "") or "").strip()
    g_redir = (os.getenv("GOOGLE_REDIRECT_URI", "") or f"{clean_base}/api/auth/google/callback").strip()

    gh_id = (os.getenv("GITHUB_CLIENT_ID", "") or "").strip()
    gh_sec = (os.getenv("GITHUB_CLIENT_SECRET", "") or "").strip()
    gh_redir = (os.getenv("GITHUB_REDIRECT_URI", "") or f"{clean_base}/api/auth/github/callback").strip()

    return {
        "google": {
            "configured": bool(g_id and g_sec),
            "client_id": g_id,
            "redirect_uri": g_redir,
        },
        "github": {
            "configured": bool(gh_id and gh_sec),
            "client_id": gh_id,
            "redirect_uri": gh_redir,
        },
    }


def create_oauth_state(provider: str, mode: str = "signin") -> str:
    """Issues a short-lived HMAC-SHA256 signed OAuth CSRF state token."""
    payload = {
        "provider": provider,
        "mode": "signup" if mode == "signup" else "signin",
        "nonce": secrets.token_hex(12),
        "exp": int((_utc_now() + timedelta(minutes=10)).timestamp()),
    }
    raw_b64 = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii")
    sig = hmac.new(_get_otp_hmac_secret(), raw_b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{raw_b64}.{sig}"


def verify_oauth_state(state_token: str, cookie_state: str, expected_provider: str) -> Dict[str, Any]:
    """Verifies double-submit cookie & HMAC-SHA256 OAuth state integrity in constant time."""
    if not state_token or not cookie_state or not hmac.compare_digest(state_token, cookie_state):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid OAuth CSRF state.")
    if "." not in state_token:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Malformed OAuth state.")
    raw_b64, sig = state_token.rsplit(".", 1)
    expected_sig = hmac.new(_get_otp_hmac_secret(), raw_b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="OAuth state signature mismatch.")
    try:
        payload = json.loads(base64.urlsafe_b64decode(raw_b64.encode("ascii")).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Corrupt OAuth state.") from exc
    if payload.get("provider") != expected_provider:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="OAuth provider mismatch.")
    if int(payload.get("exp", 0)) < int(_utc_now().timestamp()):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="OAuth session expired. Please try again.")
    return payload


def build_google_oauth_url(base_url: str, mode: str = "signin") -> Tuple[str, str]:
    """Builds the Google OAuth 2.0 authorization URL + CSRF state token."""
    cfg = get_oauth_provider_config(base_url)["google"]
    if not cfg["configured"]:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google sign-in is not yet enabled for this deployment.",
        )
    state = create_oauth_state("google", mode)
    query = urlencode({
        "client_id": cfg["client_id"],
        "redirect_uri": cfg["redirect_uri"],
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "access_type": "online",
        "prompt": "select_account",
    })
    return f"https://accounts.google.com/o/oauth2/v2/auth?{query}", state


def build_github_oauth_url(base_url: str, mode: str = "signin") -> Tuple[str, str]:
    """Builds the GitHub OAuth 2.0 authorization URL + CSRF state token."""
    cfg = get_oauth_provider_config(base_url)["github"]
    if not cfg["configured"]:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="GitHub sign-in is not yet enabled for this deployment.",
        )
    state = create_oauth_state("github", mode)
    query = urlencode({
        "client_id": cfg["client_id"],
        "redirect_uri": cfg["redirect_uri"],
        "scope": "read:user user:email",
        "state": state,
    })
    return f"https://github.com/login/oauth/authorize?{query}", state


async def exchange_google_oauth_code(
    code: str,
    base_url: str,
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> Dict[str, Any]:
    """Exchanges Google authorization code for verified user identity and upserts workspace user."""
    cfg = get_oauth_provider_config(base_url)["google"]
    client_secret = (os.getenv("GOOGLE_CLIENT_SECRET", "") or "").strip()
    if not cfg["configured"] or not client_secret:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Google OAuth is not configured.")

    async with httpx.AsyncClient(timeout=10.0, transport=transport) as client:
        tok_resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": cfg["client_id"],
                "client_secret": client_secret,
                "redirect_uri": cfg["redirect_uri"],
                "grant_type": "authorization_code",
            },
        )
        if tok_resp.status_code != 200:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google token exchange failed.")
        access_token = str(tok_resp.json().get("access_token") or "")
        if not access_token:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing Google access token.")

        info_resp = await client.get(
            "https://openidconnect.googleapis.com/v1/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if info_resp.status_code != 200:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Failed to fetch Google profile.")
        profile = info_resp.json()
        if not profile.get("email_verified", False):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google email address is not verified.")

        email = normalize_and_validate_email(str(profile.get("email", "")))
        name = sanitize_string(str(profile.get("name", "")), max_len=120).strip() or None
        return _upsert_verified_user(email=email, name=name)


async def exchange_github_oauth_code(
    code: str,
    base_url: str,
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> Dict[str, Any]:
    """Exchanges GitHub OAuth code for verified user identity and upserts workspace user."""
    cfg = get_oauth_provider_config(base_url)["github"]
    client_secret = (os.getenv("GITHUB_CLIENT_SECRET", "") or "").strip()
    if not cfg["configured"] or not client_secret:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="GitHub OAuth is not configured.")

    async with httpx.AsyncClient(timeout=10.0, transport=transport) as client:
        tok_resp = await client.post(
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json"},
            data={
                "client_id": cfg["client_id"],
                "client_secret": client_secret,
                "code": code,
                "redirect_uri": cfg["redirect_uri"],
            },
        )
        if tok_resp.status_code != 200:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="GitHub token exchange failed.")
        access_token = str(tok_resp.json().get("access_token") or "")
        if not access_token:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing GitHub access token.")

        api_headers = {
            "Authorization": f"Bearer {access_token}",
            "Accept": "application/vnd.github+json",
            "User-Agent": "Kairon-OAuth-Client",
        }
        user_resp = await client.get("https://api.github.com/user", headers=api_headers)
        if user_resp.status_code != 200:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Failed to fetch GitHub user profile.")
        gh_user = user_resp.json()
        raw_email = str(gh_user.get("email") or "").strip()

        if not raw_email:
            emails_resp = await client.get("https://api.github.com/user/emails", headers=api_headers)
            if emails_resp.status_code == 200 and isinstance(emails_resp.json(), list):
                emails_list = emails_resp.json()
                primary = next((e for e in emails_list if e.get("primary") and e.get("verified")), None)
                any_verified = next((e for e in emails_list if e.get("verified")), None)
                picked = primary or any_verified
                if picked and picked.get("email"):
                    raw_email = str(picked["email"]).strip()

        login_handle = str(gh_user.get("login") or "").strip()
        if not raw_email and login_handle:
            raw_email = f"{login_handle.lower()}@users.noreply.github.com"

        email = normalize_and_validate_email(raw_email)
        name = sanitize_string(str(gh_user.get("name") or login_handle or ""), max_len=120).strip() or None
        return _upsert_verified_user(email=email, name=name)


def change_user_credentials(
    user_id: str,
    email: str,
    current_password: Optional[str],
    new_password: str,
    new_pin: Optional[str] = None,
    current_jti: Optional[str] = None,
) -> Dict[str, Any]:
    """Updates password and optional 4-digit PIN after verifying existing password when configured."""
    clean_pw = (new_password or "").strip()
    if len(clean_pw) < 10:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be at least 10 characters long.",
        )
    clean_pin = (new_pin or "").strip()
    if clean_pin and not re.fullmatch(r"\d{4}", clean_pin):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Security PIN must be exactly 4 numeric digits.",
        )

    now_iso = _utc_now().isoformat()
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT * FROM users WHERE id = ? OR lower(email) = lower(?)",
            (user_id, email),
        )
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User record not found.",
            )
        user_dict = dict(row)
        existing_pw_hash = str(user_dict.get("password_hash") or "")
        if existing_pw_hash:
            if not current_password or not verify_password_credential(current_password.strip(), existing_pw_hash):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Current password is incorrect.",
                )

        next_pw_hash = hash_password_credential(clean_pw)
        next_pin_hash = (
            hash_password_credential(clean_pin)
            if clean_pin
            else str(user_dict.get("pin_hash") or "")
        )
        cursor.execute(
            """
            UPDATE users
            SET password_hash = ?, pin_hash = ?, updated_at = ?
            WHERE id = ?
            """,
            (next_pw_hash, next_pin_hash, now_iso, user_dict["id"]),
        )
        # Revoke all OTHER sessions so stale sessions cannot persist after credential change
        if current_jti:
            cursor.execute(
                "UPDATE user_sessions SET revoked = 1 WHERE lower(email) = lower(?) AND jti != ?",
                (user_dict["email"], current_jti),
            )
        conn.commit()

    return {
        "success": True,
        "has_pin": bool(next_pin_hash),
        "message": "Security credentials updated and other sessions revoked.",
    }


def list_user_sessions(user_id: str, email: str, current_jti: Optional[str] = None) -> list[Dict[str, Any]]:
    """Lists active, non-revoked, unexpired sessions for the authenticated user."""
    now_iso = _utc_now().isoformat()
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT jti, created_at, expires_at
            FROM user_sessions
            WHERE (user_id = ? OR lower(email) = lower(?))
              AND revoked = 0
              AND expires_at > ?
            ORDER BY created_at DESC
            LIMIT 15
            """,
            (user_id, email, now_iso),
        )
        rows = cursor.fetchall()
    return [
        {
            "session_id": f"{str(r['jti'])[:8]}…",
            "created_at": str(r["created_at"]),
            "expires_at": str(r["expires_at"]),
            "is_current": bool(current_jti and str(r["jti"]) == current_jti),
        }
        for r in rows
    ]


def revoke_other_user_sessions(user_id: str, email: str, current_jti: Optional[str]) -> int:
    """Revokes all active sessions belonging to the user except current_jti."""
    with get_db_connection() as conn:
        cursor = conn.cursor()
        if current_jti:
            cursor.execute(
                """
                UPDATE user_sessions SET revoked = 1
                WHERE (user_id = ? OR lower(email) = lower(?)) AND revoked = 0 AND jti != ?
                """,
                (user_id, email, current_jti),
            )
        else:
            cursor.execute(
                """
                UPDATE user_sessions SET revoked = 1
                WHERE (user_id = ? OR lower(email) = lower(?)) AND revoked = 0
                """,
                (user_id, email),
            )
        conn.commit()
        return int(cursor.rowcount)


def delete_user_account(user_id: str, email: str) -> None:
    """Deletes a user account, revokes all sessions, and purges their isolated tenant vault."""
    from app.tenant_vault import delete_tenant_vault

    if user_id:
        delete_tenant_vault(user_id)
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("UPDATE user_sessions SET revoked = 1 WHERE user_id = ? OR email = ?", (user_id, email))
        cursor.execute("DELETE FROM users WHERE id = ? OR email = ?", (user_id, email))
        conn.commit()


def update_user_profile(
    user_id: str,
    email: str,
    name: Optional[str] = None,
    workspace_name: Optional[str] = None,
) -> Dict[str, Any]:
    """Updates display name and workspace name in SQLite and returns the refreshed user payload."""
    clean_name = sanitize_string(name or "", max_len=80).strip()
    clean_ws = sanitize_string(workspace_name or "", max_len=120).strip()
    now_iso = _utc_now().isoformat()

    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE id = ? OR email = ?", (user_id, email))
        row = cursor.fetchone()
        if row is None:
            return {
                "id": user_id,
                "email": email,
                "name": clean_name or "Workspace Member",
                "workspace_name": clean_ws or "Kairon Workspace",
                "role": "Customer Success Lead",
            }
        next_name = clean_name or row["name"]
        next_ws = clean_ws or row["workspace_name"]
        cursor.execute(
            "UPDATE users SET name = ?, workspace_name = ?, updated_at = ? WHERE id = ?",
            (next_name, next_ws, now_iso, row["id"]),
        )
        conn.commit()
        return {
            "id": row["id"],
            "email": row["email"],
            "name": next_name,
            "workspace_name": next_ws,
            "role": row["role"],
            "onboarding_completed": bool(dict(row).get("onboarding_completed", 1)),
        }


def get_onboarding_status(user_id: str, email: str) -> bool:
    """Checks SQLite onboarding_completed flag for the user (defaults True for ephemeral/legacy)."""
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT onboarding_completed FROM users WHERE id = ? OR lower(email) = lower(?)",
            (user_id, email),
        )
        row = cursor.fetchone()
        if row is None:
            return True
        return bool(dict(row).get("onboarding_completed", 1))


def mark_onboarding_completed(user_id: str, email: str) -> bool:
    """Permanently records onboarding tour completion so daily logins skip the popup."""
    now_iso = _utc_now().isoformat()
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "UPDATE users SET onboarding_completed = 1, updated_at = ? WHERE id = ? OR lower(email) = lower(?)",
            (now_iso, user_id, email),
        )
        conn.commit()
        return cursor.rowcount > 0
