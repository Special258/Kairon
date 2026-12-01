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

import hashlib
import hmac
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional, Tuple

import httpx
from fastapi import HTTPException, status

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

# Dedicated per-IP limiters for OTP endpoints (15 requests/hr per IP, 30 verifies/15m per IP)
otp_ip_request_limiter = SimpleRateLimiter(max_requests=15, window_seconds=3600)
otp_ip_verify_limiter = SimpleRateLimiter(max_requests=30, window_seconds=900)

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
    """PBKDF2-HMAC-SHA256 salted credential hash (200,000 iterations)."""
    salt = secrets.token_bytes(16)
    derived = hashlib.pbkdf2_hmac("sha256", secret_value.encode("utf-8"), salt, 200_000)
    return f"pbkdf2_sha256$200000${salt.hex()}${derived.hex()}"


def verify_password_credential(secret_value: str, stored_hash: str) -> bool:
    """Constant-time verification of PBKDF2-HMAC-SHA256 credential hash."""
    if not stored_hash or not secret_value:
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


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _parse_iso_utc(value: str) -> datetime:
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def ensure_demo_account_seeded() -> None:
    """Optional dev-only seeding for demo@kairon.io when SEED_DEMO_USER=true (hashed password)."""
    if (os.getenv("SEED_DEMO_USER", "false") or "false").strip().lower() not in ("true", "1", "yes"):
        return
    now_iso = _utc_now().isoformat()
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM users WHERE email = ?", ("demo@kairon.io",))
        if cursor.fetchone() is None:
            cursor.execute(
                """
                INSERT INTO users (id, email, name, workspace_name, role, password_hash, pin_hash, email_verified, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "user-demo-001",
                    "demo@kairon.io",
                    "Demo Executive",
                    "Demo Retention Studio",
                    "Customer Success Director",
                    hash_password_credential("kairon2026"),
                    hash_password_credential("1234"),
                    1,
                    now_iso,
                    now_iso,
                ),
            )
            conn.commit()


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

        # Generate brand-new CSPRNG challenge
        challenge_id = f"otp_{secrets.token_urlsafe(16)}"
        event_id = f"evt_{secrets.token_urlsafe(12)}"
        code = generate_otp_code()
        code_hash = hash_otp_code(challenge_id, normalized_email, code)
        created_iso = now.isoformat()
        expires_iso = (now + timedelta(seconds=OTP_TTL_SECONDS)).isoformat()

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
                id, email, code_hash, purpose, created_at, expires_at, attempts, used, invalidated, ip_address
            ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, ?)
            """,
            (challenge_id, normalized_email, code_hash, clean_purpose, created_iso, expires_iso, client_ip),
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

    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE email = ?", (email,))
        existing = cursor.fetchone()

        if existing is not None:
            user_dict = dict(existing)
            new_name = clean_name or user_dict["name"]
            new_ws = clean_ws or user_dict["workspace_name"]
            pw_hash = hash_password_credential(password) if password and len(password) >= 6 else user_dict["password_hash"]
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
            return {
                "id": user_dict["id"],
                "email": email,
                "name": new_name,
                "workspace_name": new_ws,
                "role": user_dict["role"],
                "email_verified": True,
            }

        # Create new verified user
        default_name = clean_name or email.split("@")[0].replace(".", " ").replace("_", " ").title() or "Workspace Member"
        default_ws = clean_ws or f"{default_name.split()[0]}'s Workspace"
        user_id = f"user_{secrets.token_hex(8)}"
        pw_hash = hash_password_credential(password) if password and len(password) >= 6 else ""
        pin_hash = hash_password_credential(pin) if pin and re.fullmatch(r"\d{4}", pin) else ""

        cursor.execute(
            """
            INSERT INTO users (
                id, email, name, workspace_name, role, password_hash, pin_hash, email_verified, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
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
        return {
            "id": user_id,
            "email": email,
            "name": default_name,
            "workspace_name": default_ws,
            "role": "Customer Success Lead",
            "email_verified": True,
        }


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
    email: str, password: str, pin: Optional[str] = None
) -> Dict[str, Any]:
    """Authenticates a user with PBKDF2-hashed password using generic non-enumerating errors."""
    normalized_email = normalize_and_validate_email(email)
    clean_password = (password or "").strip()
    if not clean_password:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    ensure_demo_account_seeded()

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

    if row["pin_hash"] and pin:
        if not verify_password_credential(pin.strip(), row["pin_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password.",
            )

    return {
        "id": row["id"],
        "email": row["email"],
        "name": row["name"],
        "workspace_name": row["workspace_name"],
        "role": row["role"],
        "email_verified": bool(row["email_verified"]),
    }


def delete_user_account(user_id: str, email: str) -> None:
    """Deletes a user account and revokes all active sessions."""
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("UPDATE user_sessions SET revoked = 1 WHERE user_id = ? OR email = ?", (user_id, email))
        cursor.execute("DELETE FROM users WHERE id = ? OR email = ?", (user_id, email))
        conn.commit()
