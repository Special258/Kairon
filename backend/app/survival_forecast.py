"""Kaplan-Meier Survival Analysis (lifelines) by Contract Segment & 3M/6M/12M ARR Confidence Bounds."""

from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd
from lifelines import KaplanMeierFitter
from sklearn.model_selection import train_test_split

from app.model_trainer import MODELS_DIR

SURVIVAL_BUNDLE_PATH = Path(MODELS_DIR) / "kaplan_meier_survival.joblib"
_cached_survival: Optional[Dict[str, Any]] = None

CONTRACT_ORDER = ["Month-to-Month", "One-Year", "Two-Year"]


def reset_survival_cache() -> None:
    global _cached_survival
    _cached_survival = None


def _conditional_survival_with_ci(
    kmf: KaplanMeierFitter,
    start_month: float,
    horizon_months: float,
) -> Dict[str, float]:
    """Computes P(T > t + h | T > t) with Greenwood 95% confidence bounds."""
    s_df = kmf.survival_function_
    ci_df = kmf.confidence_interval_survival_function_
    t_vals = s_df.index.to_numpy(dtype=float)

    def _interp_at(arr_y: np.ndarray, t: float) -> float:
        idx = int(np.searchsorted(t_vals, t, side="right")) - 1
        idx = max(0, min(len(arr_y) - 1, idx))
        return float(arr_y[idx])

    s_vals = s_df.iloc[:, 0].to_numpy(dtype=float)
    low_vals = ci_df.iloc[:, 0].to_numpy(dtype=float)
    high_vals = ci_df.iloc[:, 1].to_numpy(dtype=float)

    s_t = max(1e-4, _interp_at(s_vals, start_month))
    s_th = _interp_at(s_vals, start_month + horizon_months)
    l_th = _interp_at(low_vals, start_month + horizon_months)
    h_th = _interp_at(high_vals, start_month + horizon_months)

    point = max(0.0, min(1.0, s_th / s_t))
    # Approximate conditional interval scaling around conditional point survival
    half_width = max(0.015, ((h_th - l_th) / max(1e-4, 2.0 * s_t)))
    low = max(0.0, min(point, point - half_width))
    high = min(1.0, max(point, point + half_width))
    return {"point": round(point, 4), "low": round(low, 4), "high": round(high, 4)}


def build_survival_models(save: bool = True) -> Dict[str, Any]:
    """Fits Kaplan-Meier survival curves strictly on X_train (tenure_months + churn event)."""
    root_dir = Path(__file__).resolve().parents[2]
    processed_path = root_dir / "ml" / "data" / "processed" / "ibm_telco_mapped.csv"
    df = pd.read_csv(processed_path)
    y = df["churn"].to_numpy(dtype=int)
    train_df, _, y_train, _ = train_test_split(df, y, test_size=0.20, stratify=y, random_state=42)
    train_df = train_df.reset_index(drop=True)
    train_df["event"] = y_train
    train_df["duration"] = pd.Series(pd.to_numeric(train_df["tenure_months"], errors="coerce")).fillna(1).clip(lower=1)

    segments_data: Dict[str, Any] = {}
    summary_cards: List[Dict[str, Any]] = []

    for seg in CONTRACT_ORDER:
        sub = train_df[train_df["contract_type"].astype(str) == seg]
        kmf = KaplanMeierFitter()
        kmf.fit(durations=sub["duration"], event_observed=sub["event"], label=seg)

        s_df = kmf.survival_function_
        ci_df = kmf.confidence_interval_survival_function_
        t_idx = s_df.index.to_numpy(dtype=float)

        sample_months = [0, 3, 6, 12, 18, 24, 36, 48, 60, 72]
        curve_points: List[Dict[str, float]] = []
        for m in sample_months:
            pos = max(0, min(len(t_idx) - 1, int(np.searchsorted(t_idx, m, side="right")) - 1))
            curve_points.append({
                "month": float(m),
                "survival_pct": round(float(s_df.iloc[pos, 0]) * 100.0, 1),
                "ci_low_pct": round(float(ci_df.iloc[pos, 0]) * 100.0, 1),
                "ci_high_pct": round(float(ci_df.iloc[pos, 1]) * 100.0, 1),
            })

        s_12m = _conditional_survival_with_ci(kmf, 0.0, 12.0)
        s_24m = _conditional_survival_with_ci(kmf, 0.0, 24.0)
        median_surv = float(kmf.median_survival_time_) if np.isfinite(kmf.median_survival_time_) else None

        segments_data[seg] = {
            "kmf": kmf,
            "count": int(len(sub)),
            "events": int(sub["event"].sum()),
            "survival_12m_pct": round(s_12m["point"] * 100.0, 1),
            "survival_12m_ci_low_pct": round(s_12m["low"] * 100.0, 1),
            "survival_12m_ci_high_pct": round(s_12m["high"] * 100.0, 1),
            "survival_24m_pct": round(s_24m["point"] * 100.0, 1),
            "median_survival_months": round(median_surv, 1) if median_surv is not None else None,
            "curve_points": curve_points,
        }
        summary_cards.append({
            "segment": seg,
            "count": int(len(sub)),
            "events": int(sub["event"].sum()),
            "survival_12m_pct": round(s_12m["point"] * 100.0, 1),
            "survival_12m_ci_low_pct": round(s_12m["low"] * 100.0, 1),
            "survival_12m_ci_high_pct": round(s_12m["high"] * 100.0, 1),
            "survival_24m_pct": round(s_24m["point"] * 100.0, 1),
            "median_survival_months": round(median_surv, 1) if median_surv is not None else None,
            "curve_points": curve_points,
        })

    bundle = {
        "reference_rows": int(len(train_df)),
        "segments": segments_data,
        "summary_cards": summary_cards,
    }
    if save:
        SURVIVAL_BUNDLE_PATH.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(bundle, SURVIVAL_BUNDLE_PATH)
    return bundle


