import json
from pathlib import Path
from typing import Any, Dict

import pandas as pd
from fastapi.testclient import TestClient

from app.explainability import SHAP_BACKGROUND_FILENAME
from app.main import app
from app.ml_config import RIGOROUS_CATEGORICAL_FEATURES, RIGOROUS_NUMERIC_FEATURES
from app.model_trainer import MODELS_DIR
from app.predictor import predict_batch_df, predict_single
from app.schemas import CustomerProfile

client = TestClient(app)
ROOT_DIR = Path(__file__).resolve().parents[2]
CANONICAL_FEATURES = set(RIGOROUS_NUMERIC_FEATURES + RIGOROUS_CATEGORICAL_FEATURES)


def test_phase4_shap_artifacts_and_metrics_fields() -> None:
    bg_path = Path(MODELS_DIR) / SHAP_BACKGROUND_FILENAME
    assert bg_path.exists()

    with open(Path(MODELS_DIR) / "metadata.json", "r", encoding="utf-8") as fh:
        meta: Dict[str, Any] = json.load(fh)

    assert "shap_base_value_pct" in meta
    base_val = float(meta["shap_base_value_pct"])
    assert 15.0 <= base_val <= 40.0

    global_shap = meta["global_shap_importances"]
    assert len(global_shap) == len(CANONICAL_FEATURES)
    pct_sum = sum(float(item["importance_pct"]) for item in global_shap)
    assert 99.0 <= pct_sum <= 101.0

    resp = client.get("/api/model/metrics")
    assert resp.status_code == 200
    body = resp.json()
    assert body["shap_base_value_pct"] == meta["shap_base_value_pct"]
    assert len(body["global_shap_importances"]) == len(CANONICAL_FEATURES)


def test_phase4_single_prediction_shap_additivity_and_direction() -> None:
    with open(Path(MODELS_DIR) / "metadata.json", "r", encoding="utf-8") as fh:
        meta = json.load(fh)
    base_val = float(meta["shap_base_value_pct"])

    high_risk_profile = CustomerProfile(
        customer_id="SHAP-001",
        company_name="Solstice Cloud",
        tenure_months=2,
        monthly_charges=96.0,
        contract_type="Month-to-Month",
        payment_method="Electronic Check",
        support_tickets_90d=4,
        feature_adoption_rate=16.7,
        late_payments_count=1,
        nps_score=4,
        has_tech_support=False,
        usage_trend_pct=-20.0,
    )
    low_risk_profile = CustomerProfile(
        customer_id="SHAP-002",
        company_name="Granite Enterprise",
        tenure_months=64,
        monthly_charges=24.0,
        contract_type="Two-Year",
        payment_method="Credit Card",
        support_tickets_90d=0,
        feature_adoption_rate=83.3,
        late_payments_count=0,
        nps_score=9,
        has_tech_support=True,
        usage_trend_pct=12.0,
    )

    pred_high = predict_single(high_risk_profile)
    assert pred_high.shap_base_value_pct == base_val
    assert len(pred_high.top_drivers) == len(CANONICAL_FEATURES)
    for drv in pred_high.top_drivers:
        assert drv.feature_name in CANONICAL_FEATURES
        assert "SHAP attribution:" in drv.description
        if drv.impact_score >= 0:
            assert drv.impact_type == "risk_increasing"
        else:
            assert drv.impact_type == "risk_reducing"

    # Shapley additivity: base_value + sum(impact_scores) ~= churn_probability
    reconstructed = base_val + sum(d.impact_score for d in pred_high.top_drivers)
    assert abs(reconstructed - pred_high.churn_probability) <= 0.25

    pred_low = predict_single(low_risk_profile)
    contract_high = next(d for d in pred_high.top_drivers if d.feature_name == "contract_type")
    contract_low = next(d for d in pred_low.top_drivers if d.feature_name == "contract_type")
    assert contract_high.impact_score > 0.0
    assert contract_low.impact_score < 0.0


def test_phase4_batch_vectorized_shap_drivers() -> None:
    df = pd.DataFrame([
        {
            "customer_id": "SHAP-B1",
            "company_name": "Alpha Inc",
            "tenure_months": 3,
            "monthly_charges": 92.0,
            "contract_type": "Month-to-Month",
            "payment_method": "Electronic Check",
            "support_tickets_90d": 3,
            "feature_adoption_rate": 33.3,
            "late_payments_count": 1,
            "nps_score": 5,
            "has_tech_support": False,
            "usage_trend_pct": -10.0,
        },
        {
            "customer_id": "SHAP-B2",
            "company_name": "Omega Ltd",
            "tenure_months": 58,
            "monthly_charges": 40.0,
            "contract_type": "Two-Year",
            "payment_method": "Bank Transfer",
            "support_tickets_90d": 0,
            "feature_adoption_rate": 83.3,
            "late_payments_count": 0,
            "nps_score": 9,
            "has_tech_support": True,
            "usage_trend_pct": 10.0,
        },
    ])
    out = predict_batch_df(df)
    for row in out["predictions"]:
        assert len(row["top_drivers"]) == 3
        assert all("pts)" in drv for drv in row["top_drivers"])


def test_phase4_shap_figures_saved() -> None:
    for fig_name in [
        "phase4_shap_global_bar.png",
        "phase4_shap_beeswarm.png",
        "phase4_shap_waterfall_high_risk.png",
        "phase4_shap_waterfall_retained.png",
    ]:
        fig_path = ROOT_DIR / "docs" / "figures" / fig_name
        assert fig_path.exists(), f"Missing Phase 4 figure: {fig_path}"
        assert fig_path.stat().st_size > 5_000
