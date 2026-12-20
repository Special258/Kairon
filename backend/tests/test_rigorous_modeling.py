import json
from pathlib import Path
from typing import Any, Dict

import pandas as pd
from fastapi.testclient import TestClient

from app.main import app
from app.ml_config import (
    COST_MATRIX_USD,
    RIGOROUS_CATEGORICAL_FEATURES,
    RIGOROUS_NUMERIC_FEATURES,
)
from app.predictor import get_artifacts, predict_batch_df, predict_single, simulate_what_if
from app.schemas import CustomerProfile

client = TestClient(app)
ROOT_DIR = Path(__file__).resolve().parents[2]
METADATA_PATH = ROOT_DIR / "backend" / "models" / "metadata.json"


def _load_metadata() -> Dict[str, Any]:
    with open(METADATA_PATH, "r", encoding="utf-8") as fh:
        return json.load(fh)


def test_phase3_artifacts_and_calibration_metadata() -> None:
    model, preprocessor, metadata = get_artifacts()
    assert model is not None
    assert preprocessor is not None
    assert metadata.get("pipeline_mode") == "raw_df"
    assert metadata.get("input_columns") == RIGOROUS_NUMERIC_FEATURES + RIGOROUS_CATEGORICAL_FEATURES

    # Honest held-out metrics from real IBM Telco data
    assert 0.80 <= float(metadata["roc_auc"]) <= 0.90
    assert 0.55 <= float(metadata["pr_auc"]) <= 0.80
    assert 0.10 <= float(metadata["brier_score"]) <= 0.20

    # Cost matrix & threshold persisted
    assert metadata["cost_matrix"] == COST_MATRIX_USD
    assert 0.05 <= float(metadata["decision_threshold"]) <= 0.50

    # Bootstrap 95% confidence intervals
    cis = metadata["confidence_intervals_95"]
    for metric_key in ["roc_auc", "pr_auc", "f1_score", "brier_score"]:
        assert metric_key in cis
        assert cis[metric_key]["ci_low"] <= cis[metric_key]["mean"] <= cis[metric_key]["ci_high"]

    # Calibration & resampling comparison logged
    cal = metadata["calibration_summary"]
    assert cal["chosen_method"] in {"uncalibrated", "sigmoid", "isotonic"}
    assert "cv_brier_uncalibrated" in cal
    assert "cv_brier_sigmoid" in cal
    assert "cv_brier_isotonic" in cal

    strategies = [row["strategy"] for row in metadata["class_weight_vs_smote"]]
    assert any("SMOTE" in s for s in strategies)
    assert any("Weighted" in s or "balanced" in s or "scale_pos_weight" in s for s in strategies)

    # Feature importances normalized cleanly to ~100%
    pct_sum = sum(float(item["importance_pct"]) for item in metadata["feature_importances"])
    assert 99.0 <= pct_sum <= 101.0


def test_phase3_model_metrics_and_diagnostics_backward_compatible() -> None:
    for endpoint in ["/api/model/metrics", "/api/model/diagnostics"]:
        resp = client.get(endpoint)
        assert resp.status_code == 200
        body = resp.json()
        for required_key in [
            "model_name",
            "version",
            "roc_auc",
            "accuracy",
            "precision",
            "recall",
            "f1_score",
            "confusion_matrix",
            "roc_curve",
            "feature_importances",
            "total_training_samples",
            "test_samples",
        ]:
            assert required_key in body
        assert body["total_training_samples"] == 5634
        assert body["test_samples"] == 1409


def test_phase3_single_whatif_and_batch_scoring_calibrated() -> None:
    risky = CustomerProfile(
        customer_id="TEST-P3-001",
        company_name="Northwind Telecom",
        tenure_months=2,
        monthly_charges=95.0,
        contract_type="Month-to-Month",
        payment_method="Electronic Check",
        support_tickets_90d=3,
        feature_adoption_rate=25.0,
        late_payments_count=1,
        nps_score=4,
        has_tech_support=False,
        usage_trend_pct=-15.0,
    )
    retained = CustomerProfile(
        customer_id="TEST-P3-001",
        company_name="Northwind Telecom",
        tenure_months=2,
        monthly_charges=95.0,
        contract_type="Two-Year",
        payment_method="Credit Card",
        support_tickets_90d=0,
        feature_adoption_rate=85.0,
        late_payments_count=0,
        nps_score=9,
        has_tech_support=True,
        usage_trend_pct=15.0,
    )
    single_pred = predict_single(risky)
    assert 0.0 <= single_pred.churn_probability <= 100.0
    assert single_pred.predicted_churn is True

    sim = simulate_what_if(risky, retained)
    assert sim.probability_delta < 0.0
    assert sim.revenue_saved > 0.0

    batch_df = pd.DataFrame([
        risky.model_dump(),
        retained.model_dump(),
    ])
    batch_out = predict_batch_df(batch_df)
    assert batch_out["total_records"] == 2
    assert len(batch_out["predictions"]) == 2
    assert batch_out["predictions"][0]["churn_probability"] > batch_out["predictions"][1]["churn_probability"]


def test_phase3_figures_generated() -> None:
    expected = [
        ROOT_DIR / "docs" / "figures" / "phase3_calibration_curve.png",
        ROOT_DIR / "docs" / "figures" / "phase3_pr_and_roc_curves.png",
        ROOT_DIR / "docs" / "figures" / "phase3_threshold_cost_curve.png",
    ]
    for fig_path in expected:
        assert fig_path.exists(), f"Missing Phase 3 figure: {fig_path}"
        assert fig_path.stat().st_size > 5_000
