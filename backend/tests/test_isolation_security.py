"""Phase A multi-tenant isolation & OWASP ASVS L2 security verification tests."""

from __future__ import annotations

import hashlib
import os
import secrets

import pytest
from fastapi.testclient import TestClient

from app import database, main
from app.auth_service import signup_with_password
from app.csv_guard import sanitize_csv_cell, validate_uploaded_csv_bytes
from app.security import create_session_token
from app.tenant_vault import get_audit_logs, get_tenant_vault_path


@pytest.fixture()
def isolated_tenants(tmp_path, monkeypatch):
    test_db = str(tmp_path / "kairon_central.db")
    monkeypatch.setenv("DB_PATH", test_db)
    monkeypatch.setattr(database, "DB_FILE", test_db)
    monkeypatch.setenv("KAIRON_VAULTS_DIR", str(tmp_path / "vaults"))
    monkeypatch.setenv("KAIRON_MASTER_KEY", "test-master-kek-for-unit-suite-only")
    database.init_db()
    return tmp_path


def _auth_headers_for_user(user: dict) -> dict[str, str]:
    token, _ = create_session_token(user)
    return {"Authorization": f"Bearer {token}"}


def test_two_user_physical_vault_isolation_and_cascade_delete(isolated_tenants):
    alice = signup_with_password(
        email="alice@acme.io",
        password="AliceStrongPass!2026",
        pin="4829",
        name="Alice Lead",
        workspace_name="Acme Retention",
        client_ip="127.0.0.10",
    )
    bob = signup_with_password(
        email="bob@beta.io",
        password="BobStrongPass!2026",
        pin="7391",
        name="Bob Lead",
        workspace_name="Beta Ops",
        client_ip="127.0.0.11",
    )

    assert get_tenant_vault_path(alice["id"]) != get_tenant_vault_path(bob["id"])

    client = TestClient(main.app)
    alice_headers = _auth_headers_for_user(alice)
    bob_headers = _auth_headers_for_user(bob)

    # Alice uploads a CSV with a shared customer_id and a formula-injection payload in company_name
    csv_payload = (
        "customer_id,company_name,monthly_charges,contract_type,tenure_months\n"
        "SHARED-101,=CMD|'/C calc'!A0,1250,Month-to-Month,4\n"
    ).encode("utf-8")
    up_a = client.post(
        "/api/predict/batch",
        headers=alice_headers,
        files={"file": ("alice.csv", csv_payload, "text/csv")},
    )
    assert up_a.status_code == 200

    # Alice saves a confidential note (encrypted at rest in Alice's vault)
    note_resp = client.post(
        "/api/reviews/SHARED-101/notes",
        headers=alice_headers,
        json={"note": "Alice confidential renewal note", "author_name": "Alice"},
    )
    assert note_resp.status_code == 200

    # Bob must see ZERO accounts, ZERO notes, ZERO workflows, ZERO audit entries from Alice
    assert client.get("/api/accounts", headers=bob_headers).json() == []
    assert client.get("/api/reviews/SHARED-101/notes", headers=bob_headers).json() == []
    assert client.get("/api/workflows", headers=bob_headers).json() == {}
    assert client.get("/api/security/audit-log", headers=bob_headers).json()["entries"] == []

    # Bob uploads his own record with the SAME external customer_id ("SHARED-101")
    bob_csv = (
        "customer_id,company_name,monthly_charges,contract_type,tenure_months\n"
        "SHARED-101,Beta Clean Corp,450,Two-Year,36\n"
    ).encode("utf-8")
    up_b = client.post(
        "/api/predict/batch",
        headers=bob_headers,
        files={"file": ("bob.csv", bob_csv, "text/csv")},
    )
    assert up_b.status_code == 200

    alice_accts = client.get("/api/accounts", headers=alice_headers).json()
    bob_accts = client.get("/api/accounts", headers=bob_headers).json()
    assert len(alice_accts) == 1
    assert len(bob_accts) == 1
    assert bob_accts[0]["company_name"] == "Beta Clean Corp"

    # Alice's BI Pack export neutralizes formula-injection cell
    bi_resp = client.get("/api/portfolio/export-pack", headers=alice_headers)
    assert bi_resp.status_code == 200
    assert "'=CMD" in bi_resp.text

    # Audit log recorded Alice's batch upload and BI export
    alice_logs = get_audit_logs(alice["id"])
    event_types = {entry["event_type"] for entry in alice_logs}
    assert "batch_csv_scored" in event_types
    assert "export_bi_pack" in event_types

    # Deleting Alice removes Alice's vault DB file and leaves Bob's intact
    alice_vault = get_tenant_vault_path(alice["id"])
    bob_vault = get_tenant_vault_path(bob["id"])
    assert os.path.exists(alice_vault)
    assert os.path.exists(bob_vault)

    del_resp = client.delete("/api/auth/account", headers=alice_headers)
    assert del_resp.status_code == 200
    assert not os.path.exists(alice_vault)
    assert os.path.exists(bob_vault)
    assert len(client.get("/api/accounts", headers=bob_headers).json()) == 1


