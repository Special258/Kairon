"""
Database module for Kairon Intelligence Platform.
Provides persistent SQLite storage for scored accounts, encrypted review notes,
workspace settings, and prediction history.
"""

import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Dict, Generator, List, Optional

DB_FILE = os.getenv("DB_PATH", os.path.join(os.path.dirname(__file__), "..", "kairon.db"))

_initialized_paths: set[str] = set()

@contextmanager
def get_db_connection() -> Generator[sqlite3.Connection, None, None]:
    db_path = os.path.abspath(os.getenv("DB_PATH", DB_FILE))
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=30.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA busy_timeout=5000;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        conn.execute("PRAGMA cache_size=-64000;")
        if db_path not in _initialized_paths:
            _run_migrations(conn)
            _initialized_paths.add(db_path)
        yield conn
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

def _run_migrations(conn: sqlite3.Connection) -> None:
    cursor = conn.cursor()
    cursor.execute("""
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
    """)
    cursor.execute("PRAGMA table_info(accounts)")
    existing_acct_cols = {row[1] for row in cursor.fetchall()}
    if "owner_email" not in existing_acct_cols:
        cursor.execute("ALTER TABLE accounts ADD COLUMN owner_email TEXT DEFAULT ''")
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS review_notes (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            user_id TEXT,
            author_name TEXT,
            note TEXT NOT NULL,
            is_encrypted INTEGER DEFAULT 1,
            raw_ciphertext TEXT,
            fingerprint TEXT,
            created_at TEXT NOT NULL
        )
    """)
    cursor.execute("PRAGMA table_info(review_notes)")
    existing_note_cols = {row[1] for row in cursor.fetchall()}
    if "owner_email" not in existing_note_cols:
        cursor.execute("ALTER TABLE review_notes ADD COLUMN owner_email TEXT DEFAULT ''")
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS workspace_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
    """)
    cursor.execute("""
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
    """)
    cursor.execute("PRAGMA table_info(prediction_history)")
    existing_hist_cols = {row[1] for row in cursor.fetchall()}
    if "owner_email" not in existing_hist_cols:
        cursor.execute("ALTER TABLE prediction_history ADD COLUMN owner_email TEXT DEFAULT ''")
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS otp_challenges (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL,
            code_hash TEXT NOT NULL,
            email_fp TEXT DEFAULT '',
            global_active_fp TEXT DEFAULT '',
            purpose TEXT NOT NULL DEFAULT 'login',
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            used INTEGER NOT NULL DEFAULT 0,
            invalidated INTEGER NOT NULL DEFAULT 0,
            ip_address TEXT DEFAULT ''
        )
    """)
    cursor.execute("PRAGMA table_info(otp_challenges)")
    existing_otp_cols = {row[1] for row in cursor.fetchall()}
    if "email_fp" not in existing_otp_cols:
        cursor.execute("ALTER TABLE otp_challenges ADD COLUMN email_fp TEXT DEFAULT ''")
    if "global_active_fp" not in existing_otp_cols:
        cursor.execute("ALTER TABLE otp_challenges ADD COLUMN global_active_fp TEXT DEFAULT ''")
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS otp_request_events (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL,
            ip_address TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
    """)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            workspace_name TEXT NOT NULL,
            role TEXT NOT NULL,
            password_hash TEXT DEFAULT '',
            pin_hash TEXT DEFAULT '',
            email_verified INTEGER NOT NULL DEFAULT 0,
            onboarding_completed INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
    """)
    cursor.execute("PRAGMA table_info(users)")
    existing_user_cols = {row[1] for row in cursor.fetchall()}
    if "onboarding_completed" not in existing_user_cols:
        cursor.execute("ALTER TABLE users ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 1")
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS user_sessions (
            jti TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            email TEXT NOT NULL,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            revoked INTEGER NOT NULL DEFAULT 0
        )
    """)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS retention_workflows (
            account_id TEXT PRIMARY KEY,
            status TEXT NOT NULL DEFAULT 'Suggested',
            owner TEXT NOT NULL DEFAULT 'Unassigned',
            action_title TEXT NOT NULL DEFAULT 'Executive retention check-in & contract review',
            outcome TEXT NOT NULL DEFAULT '',
            owner_email TEXT DEFAULT '',
            updated_at TEXT NOT NULL
        )
    """)
    cursor.execute("PRAGMA table_info(retention_workflows)")
    existing_wf_cols = {row[1] for row in cursor.fetchall()}
    if "owner_email" not in existing_wf_cols:
        cursor.execute("ALTER TABLE retention_workflows ADD COLUMN owner_email TEXT DEFAULT ''")
    # Performance indexes for high data scale
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_accounts_customer_id ON accounts(customer_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_accounts_company_name ON accounts(company_name)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_accounts_risk_tier ON accounts(risk_tier)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_review_notes_account_id ON review_notes(account_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_pred_history_created_at ON prediction_history(created_at)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_otp_email_created ON otp_challenges(email, created_at)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_otp_events_email_created ON otp_request_events(email, created_at)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_otp_events_ip_created ON otp_request_events(ip_address, created_at)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id)")
    conn.commit()

def init_db() -> None:
    """Initialize database tables with schema migrations."""
    with get_db_connection():
        pass


# --- Account Operations ---

def _vault_conn_for_owner(owner_email: Optional[str]):
    """Returns a per-user isolated vault context if owner_email is given, else central DB."""
    clean_owner = (owner_email or "").strip().lower()
    if clean_owner:
        from app.tenant_vault import get_tenant_vault_connection, resolve_user_id_for_owner

        uid = resolve_user_id_for_owner(clean_owner)
        if uid:
            return get_tenant_vault_connection(uid)
    return get_db_connection()


def get_all_accounts(owner_email: Optional[str] = None) -> List[Dict[str, Any]]:
    result: List[Dict[str, Any]] = []
    with _vault_conn_for_owner(owner_email) as conn:
        cursor = conn.cursor()
        if owner_email is not None and owner_email.strip():
            cursor.execute(
                "SELECT * FROM accounts WHERE lower(owner_email) = lower(?) ORDER BY created_at DESC",
                (owner_email.strip(),),
            )
        else:
            cursor.execute("SELECT * FROM accounts ORDER BY created_at DESC")
        rows = cursor.fetchall()
        for row in rows:
            acc: Dict[str, Any] = dict(row)
            try:
                acc["profile"] = json.loads(str(acc["profile_json"]))
            except Exception:
                acc["profile"] = None
            acc.pop("profile_json", None)
            result.append(acc)
    return result

def save_account(account_data: Dict[str, Any], owner_email: Optional[str] = None) -> Dict[str, Any]:
    clean_owner = (owner_email or account_data.get("owner_email") or "").strip().lower()
    with _vault_conn_for_owner(clean_owner) as conn:
        cursor = conn.cursor()
        acc_id = account_data.get("id") or f"acc_{int(datetime.now(timezone.utc).timestamp()*1000)}"
        customer_id = account_data.get("customer_id", "")
        company_name = account_data.get("company_name", "")
        monthly_charges = float(account_data.get("monthly_charges", 0))
        churn_prob = float(account_data.get("churn_probability", 0))
        risk_tier = account_data.get("risk_tier", "Low")
        risk_color = account_data.get("risk_color", "#7e22ce")
        rev_at_risk = float(account_data.get("revenue_at_risk", 0))
        clv = float(account_data.get("estimated_clv", 0))
        profile_json = json.dumps(account_data.get("profile", {}))
        clean_owner = (owner_email or account_data.get("owner_email") or "").strip().lower()
        created_at = account_data.get("created_at") or datetime.now(timezone.utc).isoformat()
        scoped_id = f"{clean_owner}:{acc_id}" if (clean_owner and not str(acc_id).startswith(f"{clean_owner}:")) else acc_id

        # Scope duplicate cleanup strictly within owner workspace
        if clean_owner:
            cursor.execute("""
                DELETE FROM accounts 
                WHERE lower(owner_email) = lower(?) AND (id = ? OR id = ? OR (customer_id = ? AND customer_id != '') OR (lower(company_name) = lower(?) AND company_name != ''))
            """, (clean_owner, acc_id, scoped_id, customer_id, company_name))
        else:
            cursor.execute("""
                DELETE FROM accounts 
                WHERE id = ? OR (customer_id = ? AND customer_id != '') OR (lower(company_name) = lower(?) AND company_name != '')
            """, (acc_id, customer_id, company_name))

        cursor.execute("""
            INSERT INTO accounts (
                id, customer_id, company_name, monthly_charges,
                churn_probability, risk_tier, risk_color, revenue_at_risk,
                estimated_clv, profile_json, owner_email, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            scoped_id, customer_id, company_name, monthly_charges,
            churn_prob, risk_tier, risk_color, rev_at_risk,
            clv, profile_json, clean_owner, created_at
        ))

        # Also log to prediction history scoped by owner
        hist_id = f"hist_{scoped_id}_{int(datetime.now(timezone.utc).timestamp()*1000)}"
        cursor.execute("""
            INSERT INTO prediction_history (id, customer_id, company_name, churn_probability, risk_tier, revenue_at_risk, owner_email, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (hist_id, customer_id, company_name, churn_prob, risk_tier, rev_at_risk, clean_owner, created_at))

        conn.commit()

        account_data["id"] = scoped_id
        account_data["owner_email"] = clean_owner
    return account_data

def save_accounts_batch(accounts: List[Dict[str, Any]], owner_email: Optional[str] = None) -> None:
    clean_scope = (owner_email or (accounts[0].get("owner_email") if accounts else "") or "").strip().lower()
    with _vault_conn_for_owner(clean_scope) as conn:
        cursor = conn.cursor()
        for account_data in accounts:
            acc_id = account_data.get("id") or f"acc_{int(datetime.now(timezone.utc).timestamp()*1000)}"
            customer_id = account_data.get("customer_id", "")
            company_name = account_data.get("company_name", "")
            monthly_charges = float(account_data.get("monthly_charges", 0))
            churn_prob = float(account_data.get("churn_probability", 0))
            risk_tier = account_data.get("risk_tier", "Low")
            risk_color = account_data.get("risk_color", "#7e22ce")
            rev_at_risk = float(account_data.get("revenue_at_risk", 0))
            clv = float(account_data.get("estimated_clv", 0))
            profile_json = json.dumps(account_data.get("profile", {}))
            clean_owner = (owner_email or account_data.get("owner_email") or "").strip().lower()
            created_at = account_data.get("created_at") or datetime.now(timezone.utc).isoformat()

            # Isolate primary key cleanly per owner so different users can upload same customer_id
            scoped_id = f"{clean_owner}:{acc_id}" if (clean_owner and not str(acc_id).startswith(f"{clean_owner}:")) else acc_id
            if clean_owner:
                cursor.execute("""
                    DELETE FROM accounts 
                    WHERE lower(owner_email) = lower(?) AND (id = ? OR id = ? OR (customer_id = ? AND customer_id != '') OR (lower(company_name) = lower(?) AND company_name != ''))
                """, (clean_owner, acc_id, scoped_id, customer_id, company_name))
            else:
                cursor.execute("""
                    DELETE FROM accounts 
                    WHERE id = ? OR (customer_id = ? AND customer_id != '') OR (lower(company_name) = lower(?) AND company_name != '')
                """, (acc_id, customer_id, company_name))

            cursor.execute("""
                INSERT INTO accounts (
                    id, customer_id, company_name, monthly_charges,
                    churn_probability, risk_tier, risk_color, revenue_at_risk,
                    estimated_clv, profile_json, owner_email, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                scoped_id, customer_id, company_name, monthly_charges,
                churn_prob, risk_tier, risk_color, rev_at_risk,
                clv, profile_json, clean_owner, created_at
            ))

            hist_id = f"hist_{scoped_id}_{int(datetime.now(timezone.utc).timestamp()*1000)}"
            cursor.execute("""
                INSERT INTO prediction_history (id, customer_id, company_name, churn_probability, risk_tier, revenue_at_risk, owner_email, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (hist_id, customer_id, company_name, churn_prob, risk_tier, rev_at_risk, clean_owner, created_at))
        conn.commit()

def delete_account(account_id: str, owner_email: Optional[str] = None) -> bool:
    deleted = False
    clean_owner = (owner_email or "").strip().lower()
    with _vault_conn_for_owner(clean_owner) as conn:
        cursor = conn.cursor()
        if account_id.lower() == "all":
            if clean_owner:
                cursor.execute("DELETE FROM accounts WHERE lower(owner_email) = lower(?)", (clean_owner,))
            else:
                cursor.execute("DELETE FROM accounts")
            conn.commit()
            deleted = True
        else:
            if clean_owner:
                cursor.execute(
                    "DELETE FROM accounts WHERE lower(owner_email) = lower(?) AND (id = ? OR id = ? OR customer_id = ?)",
                    (clean_owner, account_id, f"{clean_owner}:{account_id}", account_id),
                )
            else:
                cursor.execute("DELETE FROM accounts WHERE id = ? OR customer_id = ?", (account_id, account_id))
            conn.commit()
            deleted = cursor.rowcount > 0
    return deleted

def clear_all_accounts(owner_email: Optional[str] = None) -> None:
    clean_owner = (owner_email or "").strip().lower()
    with _vault_conn_for_owner(clean_owner) as conn:
        cursor = conn.cursor()
        if clean_owner:
            cursor.execute("DELETE FROM accounts WHERE lower(owner_email) = lower(?)", (clean_owner,))
        else:
            cursor.execute("DELETE FROM accounts")
        conn.commit()


# --- Review Notes Operations ---

def get_notes_for_account(account_id: str, owner_email: Optional[str] = None) -> List[Dict[str, Any]]:
    notes: List[Dict[str, Any]] = []
    clean_owner = (owner_email or "").strip().lower()
    with _vault_conn_for_owner(clean_owner) as conn:
        cursor = conn.cursor()
        if clean_owner:
            cursor.execute("""
                SELECT * FROM review_notes
                WHERE lower(owner_email) = lower(?)
                  AND (lower(account_id) = lower(?) OR lower(account_id) LIKE ?)
                ORDER BY created_at ASC
            """, (clean_owner, account_id, f"%{account_id.lower()}%"))
        else:
            cursor.execute("""
                SELECT * FROM review_notes
                WHERE lower(account_id) = lower(?) OR lower(account_id) LIKE ?
                ORDER BY created_at ASC
            """, (account_id, f"%{account_id.lower()}%"))
        rows = cursor.fetchall()
        for row in rows:
            item = dict(row)
            if clean_owner and isinstance(item.get("note"), str) and item["note"].startswith("v1:"):
                try:
                    from app.tenant_vault import decrypt_for_user, resolve_user_id_for_owner

                    uid = resolve_user_id_for_owner(clean_owner)
                    if uid:
                        item["note"] = decrypt_for_user(uid, item["note"])
                except Exception:
                    pass
            notes.append(item)
    return notes

def get_all_notes() -> List[Dict[str, Any]]:
    notes: List[Dict[str, Any]] = []
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM review_notes ORDER BY created_at ASC")
        rows = cursor.fetchall()
        notes = [dict(row) for row in rows]
    return notes

def save_note(note_data: Dict[str, Any], owner_email: Optional[str] = None) -> Dict[str, Any]:
    clean_owner = (owner_email or note_data.get("owner_email") or "").strip().lower()
    with _vault_conn_for_owner(clean_owner) as conn:
        cursor = conn.cursor()
        note_id = note_data.get("id") or f"note_{int(datetime.now(timezone.utc).timestamp()*1000)}"
        account_id = note_data.get("account_id", "")
        user_id = note_data.get("user_id", "")
        author_name = note_data.get("author_name", "Team Member")
        note_text = note_data.get("note", "")
        stored_note = note_text
        if clean_owner and note_text:
            try:
                from app.tenant_vault import encrypt_for_user, resolve_user_id_for_owner

                uid = resolve_user_id_for_owner(clean_owner)
                if uid:
                    stored_note = encrypt_for_user(uid, note_text)
            except Exception:
                stored_note = note_text
        is_encrypted = 1 if note_data.get("is_encrypted", True) else 0
        raw_ciphertext = note_data.get("raw_ciphertext", "")
        fingerprint = note_data.get("fingerprint", "")
        created_at = note_data.get("created_at") or datetime.now(timezone.utc).isoformat()

        cursor.execute("""
            INSERT INTO review_notes (
                id, account_id, user_id, author_name, note,
                is_encrypted, raw_ciphertext, fingerprint, owner_email, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            note_id, account_id, user_id, author_name, stored_note,
            is_encrypted, raw_ciphertext, fingerprint, clean_owner, created_at
        ))
        conn.commit()
        note_data["id"] = note_id
    return note_data


