"""Comprehensive verification tests for Kairon CSPRNG OTP, email dispatch, and session security."""

import json
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any, Dict

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app import auth_service
from app.database import get_db_connection, init_db
from app.mailer import EmailDeliveryError, send_otp_email
from app.main import app
from app.security import SESSION_COOKIE_NAME, rate_limiter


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

    # Reset per-IP limiters cleanly before & after isolated tests so downstream suites stay deterministic
    auth_service.otp_ip_request_limiter.requests.clear()
    auth_service.otp_ip_verify_limiter.requests.clear()
    auth_service.login_ip_limiter.requests.clear()
    rate_limiter.requests.clear()
    init_db()
    yield db_file
    rate_limiter.requests.clear()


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
    captured: Dict[str, Any] = {}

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
    with pytest.raises(HTTPException) as cooldown_err:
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

    with pytest.raises(HTTPException) as old_err:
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
        with pytest.raises(HTTPException) as bad_err:
            auth_service.verify_otp_challenge(email, wrong, "10.0.0.1")
        assert bad_err.value.status_code == 400

    # 5th wrong attempt triggers 429 lockout
    wrong = "000000" if code2b != "000000" else "999999"
    with pytest.raises(HTTPException) as lock_err:
        auth_service.verify_otp_challenge(email, wrong, "10.0.0.1")
    assert lock_err.value.status_code == 429

    # Even submitting the real code2b now must fail because challenge is locked/invalidated
    with pytest.raises(HTTPException) as post_lock_err:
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

    with pytest.raises(HTTPException) as exp_err:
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

    with pytest.raises(HTTPException) as hourly_err:
        await auth_service.request_otp_challenge(email, "10.0.0.1", transport=transport)
    assert hourly_err.value.status_code == 429
    assert "5 verification requests per hour" in hourly_err.value.detail

    # 7. Verify latest valid code (code5) succeeds once, then single-use prevents replay
    code5 = sent_codes[-1]
    user = auth_service.verify_otp_challenge(email, code5, "10.0.0.1")
    assert user["email"] == normalized
    assert user["email_verified"] is True

    with pytest.raises(HTTPException) as replay_err:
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


def test_password_login_enforces_pin_when_configured(isolated_env, monkeypatch):
    """Accounts configured with a 4-digit PIN must reject logins missing or supplying an invalid PIN."""
    captured_codes: list[str] = []

    async def mock_send_otp_email(to_email: str, code: str, expires_minutes: int = 10, transport=None):
        captured_codes.append(code)
        return {"delivered": True, "provider": "resend", "mode": "transactional_api"}

    monkeypatch.setattr(auth_service, "send_otp_email", mock_send_otp_email)

    client = TestClient(app)
    assert client.post("/api/auth/otp/request", json={"email": "pinuser@kairon.io", "purpose": "signup"}).status_code == 200
    verify_resp = client.post(
        "/api/auth/otp/verify",
        json={
            "email": "pinuser@kairon.io",
            "code": captured_codes[-1],
            "name": "PIN Guarded User",
            "password": "StrongPassword!2026",
            "pin": "4829",
        },
    )
    assert verify_resp.status_code == 200

    login_client = TestClient(app)
    # Omitting PIN or sending empty/wrong PIN must fail 401
    assert login_client.post("/api/auth/login", json={"email": "pinuser@kairon.io", "password": "StrongPassword!2026"}).status_code == 401
    assert login_client.post("/api/auth/login", json={"email": "pinuser@kairon.io", "password": "StrongPassword!2026", "pin": ""}).status_code == 401
    assert login_client.post("/api/auth/login", json={"email": "pinuser@kairon.io", "password": "StrongPassword!2026", "pin": "0000"}).status_code == 401

    # Valid password + exact PIN succeeds
    ok_resp = login_client.post("/api/auth/login", json={"email": "pinuser@kairon.io", "password": "StrongPassword!2026", "pin": "4829"})
    assert ok_resp.status_code == 200
    assert ok_resp.json()["authenticated"] is True