def test_argon2id_hashing_and_transparent_pbkdf2_rehash(isolated_tenants):
    user = signup_with_password(
        email="argon@kairon.io",
        password="ValidTenCharPass!1",
        pin="2947",
        name="Argon User",
        client_ip="127.0.0.20",
    )
    with database.get_db_connection() as conn:
        row = conn.execute("SELECT password_hash, pin_hash FROM users WHERE id = ?", (user["id"],)).fetchone()
    assert str(row["password_hash"]).startswith("$argon2id$")
    assert str(row["pin_hash"]).startswith("$argon2id$")

    # Legacy PBKDF2 user transparently upgrades to Argon2id on login
    salt = secrets.token_bytes(16)
    legacy_pw = "LegacyStrongPass!99"
    legacy_hash = f"pbkdf2_sha256$200000${salt.hex()}${hashlib.pbkdf2_hmac('sha256', legacy_pw.encode(), salt, 200_000).hex()}"
    with database.get_db_connection() as conn:
        conn.execute("UPDATE users SET password_hash = ?, pin_hash = '' WHERE id = ?", (legacy_hash, user["id"]))
        conn.commit()

    client = TestClient(main.app)
    login_resp = client.post("/api/auth/login", json={"email": "argon@kairon.io", "password": legacy_pw})
    assert login_resp.status_code == 200

    with database.get_db_connection() as conn:
        upgraded = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user["id"],)).fetchone()
    assert str(upgraded["password_hash"]).startswith("$argon2id$")


def test_short_password_rejected_and_pin_lockout(isolated_tenants):
    with pytest.raises(Exception):
        signup_with_password(
            email="short@kairon.io",
            password="short",
            pin="2947",
            name="Short Pass",
            client_ip="127.0.0.30",
        )

    signup_with_password(
        email="lockedpin@kairon.io",
        password="VeryStrongPassword!2026",
        pin="4829",
        name="Locked Pin",
        client_ip="127.0.0.31",
    )
    client = TestClient(main.app)
    for i in range(5):
        r = client.post(
            "/api/auth/login",
            json={"email": "lockedpin@kairon.io", "password": "VeryStrongPassword!2026", "pin": "0000"},
        )
        assert r.status_code == 401
    r6 = client.post(
        "/api/auth/login",
        json={"email": "lockedpin@kairon.io", "password": "VeryStrongPassword!2026", "pin": "0000"},
    )
    assert r6.status_code == 429


def test_csv_guard_blocks_binary_and_neutralizes_formulas():
    assert sanitize_csv_cell("=HYPERLINK(\"http://evil\",\"x\")").startswith("'=")
    assert sanitize_csv_cell("+SUM(A1:A2)").startswith("'+")
    assert sanitize_csv_cell("-1+1").startswith("'-")
    assert sanitize_csv_cell("@cmd").startswith("'@")
    with pytest.raises(ValueError):
        validate_uploaded_csv_bytes(b"%PDF-1.7 binary", filename="evil.csv")
    with pytest.raises(ValueError):
        validate_uploaded_csv_bytes(b"a,b\n1,2\n", filename="payload.exe")
