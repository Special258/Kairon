"""Manifest-driven Plugin / Connector Framework scoped strictly per user vault."""

from __future__ import annotations

import json
from typing import Any, Dict, List

from ..database import _vault_conn_for_owner
from ..tenant_vault import append_audit_log, encrypt_for_user

CONNECTOR_MANIFESTS: List[Dict[str, Any]] = [
    {
        "id": "google_sheets",
        "name": "Google Sheets",
        "category": "data_in",
        "auth_type": "oauth2",
        "scopes": ["spreadsheets.readonly"],
        "sync_schedule": "hourly",
        "description": "Incremental customer row sync mapped into Kairon's 12 canonical features.",
    },
    {
        "id": "stripe",
        "name": "Stripe Billing",
        "category": "data_in",
        "auth_type": "oauth2",
        "scopes": ["read_only"],
        "sync_schedule": "webhook",
        "description": "Sync MRR, late payments, and subscription term changes.",
    },
    {
        "id": "hubspot",
        "name": "HubSpot CRM",
        "category": "data_in",
        "auth_type": "oauth2",
        "scopes": ["crm.objects.companies.read", "crm.objects.deals.read"],
        "sync_schedule": "hourly",
        "description": "Bi-directional company health & task logging with approval gates.",
    },
    {
        "id": "slack",
        "name": "Slack Alerts",
        "category": "actions_out",
        "auth_type": "oauth2",
        "scopes": ["chat:write"],
        "sync_schedule": "on_approval",
        "description": "Dispatch Critical churn alerts after human-in-the-loop approval.",
    },
    {
        "id": "gmail",
        "name": "Gmail Outreach",
        "category": "actions_out",
        "auth_type": "oauth2",
        "scopes": ["gmail.send"],
        "sync_schedule": "on_approval",
        "description": "Send approved retention briefs and OTP verification emails.",
    },
    {
        "id": "claude_mcp",
        "name": "Claude MCP Connector",
        "category": "ai_platform",
        "auth_type": "oauth2_pkce",
        "scopes": ["kairon:read"],
        "sync_schedule": "live",
        "description": "Query your own scoped Kairon portfolio directly from Claude Desktop.",
    },
    {
        "id": "chatgpt_actions",
        "name": "ChatGPT App / Actions",
        "category": "ai_platform",
        "auth_type": "oauth2_pkce",
        "scopes": ["kairon:read"],
        "sync_schedule": "live",
        "description": "Connect Kairon OpenAPI tools to ChatGPT with per-user OAuth tokens.",
    },
]


def _ensure_connectors_table(conn) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS user_connectors (
            connector_id TEXT PRIMARY KEY,
            enabled INTEGER NOT NULL DEFAULT 0,
            encrypted_config TEXT NOT NULL DEFAULT '',
            last_synced_at TEXT DEFAULT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )


def list_user_connectors(owner_email: str) -> List[Dict[str, Any]]:
    with _vault_conn_for_owner(owner_email) as conn:
        _ensure_connectors_table(conn)
        rows = conn.execute(
            "SELECT connector_id, enabled, last_synced_at, updated_at FROM user_connectors"
        ).fetchall()
    state_map = {
        r[0]: {"enabled": bool(r[1]), "last_synced_at": r[2], "updated_at": r[3]}
        for r in rows
    }
    out = []
    for manifest in CONNECTOR_MANIFESTS:
        st = state_map.get(manifest["id"], {"enabled": False, "last_synced_at": None, "updated_at": None})
        out.append({**manifest, **st})
    return out


def connect_plugin(owner_email: str, connector_id: str, config: Dict[str, Any]) -> Dict[str, Any]:
    if not any(m["id"] == connector_id for m in CONNECTOR_MANIFESTS):
        raise ValueError(f"Unknown connector '{connector_id}'.")
    encrypted_cfg = encrypt_for_user(owner_email, json.dumps(config or {}))
    with _vault_conn_for_owner(owner_email) as conn:
        _ensure_connectors_table(conn)
        conn.execute(
            """
            INSERT INTO user_connectors (connector_id, enabled, encrypted_config, last_synced_at, updated_at)
            VALUES (?, 1, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            ON CONFLICT(connector_id) DO UPDATE SET
                enabled = 1,
                encrypted_config = excluded.encrypted_config,
                last_synced_at = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
            """,
            (connector_id, encrypted_cfg),
        )
        conn.commit()
    append_audit_log(owner_email, "connector_enabled", connector_id)
    return {"connector_id": connector_id, "enabled": True}


def disconnect_plugin(owner_email: str, connector_id: str, delete_synced_data: bool = False) -> Dict[str, Any]:
    with _vault_conn_for_owner(owner_email) as conn:
        _ensure_connectors_table(conn)
        conn.execute("DELETE FROM user_connectors WHERE connector_id = ?", (connector_id,))
        conn.commit()
    append_audit_log(
        owner_email,
        "connector_disconnected",
        f"{connector_id}:purge={delete_synced_data}",
    )
    return {"connector_id": connector_id, "enabled": False, "purged": delete_synced_data}
