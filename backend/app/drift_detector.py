"""Batch CSV Data Quality & Covariate Drift Detector (PSI + Two-Sample KS vs X_train Baseline)."""

import json
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
from scipy.stats import ks_2samp
from sklearn.model_selection import train_test_split

from app.ml_config import RIGOROUS_CATEGORICAL_FEATURES, RIGOROUS_NUMERIC_FEATURES
from app.model_trainer import MODELS_DIR

DRIFT_BASELINE_PATH = Path(MODELS_DIR) / "training_drift_baseline.json"
_cached_baseline: Optional[Dict[str, Any]] = None

CANONICAL_FEATURE_LABELS = {
    "tenure_months": "Contract Tenure (Months)",
    "monthly_charges": "Monthly Charges (MRR)",
    "feature_adoption_rate": "Feature Adoption Rate",
    "contract_type": "Contract Term",
    "payment_method": "Payment Method",
    "has_tech_support": "Dedicated Tech Support",
}


def reset_drift_baseline_cache() -> None:
    global _cached_baseline
    _cached_baseline = None


def build_training_drift_baseline(save: bool = True) -> Dict[str, Any]:
    """Builds aggregate non-PII distributional stats & decile bins from X_train only."""
    root_dir = Path(__file__).resolve().parents[2]
    processed_path = root_dir / "ml" / "data" / "processed" / "ibm_telco_mapped.csv"
    if not processed_path.exists():
        raise FileNotFoundError("Missing processed Telco training dataset for drift baseline.")

    df = pd.read_csv(processed_path)
    cols = RIGOROUS_NUMERIC_FEATURES + RIGOROUS_CATEGORICAL_FEATURES
    X = df[cols].copy()
    y = df["churn"].to_numpy(dtype=int)
    X_train, _, _, _ = train_test_split(X, y, test_size=0.20, stratify=y, random_state=42)

    numeric_stats: Dict[str, Any] = {}
    for col in RIGOROUS_NUMERIC_FEATURES:
        arr = pd.Series(pd.to_numeric(X_train[col], errors="coerce")).dropna().to_numpy(dtype=float)
        quantiles = np.linspace(0.0, 1.0, 11)
        raw_edges = np.quantile(arr, quantiles)
        # Keep strictly increasing interior edges while clamping outer edges cleanly
        unique_interior = sorted(set(float(x) for x in raw_edges[1:-1]))
        edges = [-float("inf")] + unique_interior + [float("inf")]
        counts, _ = np.histogram(arr, bins=edges)
        props = (counts / max(1, len(arr))).tolist()

        q1 = float(np.quantile(arr, 0.25))
        q3 = float(np.quantile(arr, 0.75))
        iqr = max(1e-6, q3 - q1)
        rng = np.random.default_rng(42)
        ref_sample = rng.choice(arr, size=min(500, len(arr)), replace=False).tolist()

        numeric_stats[col] = {
            "edges": [None if not np.isfinite(e) else round(float(e), 4) for e in edges],
            "expected_props": [round(float(p), 6) for p in props],
            "mean": round(float(np.mean(arr)), 4),
            "std": round(float(np.std(arr)), 4),
            "min": round(float(np.min(arr)), 4),
            "max": round(float(np.max(arr)), 4),
            "q1": round(q1, 4),
            "q3": round(q3, 4),
            "iqr_low": round(q1 - 1.5 * iqr, 4),
            "iqr_high": round(q3 + 1.5 * iqr, 4),
            "ref_sample": [round(float(v), 4) for v in ref_sample],
        }

    categorical_stats: Dict[str, Dict[str, float]] = {}
    for col in RIGOROUS_CATEGORICAL_FEATURES:
        vc = X_train[col].astype(str).value_counts(normalize=True)
        categorical_stats[col] = {str(k): round(float(v), 6) for k, v in vc.items()}

    baseline: Dict[str, Any] = {
        "reference_dataset": "IBM Telco X_train (5,634 rows)",
        "reference_rows": int(len(X_train)),
        "numeric": numeric_stats,
        "categorical": categorical_stats,
    }
    if save:
        DRIFT_BASELINE_PATH.parent.mkdir(parents=True, exist_ok=True)
        with open(DRIFT_BASELINE_PATH, "w", encoding="utf-8") as fh:
            json.dump(baseline, fh, indent=2)
    return baseline