def _get_survival_bundle() -> Dict[str, Any]:
    global _cached_survival
    if _cached_survival is not None:
        return _cached_survival
    if SURVIVAL_BUNDLE_PATH.exists():
        _cached_survival = joblib.load(SURVIVAL_BUNDLE_PATH)
        assert _cached_survival is not None
        return _cached_survival
    _cached_survival = build_survival_models(save=True)
    return _cached_survival


def get_survival_curves_report() -> Dict[str, Any]:
    bundle = _get_survival_bundle()
    return {
        "estimator": "Kaplan-Meier (lifelines Greenwood 95% CI)",
        "reference_rows": bundle["reference_rows"],
        "segments": bundle["summary_cards"],
    }


def compute_batch_survival_intervals(cleaned_df: pd.DataFrame) -> Dict[str, float]:
    """Computes portfolio 3M / 6M / 12M retained ARR confidence ranges using segment KM survival."""
    bundle = _get_survival_bundle()
    segs = bundle["segments"]

    r3_pt = r3_lo = r3_hi = 0.0
    r6_pt = r6_lo = r6_hi = 0.0
    r12_pt = r12_lo = r12_hi = 0.0

    for _, row in cleaned_df.iterrows():
        mrr = float(row.get("monthly_charges") or 0.0)
        tenure = float(row.get("tenure_months") or 1.0)
        contract = str(row.get("contract_type") or "Month-to-Month")
        seg_info = segs.get(contract) or segs["Month-to-Month"]
        kmf: KaplanMeierFitter = seg_info["kmf"]

        s3 = _conditional_survival_with_ci(kmf, tenure, 3.0)
        s6 = _conditional_survival_with_ci(kmf, tenure, 6.0)
        s12 = _conditional_survival_with_ci(kmf, tenure, 12.0)

        r3_pt += (mrr * 3.0) * s3["point"]
        r3_lo += (mrr * 3.0) * s3["low"]
        r3_hi += (mrr * 3.0) * s3["high"]

        r6_pt += (mrr * 6.0) * s6["point"]
        r6_lo += (mrr * 6.0) * s6["low"]
        r6_hi += (mrr * 6.0) * s6["high"]

        r12_pt += (mrr * 12.0) * s12["point"]
        r12_lo += (mrr * 12.0) * s12["low"]
        r12_hi += (mrr * 12.0) * s12["high"]

    return {
        "km_retained_arr_3m": round(r3_pt, 2),
        "retained_arr_3m_low": round(r3_lo, 2),
        "retained_arr_3m_high": round(r3_hi, 2),
        "km_retained_arr_6m": round(r6_pt, 2),
        "retained_arr_6m_low": round(r6_lo, 2),
        "retained_arr_6m_high": round(r6_hi, 2),
        "km_retained_arr_12m": round(r12_pt, 2),
        "retained_arr_12m_low": round(r12_lo, 2),
        "retained_arr_12m_high": round(r12_hi, 2),
    }
