"""Comprehensive verification tests for Kairon CSPRNG OTP, email dispatch, and session security."""

import json
import os
import sqlite3
from collections import Counter
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi.testclient import TestClient

from app import auth_service
from app.database import get_db_connection, init_db
from app.mailer import EmailDeliveryError, build_otp_email_content, send_otp_email
from app.main import app
from app.security import SESSION_COOKIE_NAME


@pytest.fixture()
def isolated_env(tmp_path, monkeypatch):
    db_file = tmp_path / "kairon_test.db"
    monkeypatch.setenv("DB_PATH", str(db_file))
    monkeypatch.setenv("ENV", "production")
    monkeypatch.setenv("OTP_HMAC_SECRET", "test-hmac-secret-9b4f8c2a1d3e7f60")
    monkeypatch.setenv("JWT_SECRET", "test-jwt-secret-7a1c3e5f9d2b4a6c8e0f1a2b")
    monkeypatch.setenv("JWT_EXPIRY_MINUTES", "60")
    monkeypatch.setenv("COOKIE_SECURE", "false")
    monkeypatch.setenv("EMAIL_PROVIDER", "resend")
    monkeypatch.setenv("EMAIL_API_KEY", "re_test_valid_mock_key")
    monkeypatch.setenv("EMAIL_DOMAIN", "yourdomain.com")
    monkeypatch.setenv("EMAIL_FROM_NAME", "Kairon")
    monkeypatch.setenv("EMAIL_FROM_ADDRESS", "no-reply@yourdomain.com")
    monkeypatch.delenv("EMAIL_REPLY_TO", raising=False)

    # Reset per-IP OTP limiters cleanly for deterministic testing
    auth_service.otp_ip_request_limiter.requests.clear()
    auth_service.otp_ip_verify_limiter.requests.clear()
    init_db()
    return db_file


def test_csprng_10000_otp_codes_statistical_integrity():
    """Generates 10,000 OTP codes and verifies entropy, zero-padding, and absence of patterns/defaults."""
    codes = [auth_service.generate_otp_code() for _ in range(10_000)]
    assert len(codes) == 10_000

    # Every code must be strictly 6 numeric characters (000000 - 999999)
    assert all(len(c) == 6 and c.isdigit() for c in codes)

    # Must include leading-zero codes (~10% expected in uniform 000000-999999)
    leading_zero_count = sum(1 for c in codes if c.startswith("0"))
    assert 800 < leading_zero_count < 1200, f"Unexpected leading-zero count: {leading_zero_count}"

    # Should not contain constant/fixed values or tiny unique sets (birthday expectation ~9950)
    unique_count = len(set(codes))
    assert unique_count > 9850, f"Low uniqueness detected: {unique_count}/10000"
    assert "123456" not in codes[:50]  # Sanity non-constant

    # Verify roughly uniform digit frequency (chi-square < 40 per position for 9 df)
    for pos in range(6):
        counts = Counter(c[pos] for c in codes)
        assert len(counts) == 10
        expected = 1000.0
        chi_sq = sum(((counts[str(d)] - expected) ** 2) / expected for d in range(10))
        assert chi_sq < 40.0, f"Position {pos} failed chi-square uniformity: {chi_sq}"


@pytest.mark.anyio
async def test_transactional_email_payload_and_graceful_failure(isolated_env):
    """Verifies Kairon sender headers, zero personal/Google content, and graceful error handling."""
    captured = {}

    async def mock_handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("authorization")
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(200, json={"id": "msg_kairon_123"})

    transport = httpx.MockTransport(mock_handler)
    code = "048291"
    res = await send_otp_email("alice@company.com", code, expires_minutes=10, transport=transport)
    assert res["delivered"] is True
    assert captured["url"] == "https://api.resend.com/emails"
    assert captured["auth"] == "Bearer re_test_valid_mock_key"

    body = captured["body"]
    assert body["from"] == "Kairon <no-reply@yourdomain.com>"
    assert body["to"] == ["alice@company.com"]
    assert "reply_to" not in body  # Reply-To omitted when EMAIL_REPLY_TO unset
    assert body["subject"] == "Your Kairon verification code"
    assert code not in body["subject"]

    combined = (body["text"] + "\n" + body["html"]).lower()
    assert "kairon" in combined
    assert "0 4 8 2 9 1" in combined
    assert "this code expires in 10 minutes" in combined
    assert "never share this code. kairon will never ask for it" in combined
    assert "if you didn't request this, you can ignore this email" in combined
    assert "google" not in combined
    assert "gmail" not in combined
    assert "jalpatel798" not in combined
    assert "g-" not in combined

    # Provider failure must raise friendly EmailDeliveryError without leaking secret or code
    async def failing_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"error": "upstream down"})

    with pytest.raises(EmailDeliveryError) as exc_info:
        await send_otp_email("alice@company.com", code, transport=httpx.MockTransport(failing_handler))
    assert code not in str(exc_info.value)
    assert "re_test_valid_mock_key" not in str(exc_info.value)