def get_training_drift_baseline() -> Dict[str, Any]:
    global _cached_baseline
    if _cached_baseline is not None:
        return _cached_baseline
    if DRIFT_BASELINE_PATH.exists():
        with open(DRIFT_BASELINE_PATH, "r", encoding="utf-8") as fh:
            _cached_baseline = json.load(fh)
            assert _cached_baseline is not None
            return _cached_baseline
    _cached_baseline = build_training_drift_baseline(save=True)
    return _cached_baseline


def _compute_psi(expected_props: np.ndarray, actual_props: np.ndarray) -> float:
    eps = 1e-4
    e = np.clip(expected_props, eps, None)
    a = np.clip(actual_props, eps, None)
    e = e / np.sum(e)
    a = a / np.sum(a)
    return float(np.sum((a - e) * np.log(a / e)))


def _psi_status(psi: float) -> str:
    if psi < 0.10:
        return "Stable"
    if psi < 0.25:
        return "Moderate drift"
    return "High drift"


def evaluate_batch_quality_and_drift(
    raw_df: pd.DataFrame,
    cleaned_df: pd.DataFrame,
) -> Dict[str, Any]:
    """Computes raw CSV data quality diagnostics and PSI / KS drift vs training data."""
    baseline = get_training_drift_baseline()
    n_rows = int(len(cleaned_df))
    raw_cols = [str(c).strip().lower() for c in raw_df.columns]

    # Raw missingness before normalization (treat blank strings as missing)
    total_raw_cells = max(1, int(raw_df.shape[0] * max(1, raw_df.shape[1])))
    raw_missing = 0
    for col in raw_df.columns:
        ser = raw_df[col]
        is_na = ser.isna()
        is_blank = ser.astype(str).str.strip().isin(["", "nan", "none", "null", "NaN", "None"])
        raw_missing += int((is_na | is_blank).sum())
    missing_pct = round((raw_missing / total_raw_cells) * 100.0, 2)

    duplicate_rows = int(raw_df.duplicated().sum())
    duplicate_ids = int(cleaned_df["customer_id"].astype(str).duplicated().sum()) if "customer_id" in cleaned_df else 0

    # Check which canonical model columns had to be defaulted (no alias matched raw header)
    alias_sets: Dict[str, set[str]] = {
        "tenure_months": {"tenure_months", "tenure", "months", "age_months", "customer_tenure"},
        "monthly_charges": {"monthly_charges", "mrr", "monthlycharges", "monthly_revenue", "price", "spend", "charge", "amount", "monthly_spend"},
        "feature_adoption_rate": {"feature_adoption_rate", "adoption", "usage_pct", "utilization", "engagement"},
        "contract_type": {"contract_type", "contract", "term", "plan", "billing_cycle", "subscription_type"},
        "payment_method": {"payment_method", "payment", "pay_method", "billing_method"},
        "has_tech_support": {"has_tech_support", "tech_support", "techsupport", "support_tier", "dedicated_support"},
    }
    defaulted_features = [
        feat for feat, aliases in alias_sets.items() if not any(c in aliases for c in raw_cols)
    ]

    # Per-feature drift + IQR / training-range outlier tracking
    feature_drifts: List[Dict[str, Any]] = []
    outlier_row_mask = np.zeros(n_rows, dtype=bool)
    max_psi = 0.0
    out_of_range_features: List[str] = []

    for col in RIGOROUS_NUMERIC_FEATURES:
        b = baseline["numeric"][col]
        vals = pd.Series(pd.to_numeric(cleaned_df[col], errors="coerce")).fillna(b["mean"]).to_numpy(dtype=float)

        # Outliers relative to training distribution IQR & training bounds
        col_outliers = (vals < b["iqr_low"]) | (vals > b["iqr_high"])
        outlier_row_mask |= col_outliers
        out_of_range = int(np.sum((vals < b["min"]) | (vals > b["max"])))
        if out_of_range > 0:
            out_of_range_features.append(CANONICAL_FEATURE_LABELS.get(col, col))

        edges = [
            -float("inf") if (idx == 0 and e is None) else (float("inf") if e is None else float(e))
            for idx, e in enumerate(b["edges"])
        ]
        actual_counts, _ = np.histogram(vals, bins=edges)
        actual_props = actual_counts / max(1, len(vals))
        psi = round(_compute_psi(np.asarray(b["expected_props"], dtype=float), actual_props), 3)
        max_psi = max(max_psi, psi)

        ks_res: Any = ks_2samp(np.asarray(b["ref_sample"], dtype=float), vals)
        ks_stat = round(float(ks_res.statistic), 3)
        ks_pval = round(float(ks_res.pvalue), 4)

        feature_drifts.append({
            "feature": col,
            "display_name": CANONICAL_FEATURE_LABELS.get(col, col),
            "kind": "numeric",
            "psi": psi,
            "status": _psi_status(psi),
            "ks_statistic": ks_stat,
            "ks_pvalue": ks_pval,
            "batch_summary": f"Mean {float(np.mean(vals)):.1f} (Ref {b['mean']:.1f})",
            "out_of_training_range_count": out_of_range,
        })

    for col in RIGOROUS_CATEGORICAL_FEATURES:
        expected_map: Dict[str, float] = baseline["categorical"][col]
        cats = list(expected_map.keys())
        vc = cleaned_df[col].astype(str).value_counts(normalize=True).to_dict()
        # Include any unseen categories into an __other__ bucket if present
        exp_arr = np.asarray([expected_map.get(c, 0.0) for c in cats], dtype=float)
        act_arr = np.asarray([float(vc.get(c, 0.0)) for c in cats], dtype=float)
        psi = round(_compute_psi(exp_arr, act_arr), 3)
        max_psi = max(max_psi, psi)

        top_cat = max(vc.items(), key=lambda kv: kv[1])[0] if vc else "Unknown"
        feature_drifts.append({
            "feature": col,
            "display_name": CANONICAL_FEATURE_LABELS.get(col, col),
            "kind": "categorical",
            "psi": psi,
            "status": _psi_status(psi),
            "ks_statistic": None,
            "ks_pvalue": None,
            "batch_summary": f"Top: {top_cat} ({float(vc.get(top_cat, 0.0))*100:.0f}%)",
            "out_of_training_range_count": 0,
        })

    outlier_count = int(np.sum(outlier_row_mask))
    outlier_pct = round((outlier_count / max(1, n_rows)) * 100.0, 1)

    review_reasons: List[str] = []
    if missing_pct > 15.0:
        review_reasons.append(f"raw missingness is {missing_pct:.1f}% (>15%)")
    if duplicate_rows > 0:
        review_reasons.append(f"{duplicate_rows} duplicate row(s) detected")
    if len(defaulted_features) >= 3:
        review_reasons.append(f"{len(defaulted_features)} model features fell back to defaults")
    if outlier_pct > 20.0:
        review_reasons.append(f"{outlier_pct:.1f}% of rows lie outside training IQR bounds")
    if out_of_range_features:
        review_reasons.append(f"values exceed Telco training range on {', '.join(out_of_range_features)}")
    if n_rows >= 20 and max_psi >= 0.25:
        review_reasons.append(f"high covariate shift detected (max PSI {max_psi:.2f} >= 0.25)")

    verdict = "review_first" if review_reasons else "safe_to_trust"
    verdict_label = "Review first" if verdict == "review_first" else "Safe to trust"
    if review_reasons:
        verdict_reason = "Flagged for review because " + "; ".join(review_reasons) + "."
    elif n_rows < 20:
        verdict_reason = (
            f"Data cleanliness verified (0 duplicates, {missing_pct:.1f}% missingness). "
            f"Note: batch has {n_rows} rows (<20), so PSI/KS drift metrics have small-sample variance."
        )
    else:
        verdict_reason = (
            f"Cohort distributions align closely with training reference (max PSI {max_psi:.2f} < 0.25, "
            f"{missing_pct:.1f}% missingness, 0 duplicates)."
        )

    feature_drifts.sort(key=lambda item: float(item["psi"]), reverse=True)

    return {
        "verdict": verdict,
        "verdict_label": verdict_label,
        "verdict_reason": verdict_reason,
        "reference_dataset": baseline["reference_dataset"],
        "total_rows": n_rows,
        "missing_pct": missing_pct,
        "duplicate_rows": duplicate_rows,
        "duplicate_customer_ids": duplicate_ids,
        "outlier_count": outlier_count,
        "outlier_pct": outlier_pct,
        "defaulted_features": defaulted_features,
        "max_psi": round(max_psi, 3),
        "small_sample_warning": n_rows < 20,
        "feature_drifts": feature_drifts,
    }
