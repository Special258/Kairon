"""Automated tests for Kaplan-Meier survival curves, Isolation Forest early warnings, and Power BI export pack."""

import io

from fastapi.testclient import TestClient

from app.database import init_db
from app.main import app
from app.security import create_session_token
from app.survival_forecast import get_survival_curves_report

client = TestClient(app)

init_db()
_surv_jwt, _ = create_session_token({
    "id": "test-surv-user",
    "email": "surv-qa@yourdomain.com",
    "name": "Survival QA",
    "workspace_name": "Survival Lab",
    "role": "Customer Success Lead",
})
SURV_HEADERS = {"Authorization": f"Bearer {_surv_jwt}"}


def _cleanup_surv_user():
    client.delete("/api/accounts", headers=SURV_HEADERS)


def test_survival_curves_report_structure_and_ci_ordering():
    report = get_survival_curves_report()
    assert "Kaplan-Meier" in report["estimator"]
    assert report["reference_rows"] > 1000
    segs = {s["segment"]: s for s in report["segments"]}
    assert set(segs.keys()) == {"Month-to-Month", "One-Year", "Two-Year"}
    for s in segs.values():
        assert s["survival_12m_ci_low_pct"] <= s["survival_12m_pct"] <= s["survival_12m_ci_high_pct"]
        assert len(s["curve_points"]) >= 6
    assert segs["Two-Year"]["survival_12m_pct"] > segs["Month-to-Month"]["survival_12m_pct"]


def test_survival_endpoint_requires_auth_and_returns_data():
    unauth = client.get("/api/portfolio/survival")
    assert unauth.status_code == 401

    resp = client.get("/api/portfolio/survival", headers=SURV_HEADERS)
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["segments"]) == 3


def test_batch_predict_emits_survival_ci_and_isolation_forest_early_warning():
    _cleanup_surv_user()
    csv_body = (
        "customer_id,company_name,tenure_months,monthly_charges,contract_type,payment_method,"
        "support_tickets_90d,feature_adoption_rate,late_payments_count,nps_score,has_tech_support,usage_trend_pct\n"
        "SURV-OK-1,Healthy Pine Systems,38,180,Two-Year,Credit Card,0,88,0,9,true,12\n"
        "SURV-WARN-2,Spike Alert Corp,3,2400,Month-to-Month,Electronic Check,7,14,3,2,false,-45\n"
    )
    try:
        resp = client.post(
            "/api/predict/batch",
            files={"file": ("cohort.csv", io.BytesIO(csv_body.encode("utf-8")), "text/csv")},
            headers=SURV_HEADERS,
        )
        assert resp.status_code == 200
        body = resp.json()
        forecast = body["future_forecast"]
        assert forecast["retained_arr_3m_low"] <= forecast["retained_arr_3m_high"]
        assert forecast["retained_arr_6m_low"] <= forecast["retained_arr_6m_high"]
        assert forecast["retained_arr_12m_low"] <= forecast["retained_arr_12m_high"]

        preds = {p["customer_id"]: p for p in body["predictions"]}
        assert preds["SURV-WARN-2"]["early_warning"] is True
        assert preds["SURV-WARN-2"]["anomaly_score"] > 30.0
        assert "Usage contraction" in preds["SURV-WARN-2"]["early_warning_reason"]

        anom_resp = client.get("/api/portfolio/anomalies", headers=SURV_HEADERS)
        assert anom_resp.status_code == 200
        anom_data = anom_resp.json()
        assert anom_data["total_accounts"] == 2
        assert anom_data["early_warning_count"] >= 1
        assert any(a["customer_id"] == "SURV-WARN-2" for a in anom_data["flagged_accounts"])

        bi_resp = client.get("/api/portfolio/export-pack", headers=SURV_HEADERS)
        assert bi_resp.status_code == 200
        assert "text/csv" in bi_resp.headers.get("content-type", "")
        csv_text = bi_resp.text
        assert "customer_id,company_name,segment,contract_type" in csv_text
        assert "SURV-WARN-2" in csv_text
    finally:
        _cleanup_surv_user()