def test_otp_backed_password_reset_revokes_prior_sessions(isolated_env, monkeypatch):
    """OTP password reset updates credentials in SQLite, revokes old cookies, and allows new login."""
    captured_codes: list[str] = []

    async def mock_send_otp_email(to_email: str, code: str, expires_minutes: int = 10, transport=None):
        captured_codes.append(code)
        return {"delivered": True, "provider": "resend", "mode": "transactional_api"}

    monkeypatch.setattr(auth_service, "send_otp_email", mock_send_otp_email)
    monkeypatch.setattr(auth_service, "OTP_RESEND_COOLDOWN_SECONDS", 0)

    client = TestClient(app)
    assert client.post("/api/auth/otp/request", json={"email": "resetuser@gmail.com", "purpose": "signup"}).status_code == 200
    v_resp = client.post(
        "/api/auth/otp/verify",
        json={
            "email": "resetuser@gmail.com",
            "code": captured_codes[-1],
            "name": "Gmail Reset User",
            "password": "OldPassword123",
            "pin": "1111",
        },
    )
    assert v_resp.status_code == 200
    prior_cookie = v_resp.cookies[SESSION_COOKIE_NAME]

    # Request reset OTP
    assert client.post("/api/auth/otp/request", json={"email": "resetuser@gmail.com", "purpose": "login"}).status_code == 200
    reset_code = captured_codes[-1]

    # Wrong OTP fails
    bad_reset = client.post(
        "/api/auth/password/reset",
        json={"email": "resetuser@gmail.com", "code": "000000", "new_password": "NewPassword456", "new_pin": "9876"},
    )
    assert bad_reset.status_code == 400

    # Valid OTP updates credentials
    good_reset = client.post(
        "/api/auth/password/reset",
        json={"email": "resetuser@gmail.com", "code": reset_code, "new_password": "NewPassword456", "new_pin": "9876"},
    )
    assert good_reset.status_code == 200
    assert good_reset.json()["success"] is True

    # Old session cookie is revoked after reset
    stale_client = TestClient(app)
    stale_client.cookies.set(SESSION_COOKIE_NAME, prior_cookie)
    assert stale_client.get("/api/auth/me").status_code == 401

    # Old password rejected, new password + new PIN accepted
    fresh_client = TestClient(app)
    assert fresh_client.post("/api/auth/login", json={"email": "resetuser@gmail.com", "password": "OldPassword123", "pin": "1111"}).status_code == 401
    assert fresh_client.post("/api/auth/login", json={"email": "resetuser@gmail.com", "password": "NewPassword456", "pin": "9876"}).status_code == 200


def test_signup_and_google_authorize_issue_valid_sessions(isolated_env):
    """Direct signup & Google/Gmail Workspace authorization mint verified HttpOnly cookies."""
    client = TestClient(app)

    # 1. Signup sets cookie & blocks duplicate signup
    s_resp = client.post(
        "/api/auth/signup",
        json={
            "email": "newfounder@kairon.io",
            "password": "FounderPassword99",
            "pin": "5678",
            "name": "New Founder",
            "workspace_name": "Founder Studio",
        },
    )
    assert s_resp.status_code == 200
    assert s_resp.json()["authenticated"] is True
    assert SESSION_COOKIE_NAME in s_resp.cookies
    assert client.get("/api/auth/me").status_code == 200

    dup_resp = client.post(
        "/api/auth/signup",
        json={
            "email": "newfounder@kairon.io",
            "password": "FounderPassword99",
            "pin": "5678",
            "name": "New Founder",
        },
    )
    assert dup_resp.status_code == 409

    # 2. Gmail / Google authorization issues a genuine authenticated session
    g_client = TestClient(app)
    g_resp = g_client.post(
        "/api/auth/google/authorize",
        json={"email": "jalpatel798@gmail.com", "name": "Jal Patel"},
    )
    assert g_resp.status_code == 200
    assert g_resp.json()["user"]["email"] == "jalpatel798@gmail.com"
    assert SESSION_COOKIE_NAME in g_resp.cookies
    assert g_client.get("/api/auth/me").status_code == 200


