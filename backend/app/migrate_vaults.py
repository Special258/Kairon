"""Idempotent, backup-first migration from shared kairon.db tables into per-user vaults."""

from __future__ import annotations

import os
import shutil
import sqlite3
from datetime import datetime, timezone
from typing import Any, Dict

from app import database
from app.tenant_vault import (
    get_tenant_vault_connection,
    resolve_user_id_for_owner,
)


def migrate_shared_db_to_tenant_vaults() -> Dict[str, Any]:
    """Backs up kairon.db, copies owned rows into per-user vaults, and quarantines unowned rows."""
    db_path = os.path.abspath(os.getenv("DB_PATH", database.DB_FILE))
    backups_dir = os.path.join(os.path.dirname(db_path), "backups")
    os.makedirs(backups_dir, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup_path = os.path.join(backups_dir, f"kairon_pre_migration_{ts}.db")

    if os.path.exists(db_path):
        shutil.copy2(db_path, backup_path)

    migrated_counts: Dict[str, int] = {"accounts": 0, "notes": 0, "workflows": 0, "history": 0, "quarantined": 0}

    with database.get_db_connection() as src:
        src.row_factory = sqlite3.Row
        cur = src.cursor()
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS quarantine_unowned (
                source_table TEXT NOT NULL,
                record_id TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                quarantined_at TEXT NOT NULL
            )
            """
        )

        # 1. Accounts
        for row in cur.execute("SELECT * FROM accounts").fetchall():
            item = dict(row)
            owner = str(item.get("owner_email") or "").strip().lower()
            uid = resolve_user_id_for_owner(owner) if owner else None
            if not uid:
                cur.execute(
                    "INSERT INTO quarantine_unowned (source_table, record_id, payload_json, quarantined_at) VALUES (?, ?, ?, ?)",
                    ("accounts", str(item.get("id", "")), str(item), datetime.now(timezone.utc).isoformat()),
                )
                migrated_counts["quarantined"] += 1
                continue
            with get_tenant_vault_connection(uid) as dst:
                dst.execute(
                    """
                    INSERT OR IGNORE INTO accounts (
                        id, customer_id, company_name, monthly_charges,
                        churn_probability, risk_tier, risk_color, revenue_at_risk,
                        estimated_clv, profile_json, owner_email, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        item["id"], item["customer_id"], item["company_name"], item["monthly_charges"],
                        item["churn_probability"], item["risk_tier"], item["risk_color"], item["revenue_at_risk"],
                        item["estimated_clv"], item["profile_json"], owner, item["created_at"],
                    ),
                )
                dst.commit()
            migrated_counts["accounts"] += 1

        # 2. Review Notes
        for row in cur.execute("SELECT * FROM review_notes").fetchall():
            item = dict(row)
            owner = str(item.get("owner_email") or "").strip().lower()
            uid = resolve_user_id_for_owner(owner) if owner else None
            if not uid:
                migrated_counts["quarantined"] += 1
                continue
            with get_tenant_vault_connection(uid) as dst:
                dst.execute(
                    """
                    INSERT OR IGNORE INTO review_notes (
                        id, account_id, user_id, author_name, note,
                        is_encrypted, raw_ciphertext, fingerprint, owner_email, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        item["id"], item["account_id"], item.get("user_id", ""), item.get("author_name", ""),
                        item["note"], item.get("is_encrypted", 1), item.get("raw_ciphertext", ""),
                        item.get("fingerprint", ""), owner, item["created_at"],
                    ),
                )
                dst.commit()
            migrated_counts["notes"] += 1

        # 3. Retention Workflows
        for row in cur.execute("SELECT * FROM retention_workflows").fetchall():
            item = dict(row)
            owner = str(item.get("owner_email") or "").strip().lower()
            uid = resolve_user_id_for_owner(owner) if owner else None
            if not uid:
                migrated_counts["quarantined"] += 1
                continue
            stored_id = str(item["account_id"])
            prefix = f"{owner}::"
            clean_aid = stored_id[len(prefix):] if stored_id.startswith(prefix) else stored_id
            with get_tenant_vault_connection(uid) as dst:
                dst.execute(
                    """
                    INSERT OR IGNORE INTO retention_workflows (
                        account_id, status, owner, action_title, outcome, owner_email, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        clean_aid, item["status"], item["owner"], item["action_title"],
                        item["outcome"], owner, item["updated_at"],
                    ),
                )
                dst.commit()
            migrated_counts["workflows"] += 1

        # 4. Prediction History
        for row in cur.execute("SELECT * FROM prediction_history").fetchall():
            item = dict(row)
            owner = str(item.get("owner_email") or "").strip().lower()
            uid = resolve_user_id_for_owner(owner) if owner else None
            if not uid:
                migrated_counts["quarantined"] += 1
                continue
            with get_tenant_vault_connection(uid) as dst:
                dst.execute(
                    """
                    INSERT OR IGNORE INTO prediction_history (
                        id, customer_id, company_name, churn_probability,
                        risk_tier, revenue_at_risk, owner_email, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        item["id"], item.get("customer_id", ""), item.get("company_name", ""),
                        item.get("churn_probability", 0.0), item.get("risk_tier", "Low"),
                        item.get("revenue_at_risk", 0.0), owner, item["created_at"],
                    ),
                )
                dst.commit()
            migrated_counts["history"] += 1

        src.commit()

    return {"backup_path": backup_path, "migrated": migrated_counts}