@pytest.mark.anyio
async def test_otp_lifecycle_invalidation_expiry_lockout_ratelimits_and_zero_plaintext(isolated_env, capsys):
    """Proves DB hashing, old-code invalidation, single-use, expiry, 5-attempt lockout, rate limits, and zero plaintext in DB/logs."""
    sent_codes = []

    async def capture_mail(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content.decode("utf-8"))
        # Extract 6 spaced digits from text body for test assertions only
        for line in payload["text"].splitlines():
            stripped = line.strip().replace(" ", "")
            if len(stripped) == 6 and stripped.isdigit():
                sent_codes.append(stripped)
        return httpx.Response(200, json={"id": f"msg_{len(sent_codes)}"})

    transport = httpx.MockTransport(capture_mail)
    email = "Security.Test@Company.com"
    normalized = "security.test@company.com"

    # 1. Request first OTP
    res1 = await auth_service.request_otp_challenge(email, "10.0.0.1", purpose="login", transport=transport)
    assert res1["success"] is True
    assert "code" not in res1
    code1 = sent_codes[-1]

    # Verify DB stores ONLY HMAC hash and ZERO plaintext code
    raw_bytes = isolated_env.read_bytes()
    assert code1.encode("utf-8") not in raw_bytes, "Plaintext OTP found in SQLite file!"

    with get_db_connection() as conn:
        row = conn.execute("SELECT * FROM otp_challenges WHERE email = ?", (normalized,)).fetchone()
        assert row is not None
        assert len(row["code_hash"]) == 64
        assert row["code_hash"] != code1
        assert row["used"] == 0
        assert row["invalidated"] == 0

    # Verify production logs do NOT print plaintext OTP
    out = capsys.readouterr().out
    assert code1 not in out

    # 2. Immediate second request is blocked by 60s cooldown
    with pytest.raises(Exception) as cooldown_err:
        await auth_service.request_otp_challenge(email, "10.0.0.1", transport=transport)
    assert cooldown_err.value.status_code == 429

    # Bypass cooldown timestamp in DB to test old code invalidation cleanly
    with get_db_connection() as conn:
        past = (datetime.now(timezone.utc) - timedelta(seconds=65)).isoformat()
        conn.execute("UPDATE otp_request_events SET created_at = ?", (past,))
        conn.commit()

    # 3. Request new OTP -> immediately invalidates old unused code
    await auth_service.request_otp_challenge(email, "10.0.0.1", transport=transport)
    code2 = sent_codes[-1]
    assert code1 != code2

    with pytest.raises(Exception) as old_err:
        auth_service.verify_otp_challenge(email, code1, "10.0.0.1")
    assert old_err.value.status_code == 400

    # Reset cooldown and issue fresh challenge (code2b) so we test full 5 wrong attempts from 0
    with get_db_connection() as conn:
        past = (datetime.now(timezone.utc) - timedelta(seconds=65)).isoformat()
        conn.execute("UPDATE otp_request_events SET created_at = ?", (past,))
        conn.commit()
    await auth_service.request_otp_challenge(email, "10.0.0.1", transport=transport)
    code2b = sent_codes[-1]

    # 4. Wrong attempt lockout (5 wrong attempts invalidate challenge)
    for _ in range(4):
        wrong = "000000" if code2b != "000000" else "999999"
        with pytest.raises(Exception) as bad_err:
            auth_service.verify_otp_challenge(email, wrong, "10.0.0.1")
        assert bad_err.value.status_code == 400

    # 5th wrong attempt triggers 429 lockout
    wrong = "000000" if code2b != "000000" else "999999"
    with pytest.raises(Exception) as lock_err:
        auth_service.verify_otp_challenge(email, wrong, "10.0.0.1")
    assert lock_err.value.status_code == 429

    # Even submitting the real code2b now must fail because challenge is locked/invalidated
    with pytest.raises(Exception) as post_lock_err:
        auth_service.verify_otp_challenge(email, code2b, "10.0.0.1")
    assert post_lock_err.value.status_code == 400

    # 5. Test expiry (10-minute TTL)
    with get_db_connection() as conn:
        past = (datetime.now(timezone.utc) - timedelta(seconds=65)).isoformat()
        conn.execute("UPDATE otp_request_events SET created_at = ?", (past,))
        conn.commit()

    await auth_service.request_otp_challenge(email, "10.0.0.1", transport=transport)
    code3 = sent_codes[-1]
    with get_db_connection() as conn:
        expired_iso = (datetime.now(timezone.utc) - timedelta(seconds=1)).isoformat()
        conn.execute("UPDATE otp_challenges SET expires_at = ? WHERE used = 0 AND invalidated = 0", (expired_iso,))
        conn.commit()

    with pytest.raises(Exception) as exp_err:
        auth_service.verify_otp_challenge(email, code3, "10.0.0.1")
    assert exp_err.value.status_code == 400
    assert "expired" in exp_err.value.detail.lower()

    # 6. Test hourly per-email cap (max 5/hour: 4 sent above -> 5th succeeds, 6th returns 429)
    with get_db_connection() as conn:
        past = (datetime.now(timezone.utc) - timedelta(seconds=65)).isoformat()
        conn.execute("UPDATE otp_request_events SET created_at = ?", (past,))
        conn.commit()
    await auth_service.request_otp_challenge(email, "10.0.0.1", transport=transport)

    with get_db_connection() as conn:
        past = (datetime.now(timezone.utc) - timedelta(seconds=65)).isoformat()
        conn.execute("UPDATE otp_request_events SET created_at = ?", (past,))
        conn.commit()

    with pytest.raises(Exception) as hourly_err:
        await auth_service.request_otp_challenge(email, "10.0.0.1", transport=transport)
    assert hourly_err.value.status_code == 429
    assert "5 verification requests per hour" in hourly_err.value.detail

    # 7. Verify latest valid code (code5) succeeds once, then single-use prevents replay
    code5 = sent_codes[-1]
    user = auth_service.verify_otp_challenge(email, code5, "10.0.0.1")
    assert user["email"] == normalized
    assert user["email_verified"] is True

    with pytest.raises(Exception) as replay_err:
        auth_service.verify_otp_challenge(email, code5, "10.0.0.1")
    assert replay_err.value.status_code == 400