@pytest.mark.anyio
async def test_per_email_unique_non_repeating_otp_algorithm(isolated_env, monkeypatch):
    """Proves unique non-repeating OTP issuance across individual email IDs with zero plaintext stored."""
    issued_by_email: Dict[str, list[str]] = {}

    async def capture_send(to_email: str, code: str, expires_minutes: int = 10, transport=None):
        issued_by_email.setdefault(to_email, []).append(code)
        return {"delivered": True, "provider": "resend", "mode": "transactional_api"}

    monkeypatch.setattr(auth_service, "send_otp_email", capture_send)
    monkeypatch.setattr(auth_service, "OTP_RESEND_COOLDOWN_SECONDS", 0)
    monkeypatch.setattr(auth_service, "OTP_MAX_EMAIL_REQUESTS_PER_HOUR", 50)

    emails = [
        "alice@gmail.com",
        "bob@gmail.com",
        "carol@enterprise.io",
        "dave@outlook.com",
        "eve@company.org",
    ]
    # Round 1: all active individual emails receive distinct codes
    for idx, em in enumerate(emails):
        res = await auth_service.request_otp_challenge(em, f"10.1.0.{idx+1}", purpose="login")
        assert res["success"] is True

    active_codes = [issued_by_email[em][0] for em in emails]
    assert len(set(active_codes)) == len(emails)

    # Subsequent rounds for an individual email never repeat its prior codes or collide with weak patterns
    for _round_idx in range(12):
        res = await auth_service.request_otp_challenge("alice@gmail.com", "10.1.0.99", purpose="login")
        assert res["success"] is True
        latest_code = issued_by_email["alice@gmail.com"][-1]
        assert not auth_service._is_weak_otp_pattern(latest_code)

    alice_codes = issued_by_email["alice@gmail.com"]
    assert len(alice_codes) == 13
    assert len(set(alice_codes)) == 13

    # Ensure DB stores only hashed fingerprints, never plaintext OTPs
    db_bytes = isolated_env.read_bytes()
    for codes in issued_by_email.values():
        for code in codes:
            assert code.encode("utf-8") not in db_bytes


@pytest.mark.anyio
async def test_smtp_gmail_dispatch_and_app_password_handling(isolated_env, monkeypatch):
    """Verifies SMTP/Gmail STARTTLS dispatch works cleanly when SMTP_USER and SMTP_PASSWORD are set."""
    from app import mailer

    sent_messages: list[Any] = []

    class FakeSMTP:
        def __init__(self, host: str, port: int, timeout: int = 12):
            self.host = host
            self.port = port
            self.tls_started = False
            self.logged_in: tuple[str, str] | None = None

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def ehlo(self):
            pass

        def starttls(self):
            self.tls_started = True

        def login(self, user: str, password: str):
            self.logged_in = (user, password)

        def send_message(self, msg: Any):
            sent_messages.append((self.host, self.port, self.tls_started, self.logged_in, msg))

    monkeypatch.setenv("EMAIL_PROVIDER", "smtp")
    monkeypatch.delenv("EMAIL_API_KEY", raising=False)
    monkeypatch.delenv("EMAIL_FROM_ADDRESS", raising=False)
    monkeypatch.setenv("SMTP_HOST", "smtp.gmail.com")
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setenv("SMTP_USER", "sender@gmail.com")
    monkeypatch.setenv("SMTP_PASSWORD", "abcd efgh ijkl mnop")
    monkeypatch.setattr(mailer.smtplib, "SMTP", FakeSMTP)

    res = await send_otp_email("recipient@gmail.com", "492817", expires_minutes=10)
    assert res["delivered"] is True
    assert res["mode"] == "smtp_tls"
    assert len(sent_messages) == 1
    host, port, tls_started, creds, msg = sent_messages[0]
    assert host == "smtp.gmail.com"
    assert port == 587
    assert tls_started is True
    assert creds == ("sender@gmail.com", "abcdefghijklmnop")
    assert msg["To"] == "recipient@gmail.com"
    plain_part = msg.get_body(preferencelist=("plain",))
    html_part = msg.get_body(preferencelist=("html",))
    assert plain_part is not None and "4 9 2 8 1 7" in plain_part.get_content()
    assert html_part is not None and "4 9 2 8 1 7" in html_part.get_content()


def test_profile_update_persists_name_and_remints_session(isolated_env):
    """Verifies PATCH /api/auth/profile updates SQLite user fields and refreshes session cookie."""
    tc = TestClient(app)
    res_signup = tc.post(
        "/api/auth/signup",
        json={
            "email": "csm@company.com",
            "password": "StrongPassword#1",
            "pin": "5192",
            "name": "Initial Name",
            "workspace_name": "Initial Studio",
        },
    )
    assert res_signup.status_code == 200

    res_patch = tc.patch(
        "/api/auth/profile",
        json={"name": "Updated Lead", "workspace_name": "Kairon Revenue Ops"},
    )
    assert res_patch.status_code == 200
    updated = res_patch.json()["user"]
    assert updated["name"] == "Updated Lead"
    assert updated["workspace_name"] == "Kairon Revenue Ops"

    res_me = tc.get("/api/auth/me")
    assert res_me.status_code == 200
    assert res_me.json()["user"]["name"] == "Updated Lead"
    assert res_me.json()["user"]["workspace_name"] == "Kairon Revenue Ops"


