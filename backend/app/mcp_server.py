"""Read-only OAuth 2.1 PKCE scoped Kairon MCP Server for Claude Desktop & ChatGPT."""

from __future__ import annotations

import hashlib
import hmac
import os
import secrets
from typing import Any, Dict, List

from .ai_gateway import execute_allowlisted_query
from .tenant_vault import append_audit_log

MCP_TOOLS: List[Dict[str, Any]] = [
    {
        "name": "query_portfolio",
        "description": "Execute an allow-listed read-only portfolio summary or top-risk query.",
        "readOnlyHint": True,
        "inputSchema": {
            "type": "object",
            "properties": {
                "template_id": {
                    "type": "string",
                    "enum": ["portfolio_summary", "top_risk_accounts", "high_risk_workflows"],
                },
                "limit": {"type": "integer", "minimum": 1, "maximum": 25},
            },
            "required": ["template_id"],
        },
    },
    {
        "name": "get_account",
        "description": "Fetch a single account's churn probability, ARR at risk, and telemetry from the user's vault.",
        "readOnlyHint": True,
        "inputSchema": {
            "type": "object",
            "properties": {"customer_id": {"type": "string"}},
            "required": ["customer_id"],
        },
    },
]


def issue_pkce_challenge_token(owner_email: str, code_challenge: str) -> str:
    secret = (os.getenv("KAIRON_MASTER_KEY") or "kairon-dev-mcp-secret").encode("utf-8")
    nonce = secrets.token_urlsafe(12)
    raw = f"{owner_email}:{code_challenge}:{nonce}".encode("utf-8")
    sig = hmac.new(secret, raw, hashlib.sha256).hexdigest()[:24]
    append_audit_log(owner_email, "mcp_pkce_issued", "claude_mcp")
    return f"kmcp_{nonce}_{sig}"


def call_scoped_mcp_tool(owner_email: str, tool_name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
    """Execute a read-only MCP tool strictly inside the authenticated user's isolated SQLite vault."""
    append_audit_log(owner_email, "mcp_tool_call", tool_name)
    if tool_name == "query_portfolio":
        template_id = str(arguments.get("template_id") or "portfolio_summary")
        if template_id == "account_detail":
            raise ValueError("Use get_account for single-account lookups.")
        limit = int(arguments.get("limit") or 10)
        return execute_allowlisted_query(owner_email, template_id, [limit])
    if tool_name == "get_account":
        cid = str(arguments.get("customer_id") or "").strip()
        if not cid:
            raise ValueError("customer_id is required.")
        return execute_allowlisted_query(owner_email, "account_detail", [cid])
    raise ValueError(f"Unknown or write-blocked MCP tool: {tool_name}")