def test_full_end_to_end_otp_login_session_protected_route_and_logout(isolated_env, monkeypatch):
    """Full end-to-end test: unauth rejected -> email -> OTP verify -> HttpOnly cookie -> protected route -> logout -> rejected."""
    captured_codes = []

    async def mock_send_otp_email(to_email: str, code: str, expires_minutes: int = 10, transport=None):
        captured_codes.append(code)
        return {"delivered": True, "provider": "resend", "mode": "transactional_api"}

    monkeypatch.setattr(auth_service, "send_otp_email", mock_send_otp_email)

    client = TestClient(app)

    # 1. Protected routes must reject unauthenticated calls
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/accounts").status_code == 401
    assert client.get("/api/reviews").status_code == 401

    # 2. Request OTP via HTTP API (returns generic response, never the code)
    req_resp = client.post("/api/auth/otp/request", json={"email": "Founder@AcmeSaaS.io", "purpose": "login"})
    assert req_resp.status_code == 200
    req_data = req_resp.json()
    assert req_data["success"] is True
    assert "code" not in req_data
    assert len(captured_codes) == 1
    issued_code = captured_codes[0]

    # 3. Verify OTP via HTTP API -> issues HttpOnly SameSite=lax JWT session cookie
    verify_resp = client.post(
        "/api/auth/otp/verify",
        json={"email": "Founder@AcmeSaaS.io", "code": issued_code, "name": "Jane Founder"},
    )
    assert verify_resp.status_code == 200
    verify_data = verify_resp.json()
    assert verify_data["authenticated"] is True
    assert verify_data["user"]["email"] == "founder@acmesaas.io"
    assert SESSION_COOKIE_NAME in verify_resp.cookies

    set_cookie_header = verify_resp.headers.get("set-cookie", "").lower()
    assert "httponly" in set_cookie_header
    assert "samesite=lax" in set_cookie_header

    # 4. Access protected endpoints using the session cookie
    me_resp = client.get("/api/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["user"]["email"] == "founder@acmesaas.io"

    accounts_resp = client.get("/api/accounts")
    assert accounts_resp.status_code == 200

    # Save cookie value to prove server-side JTI revocation even if attacker replays raw cookie
    saved_cookie = verify_resp.cookies[SESSION_COOKIE_NAME]

    # 5. Logout revokes session server-side & clears cookie
    logout_resp = client.post("/api/auth/logout")
    assert logout_resp.status_code == 200
    assert logout_resp.json()["authenticated"] is False

    # 6. Protected route fails after logout (both with cleared client cookies AND replayed cookie!)
    assert client.get("/api/auth/me").status_code == 401
    replay_client = TestClient(app)
    replay_client.cookies.set(SESSION_COOKIE_NAME, saved_cookie)
    replayed_resp = replay_client.get("/api/auth/me")
    assert replayed_resp.status_code == 401