def test_delivery_status_credentials_change_sessions_and_preferences(isolated_env):
    """Verifies delivery-status diagnostics, credential/PIN rotation, session revocation, and scoped preferences."""
    tc1 = TestClient(app)
    ds = tc1.get("/api/auth/delivery-status")
    assert ds.status_code == 200
    ds_body = ds.json()
    assert "email_configured" in ds_body
    assert "delivery_mode" in ds_body
    assert "google_oauth_configured" in ds_body

    # Create account & sign in on a second client to yield 2 active sessions
    s_resp = tc1.post(
        "/api/auth/signup",
        json={
            "email": "securitylead@gmail.com",
            "password": "FirstPassword#1",
            "pin": "1122",
            "name": "Security Lead",
            "workspace_name": "SecOps",
        },
    )
    assert s_resp.status_code == 200

    tc2 = TestClient(app)
    l_resp = tc2.post(
        "/api/auth/login",
        json={
            "email": "securitylead@gmail.com",
            "password": "FirstPassword#1",
            "pin": "1122",
        },
    )
    assert l_resp.status_code == 200

    sess = tc2.get("/api/auth/sessions")
    assert sess.status_code == 200
    assert sess.json()["total_active"] >= 2

    # Wrong current password is rejected
    bad_rot = tc2.post(
        "/api/auth/credentials/change",
        json={
            "current_password": "WrongPassword",
            "new_password": "SecondPassword#2",
            "new_pin": "3344",
        },
    )
    assert bad_rot.status_code == 401

    # Valid credential rotation updates password+PIN and revokes tc1's session
    good_rot = tc2.post(
        "/api/auth/credentials/change",
        json={
            "current_password": "FirstPassword#1",
            "new_password": "SecondPassword#2",
            "new_pin": "3344",
        },
    )
    assert good_rot.status_code == 200
    assert good_rot.json()["has_pin"] is True
    assert tc1.get("/api/auth/me").status_code == 401
    assert tc2.get("/api/auth/me").status_code == 200

    # New session login requires updated password & PIN
    tc3 = TestClient(app)
    assert tc3.post("/api/auth/login", json={"email": "securitylead@gmail.com", "password": "SecondPassword#2", "pin": "3344"}).status_code == 200
    rev = tc3.post("/api/auth/sessions/revoke-others")
    assert rev.status_code == 200
    assert tc2.get("/api/auth/me").status_code == 401

    # Scoped workspace preferences persist per tenant
    put_pref = tc3.put(
        "/api/workspace/preferences",
        json={"fn_cost_usd": 1800, "fp_cost_usd": 120, "alert_risk_threshold_pct": 70, "sidebar_pinned": True},
    )
    assert put_pref.status_code == 200
    assert put_pref.json()["fn_cost_usd"] == 1800.0
    assert tc3.get("/api/workspace/preferences").json()["alert_risk_threshold_pct"] == 70


