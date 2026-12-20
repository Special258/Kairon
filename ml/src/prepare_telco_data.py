"""Phase 1 ETL script: maps real IBM Telco Customer Churn CSV to Kairon's canonical schema.

Strictly separates training data (/ml/data/) from runtime portfolio storage (/backend/kairon.db).
Never fabricates unmapped behavioral B2B features (tickets, late payments, usage trend, NPS).
"""

import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, cast

import pandas as pd

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.data_contracts import (  # pyright: ignore[reportMissingImports]  # noqa: E402
    CanonicalTrainingRow,
    RawTelcoRow,
    validate_dataframe_with_model,
)

RAW_PATH = ROOT_DIR / "ml" / "data" / "raw" / "ibm_telco_customer_churn.csv"
PROCESSED_PATH = ROOT_DIR / "ml" / "data" / "processed" / "ibm_telco_mapped.csv"
MAPPING_PATH = ROOT_DIR / "ml" / "feature_mapping.json"

ADDON_SERVICE_COLUMNS = [
    "MultipleLines",
    "OnlineSecurity",
    "OnlineBackup",
    "DeviceProtection",
    "TechSupport",
    "StreamingTV",
    "StreamingMovies",
]


def map_telco_to_canonical(raw_df: pd.DataFrame, mapping_spec: Dict[str, Any]) -> pd.DataFrame:
    """Applies documented IBM Telco -> Kairon mapping without fabricating unmapped features."""
    mappings = {
        item["target_column"]: item
        for item in mapping_spec.get("canonical_feature_mappings", [])
    }

    contract_map: Dict[str, str] = mappings["contract_type"]["value_map"]
    payment_map: Dict[str, str] = mappings["payment_method"]["value_map"]
    support_map: Dict[str, bool] = mappings["has_tech_support"]["value_map"]
    target_map: Dict[str, int] = mapping_spec["target"]["value_map"]

    active_addons = raw_df[ADDON_SERVICE_COLUMNS].eq("Yes").sum(axis=1)
    adoption_rate = ((active_addons / float(len(ADDON_SERVICE_COLUMNS))) * 100.0).round(1)
    total_charges = pd.Series(pd.to_numeric(raw_df["TotalCharges"], errors="coerce"), dtype="Float64")
    cust_ids = raw_df["customerID"].astype(str).str.strip()

    mapped = pd.DataFrame(
        {
            "customer_id": cust_ids,
            "company_name": cust_ids.map(lambda cid: f"Telco Account {cid}"),
            "tenure_months": raw_df["tenure"].astype(int),
            "monthly_charges": raw_df["MonthlyCharges"].astype(float),
            "contract_type": raw_df["Contract"].map(lambda v: contract_map[str(v)]),
            "payment_method": raw_df["PaymentMethod"].map(lambda v: payment_map[str(v)]),
            "has_tech_support": raw_df["TechSupport"].map(lambda v: support_map[str(v)]).astype(bool),
            "feature_adoption_rate": adoption_rate.astype(float),
            # Honestly unmapped in IBM Telco: left as missing (NA) rather than fabricated
            "support_tickets_90d": pd.Series([pd.NA] * len(raw_df), dtype="Int64"),
            "late_payments_count": pd.Series([pd.NA] * len(raw_df), dtype="Int64"),
            "usage_trend_pct": pd.Series([pd.NA] * len(raw_df), dtype="Float64"),
            "nps_score": pd.Series([pd.NA] * len(raw_df), dtype="Int64"),
            "total_charges": total_charges,
            "churn": raw_df["Churn"].map(lambda v: target_map[str(v)]).astype(int),
        }
    )
    return mapped


def build_processed_dataset() -> pd.DataFrame:
    if not RAW_PATH.exists():
        raise FileNotFoundError(f"Raw dataset missing at {RAW_PATH}")
    if not MAPPING_PATH.exists():
        raise FileNotFoundError(f"Feature mapping file missing at {MAPPING_PATH}")

    with open(MAPPING_PATH, "r", encoding="utf-8") as fh:
        mapping_spec = json.load(fh)

    raw_df = pd.read_csv(RAW_PATH)
    raw_ok, raw_errs = validate_dataframe_with_model(raw_df, RawTelcoRow)
    if raw_errs:
        raise ValueError(f"Raw Telco validation failed ({raw_ok} passed): {raw_errs[:3]}")

    processed_df = map_telco_to_canonical(raw_df, mapping_spec)
    proc_ok, proc_errs = validate_dataframe_with_model(processed_df, CanonicalTrainingRow)
    if proc_errs:
        raise ValueError(f"Processed Telco validation failed ({proc_ok} passed): {proc_errs[:3]}")

    os.makedirs(PROCESSED_PATH.parent, exist_ok=True)
    processed_df.to_csv(PROCESSED_PATH, index=False)
    return processed_df


if __name__ == "__main__":
    df_out = build_processed_dataset()
    churn_series: Any = pd.Series(df_out["churn"])
    churn_count = int(cast(Any, churn_series).sum())
    churn_rate = float(cast(Any, churn_series).mean()) * 100.0
    print(f"Validated and wrote {len(df_out)} rows to {PROCESSED_PATH}")
    print(f"Churn positive rate: {churn_rate:.2f}% ({churn_count}/{len(df_out)})")
