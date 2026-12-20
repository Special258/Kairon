"""Per-user isolated SQLite vaults with AES-256-GCM envelope encryption.

Every authenticated user receives a physically separate SQLite database file
(`vaults/<sha256_slug>.db`) resolved strictly from their verified `user_id`
and never from client-supplied identifiers or emails.
"""

from __future__ import annotations

import base64
import hashlib
import os
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Dict, Iterator, List, Optional

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def _central_db_path() -> str:
    # Imported lazily so pytest monkeypatching DB_PATH / DB_FILE seamlessly redirects vaults.
    from app import database

    return os.path.abspath(os.getenv("DB_PATH", database.DB_FILE))


def get_vaults_dir() -> str:
    override = (os.getenv("KAIRON_VAULTS_DIR", "") or "").strip()
    if override:
        os.makedirs(override, exist_ok=True)
        return os.path.abspath(override)
    base_dir = os.path.dirname(_central_db_path())
    vaults_dir = os.path.join(base_dir, "vaults")
    os.makedirs(vaults_dir, exist_ok=True)
    return vaults_dir


def _master_key_file_path() -> str:
    base_dir = os.path.dirname(_central_db_path())
    return os.path.join(base_dir, ".kairon_master.key")


def _get_master_kek() -> bytes:
    env_key = (os.getenv("KAIRON_MASTER_KEY", "") or "").strip()
    if env_key:
        return hashlib.sha256(f"kairon-kek:{env_key}".encode("utf-8")).digest()

    key_path = _master_key_file_path()
    os.makedirs(os.path.dirname(key_path), exist_ok=True)
    if os.path.exists(key_path):
        with open(key_path, "rb") as f:
            raw = f.read().strip()
        if len(raw) >= 32:
            return hashlib.sha256(raw).digest()

    generated = secrets.token_bytes(32)
    with open(key_path, "wb") as f:
        f.write(base64.urlsafe_b64encode(generated))
    return hashlib.sha256(base64.urlsafe_b64encode(generated)).digest()


def _vault_slug(user_id: str) -> str:
    clean_uid = (user_id or "").strip()
    if not clean_uid:
        raise ValueError("Verified user_id is required to access a tenant vault")
    return hashlib.sha256(f"kairon-vault-v1:{clean_uid}".encode("utf-8")).hexdigest()[:32]


def get_tenant_vault_path(user_id: str) -> str:
    slug = _vault_slug(user_id)
    return os.path.join(get_vaults_dir(), f"{slug}.db")


