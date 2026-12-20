"""Pre-deployment security, multi-tenant isolation, and CSV ingestion tests."""

import io
from fastapi.testclient import TestClient

from app.database import init_db
from app.main import app
from app.security import create_session_token

client = TestClient(app)
init_db()


def _headers_for(user_id: str, email: str) -> dict[str, str]:
    token, _ = create_session_token({
        "id": user_id,
        "email": email,
        "name": user_id,
        "workspace_name": f"{user_id} Workspace",
        "role": "Customer Success Lead",
    })
    return {"Authorization": f"Bearer {token}"}


USER_A_HEADERS = _headers_for("tenant-a", "tenant.a@example.com")
USER_B_HEADERS = _headers_for("tenant-b", "tenant.b@example.com")


def test_multi_tenant_isolation_notes_workspace_workflows_history():
    # User A sets workspace, saves account, adds note, updates workflow
    res_ws_a = client.post("/api/workspace", json={"workspace_name": "Alpha Corp HQ"}, headers=USER_A_HEADERS)
    assert res_ws_a.status_code == 200
    res_ws_b = client.post("/api/workspace", json={"workspace_name": "Beta Labs HQ"}, headers=USER_B_HEADERS)
    assert res_ws_b.status_code == 200

    assert client.get("/api/workspace", headers=USER_A_HEADERS).json()["workspace_name"] == "Alpha Corp HQ"
    assert client.get("/api/workspace", headers=USER_B_HEADERS).json()["workspace_name"] == "Beta Labs HQ"

    acc_payload = {
        "id": "shared-acc-1",
        "customer_id": "CUST-ISO-1",
        "company_name": "Alpha Secret Co",
        "monthly_charges": 1500.0,
        "churn_probability": 62.0,
        "risk_tier": "High",
        "revenue_at_risk": 11160.0,
        "estimated_clv": 24000.0,
        "profile": {"contract_type": "Month-to-Month"},
    }
    assert client.post("/api/accounts", json=acc_payload, headers=USER_A_HEADERS).status_code == 200
    assert client.post(
        "/api/reviews/CUST-ISO-1/notes",
        json={"note": "Private Alpha note", "author_name": "Alice"},
        headers=USER_A_HEADERS,
    ).status_code == 200
    assert client.put(
        "/api/workflows/CUST-ISO-1",
        json={"status": "In progress", "owner": "Alice"},
        headers=USER_A_HEADERS,
    ).status_code == 200

    # User B must not see User A's accounts, notes, workflows, or prediction history
    b_accounts = client.get("/api/accounts", headers=USER_B_HEADERS).json()
    assert all(a["company_name"] != "Alpha Secret Co" for a in b_accounts)

    b_notes = client.get("/api/reviews/CUST-ISO-1/notes", headers=USER_B_HEADERS).json()
    assert b_notes == []

    b_workflows = client.get("/api/workflows", headers=USER_B_HEADERS).json()
    assert "CUST-ISO-1" not in b_workflows

    b_history = client.get("/api/predictions/history?limit=25", headers=USER_B_HEADERS).json()
    assert all(h["company_name"] != "Alpha Secret Co" for h in b_history)


def test_spa_blocks_path_traversal():
    res = client.get("/../../backend/.env")
    assert res.status_code in (200, 404)
    if res.status_code == 200:
        assert "JWT_SECRET" not in res.text
        assert "SMTP_PASSWORD" not in res.text
        assert 'id="root"' in res.text


def test_batch_csv_handles_bom_aliases_and_currency_formatting():
    csv_text = "\ufeffcustomer_id,company_name,mrr,plan\nC-901,Bombay Cloud,\"$1,250.50\",Month-to-Month\n"
    files = {"file": ("export.csv", io.BytesIO(csv_text.encode("utf-8")), "text/csv")}
    res = client.post("/api/predict/batch", files=files, headers=USER_A_HEADERS)
    assert res.status_code == 200
    data = res.json()
    assert data["total_records"] == 1
    assert data["predictions"][0]["monthly_charges"] == 1250.5


def test_batch_csv_rejects_empty_rows_gracefully():
    empty_csv = "customer_id,company_name,monthly_charges,contract_type\n"
    files = {"file": ("empty.csv", io.BytesIO(empty_csv.encode("utf-8")), "text/csv")}
    res = client.post("/api/predict/batch", files=files, headers=USER_A_HEADERS)
    assert res.status_code == 400
