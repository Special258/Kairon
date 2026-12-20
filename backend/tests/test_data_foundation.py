"""Phase 1 tests: training vs portfolio separation, real IBM Telco mapping, and Pydantic schema contracts."""

import json
import sqlite3
from pathlib import Path
from typing import Any, cast

import pandas as pd
import pytest

from app.data_contracts import (
    BatchScoredInputRow,
    CanonicalTrainingRow,
    RawTelcoRow,
    validate_dataframe_with_model,
)
from app.predictor import predict_batch_df

ROOT_DIR = Path(__file__).resolve().parents[2]
RAW_TELCO_PATH = ROOT_DIR / "ml" / "data" / "raw" / "ibm_telco_customer_churn.csv"
MAPPED_TELCO_PATH = ROOT_DIR / "ml" / "data" / "processed" / "ibm_telco_mapped.csv"
MAPPING_SPEC_PATH = ROOT_DIR / "ml" / "feature_mapping.json"
DB_PATH = ROOT_DIR / "backend" / "kairon.db"


def test_real_ibm_telco_raw_and_mapped_integrity():
    assert RAW_TELCO_PATH.exists(), "Raw IBM Telco dataset missing under ml/data/raw/"
    assert MAPPED_TELCO_PATH.exists(), "Mapped Telco CSV missing under ml/data/processed/"
    assert MAPPING_SPEC_PATH.exists(), "Feature mapping spec missing at ml/feature_mapping.json"

    raw_df = pd.read_csv(RAW_TELCO_PATH)
    mapped_df = pd.read_csv(MAPPED_TELCO_PATH)

    assert len(raw_df) == 7043
    assert len(mapped_df) == 7043
    assert int(pd.Series(mapped_df["customer_id"]).duplicated().sum()) == 0
    assert int(pd.Series(mapped_df["churn"]).sum()) == 1869

    # Honest mapping rule: unmapped B2B signals must remain null rather than fabricated
    for unmapped_col in ("support_tickets_90d", "late_payments_count", "usage_trend_pct", "nps_score"):
        assert bool(pd.Series(mapped_df[unmapped_col]).isna().all()), f"{unmapped_col} should remain null/unfabricated"

    # TotalCharges has 11 blank month-0 entries coerced cleanly to NaN
    total_missing_mask = pd.Series(mapped_df["total_charges"]).isna()
    assert int(total_missing_mask.sum()) == 11
    tenures_for_missing: Any = pd.Series(mapped_df.loc[total_missing_mask, "tenure_months"])
    assert bool((cast(Any, tenures_for_missing) == 0).all())

    with open(MAPPING_SPEC_PATH, "r", encoding="utf-8") as fh:
        spec = json.load(fh)
    mapped_targets = {item["target_column"] for item in spec["canonical_feature_mappings"]}
    expected_canonical = {
        "customer_id",
        "company_name",
        "tenure_months",
        "monthly_charges",
        "contract_type",
        "payment_method",
        "has_tech_support",
        "feature_adoption_rate",
        "support_tickets_90d",
        "late_payments_count",
        "usage_trend_pct",
        "nps_score",
    }
    assert expected_canonical.issubset(mapped_targets)


def test_pydantic_contracts_on_telco_sample_and_invalid_batch():
    raw_head = pd.read_csv(RAW_TELCO_PATH).head(25)
    raw_ok, raw_errs = validate_dataframe_with_model(raw_head, RawTelcoRow)
    assert raw_ok == 25 and raw_errs == []

    mapped_head = pd.read_csv(MAPPED_TELCO_PATH).head(25)
    proc_ok, proc_errs = validate_dataframe_with_model(mapped_head, CanonicalTrainingRow)
    assert proc_ok == 25 and proc_errs == []

    invalid_batch = pd.DataFrame(
        [
            {
                "customer_id": "",
                "company_name": "Bad Co",
                "tenure_months": -3,
                "monthly_charges": -100.0,
                "contract_type": "InvalidPlan",
                "payment_method": "Credit Card",
                "has_tech_support": True,
                "feature_adoption_rate": 150.0,
                "support_tickets_90d": 1,
                "late_payments_count": 0,
                "usage_trend_pct": 0.0,
                "nps_score": 8,
            }
        ]
    )
    ok_count, errs = validate_dataframe_with_model(invalid_batch, BatchScoredInputRow)
    assert ok_count == 0
    assert len(errs) == 1


def test_predict_batch_rejects_empty_dataframe():
    with pytest.raises(ValueError, match="Batch schema validation failed"):
        predict_batch_df(pd.DataFrame(columns=["customer_id", "monthly_charges", "contract_type"]))


def test_training_data_never_pollutes_portfolio_sqlite():
    if not DB_PATH.exists():
        pytest.skip("Runtime database does not exist yet")
    conn = sqlite3.connect(DB_PATH)
    try:
        rows = conn.execute("SELECT customer_id, company_name FROM accounts").fetchall()
    finally:
        conn.close()
    assert not any("Telco Account" in str(r[1]) for r in rows)
