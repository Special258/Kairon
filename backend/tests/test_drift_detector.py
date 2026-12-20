from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

from app.drift_detector import (
    DRIFT_BASELINE_PATH,
    evaluate_batch_quality_and_drift,
    get_training_drift_baseline,
)
from app.main import app
from tests.test_api import DEMO_HEADERS

client = TestClient(app)
ROOT_DIR = Path(__file__).resolve().parents[2]


def test_training_drift_baseline_built_from_x_train() -> None:
    baseline = get_training_drift_baseline()
    assert DRIFT_BASELINE_PATH.exists()
    assert baseline["reference_rows"] == 5634
    assert set(baseline["numeric"].keys()) == {"tenure_months", "monthly_charges", "feature_adoption_rate"}
    assert set(baseline["categorical"].keys()) == {"contract_type", "payment_method", "has_tech_support"}


def test_in_distribution_telco_cohort_is_safe_to_trust() -> None:
    from app.ml_config import RIGOROUS_CATEGORICAL_FEATURES, RIGOROUS_NUMERIC_FEATURES
    from app.predictor import normalize_and_clean_batch_df

    telco_path = ROOT_DIR / "ml" / "data" / "processed" / "ibm_telco_mapped.csv"
    cols = RIGOROUS_NUMERIC_FEATURES + RIGOROUS_CATEGORICAL_FEATURES
    raw_df = pd.read_csv(telco_path)[cols].sample(60, random_state=7).copy()
    raw_df["customer_id"] = [f"SAFE-{i}" for i in range(len(raw_df))]
    raw_df["company_name"] = [f"Cohort Account {i}" for i in range(len(raw_df))]
    cleaned_df = normalize_and_clean_batch_df(raw_df)
    report = evaluate_batch_quality_and_drift(raw_df, cleaned_df)
    assert report["verdict"] == "safe_to_trust"
    assert report["verdict_label"] == "Safe to trust"
    assert report["duplicate_rows"] == 0
    assert report["missing_pct"] == 0.0
    assert report["max_psi"] < 0.25


def test_drifted_and_noisy_b2b_batch_flags_review_first() -> None:
    noisy_raw = pd.DataFrame([
        {
            "customer_id": f"DRIFT-{i // 2}",
            "company_name": "Enterprise Drift Corp",
            "tenure_months": 4,
            "monthly_charges": 2400.0,
            "contract_type": "Month-to-Month",
            "payment_method": "Manual Invoice",
            "support_tickets_90d": 5,
            "feature_adoption_rate": 95.0,
            "late_payments_count": 2,
            "nps_score": 4,
            "has_tech_support": False,
            "usage_trend_pct": -20.0,
        }
        for i in range(24)
    ])
    report = evaluate_batch_quality_and_drift(noisy_raw, noisy_raw)
    assert report["verdict"] == "review_first"
    assert report["verdict_label"] == "Review first"
    assert report["duplicate_rows"] > 0
    assert report["max_psi"] >= 0.25


def test_batch_predict_endpoint_returns_data_quality_and_drift() -> None:
    csv_content = (
        "customer_id,company_name,tenure_months,monthly_charges,contract_type,payment_method,has_tech_support,feature_adoption_rate\n"
        "DQ-101,Horizon Corp,14,65.0,One-Year,Credit Card,True,50.0\n"
        "DQ-102,Vertex Ltd,5,88.0,Month-to-Month,Electronic Check,False,16.7\n"
    )
    files = {"file": ("dq_probe.csv", csv_content.encode("utf-8"), "text/csv")}
    resp = client.post("/api/predict/batch", files=files, headers=DEMO_HEADERS)
    assert resp.status_code == 200
    body = resp.json()
    assert "data_quality_and_drift" in body
    dq = body["data_quality_and_drift"]
    assert dq["verdict"] in {"safe_to_trust", "review_first"}
    assert len(dq["feature_drifts"]) == 6
    for pred in body["predictions"]:
        client.delete(f"/api/accounts/{pred['customer_id']}", headers=DEMO_HEADERS)