def _get_or_create_user_dek(user_id: str) -> bytes:
    from app import database

    clean_uid = (user_id or "").strip()
    if not clean_uid:
        raise ValueError("user_id required for DEK lookup")
    kek = _get_master_kek()
    aes_kek = AESGCM(kek)
    aad = f"dek:{clean_uid}:v1".encode("utf-8")

    with database.get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS user_vault_keys (
                user_id TEXT PRIMARY KEY,
                wrapped_dek TEXT NOT NULL,
                key_version INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            )
            """
        )
        cursor.execute(
            "SELECT wrapped_dek FROM user_vault_keys WHERE user_id = ?",
            (clean_uid,),
        )
        row = cursor.fetchone()
        if row is not None:
            packed = str(row["wrapped_dek"])
            parts = packed.split(":", 2)
            if len(parts) == 3 and parts[0] == "v1":
                nonce = base64.urlsafe_b64decode(parts[1])
                ct = base64.urlsafe_b64decode(parts[2])
                return aes_kek.decrypt(nonce, ct, aad)

        dek = secrets.token_bytes(32)
        nonce = secrets.token_bytes(12)
        ct = aes_kek.encrypt(nonce, dek, aad)
        wrapped = (
            f"v1:{base64.urlsafe_b64encode(nonce).decode('ascii')}:"
            f"{base64.urlsafe_b64encode(ct).decode('ascii')}"
        )
        now_iso = datetime.now(timezone.utc).isoformat()
        cursor.execute(
            """
            INSERT INTO user_vault_keys (user_id, wrapped_dek, key_version, created_at)
            VALUES (?, ?, 1, ?)
            ON CONFLICT(user_id) DO NOTHING
            """,
            (clean_uid, wrapped, now_iso),
        )
        conn.commit()

        # Re-read in case of concurrent insert
        cursor.execute(
            "SELECT wrapped_dek FROM user_vault_keys WHERE user_id = ?",
            (clean_uid,),
        )
        final_row = cursor.fetchone()
        if final_row is not None:
            parts = str(final_row["wrapped_dek"]).split(":", 2)
            if len(parts) == 3 and parts[0] == "v1":
                return aes_kek.decrypt(
                    base64.urlsafe_b64decode(parts[1]),
                    base64.urlsafe_b64decode(parts[2]),
                    aad,
                )
        return dek


def encrypt_for_user(user_id: str, plaintext: str) -> str:
    if not plaintext:
        return ""
    dek = _get_or_create_user_dek(user_id)
    nonce = secrets.token_bytes(12)
    ct = AESGCM(dek).encrypt(nonce, plaintext.encode("utf-8"), f"tenant:{user_id}".encode("utf-8"))
    return (
        f"v1:{base64.urlsafe_b64encode(nonce).decode('ascii')}:"
        f"{base64.urlsafe_b64encode(ct).decode('ascii')}"
    )


def decrypt_for_user(user_id: str, token: str) -> str:
    if not token:
        return ""
    parts = token.split(":", 2)
    if len(parts) != 3 or parts[0] != "v1":
        return token
    dek = _get_or_create_user_dek(user_id)
    nonce = base64.urlsafe_b64decode(parts[1])
    ct = base64.urlsafe_b64decode(parts[2])
    raw = AESGCM(dek).decrypt(nonce, ct, f"tenant:{user_id}".encode("utf-8"))
    return raw.decode("utf-8")


def _init_vault_schema(conn: sqlite3.Connection) -> None:
    cursor = conn.cursor()
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS accounts (
            id TEXT PRIMARY KEY,
            customer_id TEXT NOT NULL,
            company_name TEXT NOT NULL,
            monthly_charges REAL NOT NULL,
            churn_probability REAL NOT NULL,
            risk_tier TEXT NOT NULL,
            risk_color TEXT NOT NULL,
            revenue_at_risk REAL NOT NULL,
            estimated_clv REAL NOT NULL,
            profile_json TEXT NOT NULL,
            owner_email TEXT DEFAULT '',
            created_at TEXT NOT NULL
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS review_notes (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            user_id TEXT,
            author_name TEXT,
            note TEXT NOT NULL,
            is_encrypted INTEGER DEFAULT 1,
            raw_ciphertext TEXT,
            fingerprint TEXT,
            owner_email TEXT DEFAULT '',
            created_at TEXT NOT NULL
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS prediction_history (
            id TEXT PRIMARY KEY,
            customer_id TEXT,
            company_name TEXT,
            churn_probability REAL,
            risk_tier TEXT,
            revenue_at_risk REAL,
            owner_email TEXT DEFAULT '',
            created_at TEXT NOT NULL
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS retention_workflows (
            account_id TEXT PRIMARY KEY,
            status TEXT NOT NULL DEFAULT 'Suggested',
            owner TEXT NOT NULL DEFAULT 'Unassigned',
            action_title TEXT NOT NULL DEFAULT 'Executive retention check-in & contract review',
            outcome TEXT NOT NULL DEFAULT '',
            owner_email TEXT DEFAULT '',
            updated_at TEXT NOT NULL
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS workspace_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS audit_log (
            id TEXT PRIMARY KEY,
            event_type TEXT NOT NULL,
            detail TEXT NOT NULL,
            actor_ip TEXT DEFAULT '',
            created_at TEXT NOT NULL
        )
        """
    )
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_vault_accounts_cid ON accounts(customer_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_vault_notes_aid ON review_notes(account_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_vault_audit_created ON audit_log(created_at DESC)")
    conn.commit()


@contextmanager
def get_tenant_vault_connection(user_id: str) -> Iterator[sqlite3.Connection]:
    vault_path = get_tenant_vault_path(user_id)
    conn = sqlite3.connect(vault_path, check_same_thread=False, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    try:
        _init_vault_schema(conn)
        yield conn
    finally:
        conn.close()


def resolve_user_id_for_owner(owner_email: Optional[str]) -> Optional[str]:
    clean_email = (owner_email or "").strip().lower()
    if not clean_email:
        return None
    from app import database

    with database.get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM users WHERE lower(email) = lower(?)", (clean_email,))
        row = cursor.fetchone()
    if row is not None and row["id"]:
        return str(row["id"])
    # Deterministic stable fallback ID for ephemeral/unregistered email scopes
    return f"email:{hashlib.sha256(clean_email.encode('utf-8')).hexdigest()[:24]}"


def append_audit_log(
    user_id: str,
    event_type: str,
    detail: str,
    actor_ip: str = "",
) -> None:
    if not user_id:
        return
    entry_id = f"aud_{secrets.token_hex(12)}"
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_tenant_vault_connection(user_id) as conn:
        conn.execute(
            """
            INSERT INTO audit_log (id, event_type, detail, actor_ip, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (entry_id, event_type[:64], detail[:500], actor_ip[:64], now_iso),
        )
        conn.commit()


def get_audit_logs(user_id: str, limit: int = 40) -> List[Dict[str, Any]]:
    if not user_id:
        return []
    safe_limit = max(1, min(int(limit), 100))
    with get_tenant_vault_connection(user_id) as conn:
        rows = conn.execute(
            """
            SELECT id, event_type, detail, actor_ip, created_at
            FROM audit_log
            ORDER BY created_at DESC
            LIMIT ?
            """,
            (safe_limit,),
        ).fetchall()
        return [dict(r) for r in rows]


def delete_tenant_vault(user_id: str) -> None:
    if not user_id:
        return
    vault_path = get_tenant_vault_path(user_id)
    for suffix in ("", "-wal", "-shm"):
        p = f"{vault_path}{suffix}"
        if os.path.exists(p):
            try:
                os.remove(p)
            except OSError:
                pass
    from app import database

    with database.get_db_connection() as conn:
        conn.execute("DELETE FROM user_vault_keys WHERE user_id = ?", (user_id,))
        conn.commit()