# --- Workspace Settings Operations ---

def get_workspace_setting(key: str, default: Optional[str] = None) -> Optional[str]:
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT value FROM workspace_settings WHERE key = ?", (key,))
        row = cursor.fetchone()
        return row["value"] if row else default

def set_workspace_setting(key: str, value: str) -> None:
    with get_db_connection() as conn:
        cursor = conn.cursor()
        now = datetime.now(timezone.utc).isoformat()
        cursor.execute("""
            INSERT INTO workspace_settings (key, value, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
        """, (key, value, now))
        conn.commit()


# --- Retention Workflow & Prediction History Operations ---

def _workflow_storage_key(account_id: str, owner_email: Optional[str]) -> str:
    clean_owner = (owner_email or "").strip().lower()
    if clean_owner and not account_id.startswith(f"{clean_owner}::"):
        return f"{clean_owner}::{account_id}"
    return account_id


def _strip_workflow_key(stored_id: str, owner_email: Optional[str]) -> str:
    clean_owner = (owner_email or "").strip().lower()
    prefix = f"{clean_owner}::"
    if clean_owner and stored_id.startswith(prefix):
        return stored_id[len(prefix):]
    return stored_id


def get_all_workflows(owner_email: Optional[str] = None) -> Dict[str, Dict[str, Any]]:
    result: Dict[str, Dict[str, Any]] = {}
    clean_owner = (owner_email or "").strip().lower()
    with _vault_conn_for_owner(clean_owner) as conn:
        cursor = conn.cursor()
        if clean_owner:
            cursor.execute(
                "SELECT * FROM retention_workflows WHERE lower(owner_email) = lower(?) ORDER BY updated_at DESC",
                (clean_owner,),
            )
        else:
            cursor.execute("SELECT * FROM retention_workflows ORDER BY updated_at DESC")
        for row in cursor.fetchall():
            item = dict(row)
            display_id = _strip_workflow_key(str(item["account_id"]), clean_owner)
            result[display_id] = {
                "accountId": display_id,
                "status": item.get("status", "Suggested"),
                "owner": item.get("owner", "Unassigned"),
                "actionTitle": item.get("action_title", "Executive retention check-in & contract review"),
                "outcome": item.get("outcome", ""),
                "updatedAt": item.get("updated_at", ""),
            }
    return result