def test_oauth_config_google_and_github_start_callback_and_workspace_authorize(isolated_env, monkeypatch):
    """Verifies OAuth config endpoint, HMAC CSRF state verification, Google/GitHub callbacks, and GitHub workspace connect."""
    from urllib.parse import parse_qs, urlparse

    client = TestClient(app)

    # 1. Unconfigured OAuth defaults cleanly to false without leaking secrets
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_CLIENT_SECRET", raising=False)
    monkeypatch.delenv("GITHUB_CLIENT_ID", raising=False)
    monkeypatch.delenv("GITHUB_CLIENT_SECRET", raising=False)

    cfg_unconf = client.get("/api/auth/oauth/config")
    assert cfg_unconf.status_code == 200
    cfg_body = cfg_unconf.json()
    assert cfg_body["google"]["configured"] is False
    assert cfg_body["github"]["configured"] is False
    assert cfg_body["google"]["redirect_uri"].endswith("/api/auth/google/callback")
    assert cfg_body["github"]["redirect_uri"].endswith("/api/auth/github/callback")

    # 2. Local GitHub Workspace Authorization mints HttpOnly JWT cookie
    gh_local = client.post(
        "/api/auth/github/authorize",
        json={"username": "jalpatel", "name": "Jal Patel", "workspace_name": "Kairon Labs"},
    )
    assert gh_local.status_code == 200
    gh_data = gh_local.json()
    assert gh_data["authenticated"] is True
    assert gh_data["user"]["email"] == "jalpatel@users.noreply.github.com"
    assert gh_data["user"]["workspace_name"] == "Kairon Labs"
    assert SESSION_COOKIE_NAME in gh_local.cookies
    assert client.get("/api/auth/me").status_code == 200

    # 3. Configured Google + GitHub OAuth 2.0 redirect & callback flows
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-google-client-id.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "test-google-client-secret")
    monkeypatch.setenv("GITHUB_CLIENT_ID", "test-github-client-id")
    monkeypatch.setenv("GITHUB_CLIENT_SECRET", "test-github-client-secret")

    cfg_conf = client.get("/api/auth/oauth/config")
    assert cfg_conf.status_code == 200
    assert cfg_conf.json()["google"]["configured"] is True
    assert cfg_conf.json()["github"]["configured"] is True

    # Google start sets HMAC state cookie and redirects to accounts.google.com
    tc_google = TestClient(app)
    g_start = tc_google.get("/api/auth/google/start?mode=signin", follow_redirects=False)
    assert g_start.status_code == 302
    g_loc = g_start.headers["location"]
    assert g_loc.startswith("https://accounts.google.com/o/oauth2/v2/auth?")
    g_state = parse_qs(urlparse(g_loc).query)["state"][0]

    # Forged CSRF state is rejected cleanly via oauth_error redirect
    bad_g_cb = tc_google.get(
        "/api/auth/google/callback?code=fake&state=forged.state",
        follow_redirects=False,
    )
    assert bad_g_cb.status_code == 302
    assert "oauth_error=" in bad_g_cb.headers["location"]

    # Mock exchange_google_oauth_code in backend/app/main namespace
    import app.main as main_mod

    async def mock_exchange_google(code: str, base_url: str, transport=None):
        assert code == "valid-google-code"
        return auth_service.authorize_google_workspace(
            email="jal.patel@gmail.com",
            name="Jal Patel",
            workspace_name="Jal Google Workspace",
        )

    async def mock_exchange_github(code: str, base_url: str, transport=None):
        assert code == "valid-github-code"
        return auth_service.authorize_github_workspace(
            username="jalpatel-dev",
            email="jal.dev@github.com",
            name="Jal GitHub",
            workspace_name="GitHub Retention Ops",
        )

    monkeypatch.setattr(main_mod, "exchange_google_oauth_code", mock_exchange_google)
    monkeypatch.setattr(main_mod, "exchange_github_oauth_code", mock_exchange_github)

    ok_g_cb = tc_google.get(
        f"/api/auth/google/callback?code=valid-google-code&state={g_state}",
        follow_redirects=False,
    )
    assert ok_g_cb.status_code == 302
    assert ok_g_cb.headers["location"] == "/dashboard"
    assert SESSION_COOKIE_NAME in ok_g_cb.cookies
    assert tc_google.get("/api/auth/me").json()["user"]["email"] == "jal.patel@gmail.com"

    # GitHub start + callback flow
    tc_github = TestClient(app)
    gh_start = tc_github.get("/api/auth/github/start?mode=signup", follow_redirects=False)
    assert gh_start.status_code == 302
    gh_loc = gh_start.headers["location"]
    assert gh_loc.startswith("https://github.com/login/oauth/authorize?")
    gh_state = parse_qs(urlparse(gh_loc).query)["state"][0]

    ok_gh_cb = tc_github.get(
        f"/api/auth/github/callback?code=valid-github-code&state={gh_state}",
        follow_redirects=False,
    )
    assert ok_gh_cb.status_code == 302
    assert ok_gh_cb.headers["location"] == "/dashboard"
    assert SESSION_COOKIE_NAME in ok_gh_cb.cookies
    assert tc_github.get("/api/auth/me").json()["user"]["email"] == "jal.dev@github.com"

    # Google signup mode preserves prompt=select_account
    g_signup = tc_google.get("/api/auth/google/start?mode=signup", follow_redirects=False)
    assert g_signup.status_code == 302
    assert "prompt=select_account" in g_signup.headers["location"]