def upsert_workflow(
    account_id: str,
    patch: Dict[str, Any],
    owner_email: Optional[str] = None,
) -> Dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    clean_owner = (owner_email or "").strip().lower()
    storage_key = _workflow_storage_key(account_id, clean_owner)
    with _vault_conn_for_owner(clean_owner) as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM retention_workflows WHERE account_id = ?", (storage_key,))
        existing = cursor.fetchone()
        current = dict(existing) if existing else {}

        status_val = str(patch.get("status") or current.get("status") or "Suggested")
        if status_val not in ("Suggested", "In progress", "Done"):
            status_val = "Suggested"
        owner_val = str(patch.get("owner") if patch.get("owner") is not None else current.get("owner") or "Unassigned")
        action_val = str(
            patch.get("actionTitle")
            or patch.get("action_title")
            or current.get("action_title")
            or "Executive retention check-in & contract review"
        )
        outcome_val = str(patch.get("outcome") if patch.get("outcome") is not None else current.get("outcome") or "")

        cursor.execute(
            """
            INSERT INTO retention_workflows (account_id, status, owner, action_title, outcome, owner_email, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(account_id) DO UPDATE SET
                status = excluded.status,
                owner = excluded.owner,
                action_title = excluded.action_title,
                outcome = excluded.outcome,
                owner_email = excluded.owner_email,
                updated_at = excluded.updated_at
            """,
            (storage_key, status_val, owner_val, action_val, outcome_val, clean_owner, now),
        )
        conn.commit()
    return {
        "accountId": account_id,
        "status": status_val,
        "owner": owner_val,
        "actionTitle": action_val,
        "outcome": outcome_val,
        "updatedAt": now,
    }


def get_prediction_history(limit: int = 25, owner_email: Optional[str] = None) -> List[Dict[str, Any]]:
    safe_limit = max(1, min(int(limit), 100))
    clean_owner = (owner_email or "").strip().lower()
    with _vault_conn_for_owner(clean_owner) as conn:
        cursor = conn.cursor()
        if clean_owner:
            cursor.execute(
                "SELECT id, customer_id, company_name, churn_probability, risk_tier, revenue_at_risk, created_at FROM prediction_history WHERE lower(owner_email) = lower(?) ORDER BY created_at DESC LIMIT ?",
                (clean_owner, safe_limit),
            )
        else:
            cursor.execute(
                "SELECT id, customer_id, company_name, churn_probability, risk_tier, revenue_at_risk, created_at FROM prediction_history ORDER BY created_at DESC LIMIT ?",
                (safe_limit,),
            )
        return [dict(row) for row in cursor.fetchall()]
