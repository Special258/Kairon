"""Isolation Forest Early-Warning Anomaly Detector for Account Usage & Friction Spikes."""

from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

from app.database import get_all_accounts
from app.model_trainer import MODELS_DIR

ANOMALY_MODEL_PATH = Path(MODELS_DIR) / "isolation_forest_anomaly.joblib"
_cached_anomaly_bundle: Optional[Dict[str, Any]] = None

ANOMALY_FEATURES = ["tenure_months", "monthly_charges", "feature_adoption_rate"]


def reset_anomaly_cache() -> None:
    global _cached_anomaly_bundle
    _cached_anomaly_bundle = None


def build_isolation_forest_model(save: bool = True) -> Dict[str, Any]:
    """Fits StandardScaler + IsolationForest strictly on X_train continuous features."""
    root_dir = Path(__file__).resolve().parents[2]
    processed_path = root_dir / "ml" / "data" / "processed" / "ibm_telco_mapped.csv"
    df = pd.read_csv(processed_path)
    y = df["churn"].to_numpy(dtype=int)
    train_df, _, _, _ = train_test_split(df, y, test_size=0.20, stratify=y, random_state=42)

    X_train = train_df[ANOMALY_FEATURES].apply(pd.to_numeric, errors="coerce").fillna(0.0).to_numpy(dtype=float)
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X_train)

    iso = IsolationForest(
        n_estimators=150,
        contamination=0.05,
        random_state=42,
        n_jobs=1,
    )
    iso.fit(X_scaled)
    train_scores = iso.decision_function(X_scaled)

    bundle = {
        "scaler": scaler,
        "iso": iso,
        "features": ANOMALY_FEATURES,
        "score_p05": float(np.quantile(train_scores, 0.05)),
        "score_p50": float(np.quantile(train_scores, 0.50)),
    }
    if save:
        ANOMALY_MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(bundle, ANOMALY_MODEL_PATH)
    return bundle


def _get_anomaly_bundle() -> Dict[str, Any]:
    global _cached_anomaly_bundle
    if _cached_anomaly_bundle is not None:
        return _cached_anomaly_bundle
    if ANOMALY_MODEL_PATH.exists():
        _cached_anomaly_bundle = joblib.load(ANOMALY_MODEL_PATH)
        assert _cached_anomaly_bundle is not None
        return _cached_anomaly_bundle
    _cached_anomaly_bundle = build_isolation_forest_model(save=True)
    return _cached_anomaly_bundle


def score_batch_early_warnings(cleaned_df: pd.DataFrame) -> List[Dict[str, Any]]:
    """Combines IsolationForest structural outlier score with behavioral telemetry signals."""
    bundle = _get_anomaly_bundle()
    scaler: StandardScaler = bundle["scaler"]
    iso: IsolationForest = bundle["iso"]

    X_mat = cleaned_df[ANOMALY_FEATURES].apply(pd.to_numeric, errors="coerce").fillna(0.0).to_numpy(dtype=float)
    X_scaled = scaler.transform(X_mat)
    raw_preds = iso.predict(X_scaled)  # -1 = outlier, 1 = normal
    decision_vals = iso.decision_function(X_scaled)

    out: List[Dict[str, Any]] = []
    for idx, row in cleaned_df.iterrows():
        i = int(idx) if isinstance(idx, (int, np.integer)) else len(out)
        usage_trend = float(row.get("usage_trend_pct") or 0.0)
        tickets = int(row.get("support_tickets_90d") or 0)
        late_pay = int(row.get("late_payments_count") or 0)
        adopt = float(row.get("feature_adoption_rate") or 0.0)

        is_iso_outlier = int(raw_preds[i]) == -1
        # Behavioral anomaly guardrails for silent churn leading indicators
        reasons: List[str] = []
        if usage_trend <= -20.0:
            reasons.append(f"Usage contraction ({usage_trend:.0f}%)")
        if tickets >= 4:
            reasons.append(f"Support spike ({tickets} tickets / 90d)")
        if late_pay >= 2:
            reasons.append(f"{late_pay} late invoices")
        if is_iso_outlier:
            reasons.append("Multivariate IsolationForest outlier")
        if adopt < 20.0 and float(row.get("monthly_charges") or 0.0) >= 85.0:
            reasons.append("High spend / very low adoption (<20%)")

        # Normalize decision value into 0..100 anomaly severity score
        dec = float(decision_vals[i])
        base_sev = max(0.0, min(100.0, (0.20 - dec) / 0.35 * 100.0))
        behavioral_boost = 18.0 * len([r for r in reasons if "IsolationForest" not in r])
        severity = round(min(99.0, max(base_sev, behavioral_boost)), 1)

        early_warning = bool(is_iso_outlier or len(reasons) >= 1 and severity >= 36.0)
        out.append({
            "early_warning": early_warning,
            "anomaly_score": severity,
            "early_warning_reason": "; ".join(reasons) if reasons else "Within normal operating telemetry envelope",
        })
    return out


def get_portfolio_anomalies(owner_email: Optional[str] = None) -> Dict[str, Any]:
    """Evaluates Isolation Forest & usage-drop early warnings across the signed-in user's portfolio."""
    accounts = get_all_accounts(owner_email=owner_email)
    if not accounts:
        return {
            "total_accounts": 0,
            "early_warning_count": 0,
            "flagged_accounts": [],
        }

    rows: List[Dict[str, Any]] = []
    for acc in accounts:
        prof = acc.get("profile") or {}
        rows.append({
            "customer_id": acc.get("customer_id", ""),
            "company_name": acc.get("company_name", ""),
            "churn_probability": float(acc.get("churn_probability") or 0.0),
            "revenue_at_risk": float(acc.get("revenue_at_risk") or 0.0),
            "tenure_months": float(prof.get("tenure_months") if prof.get("tenure_months") is not None else 12.0),
            "monthly_charges": float(acc.get("monthly_charges") or prof.get("monthly_charges") or 50.0),
            "feature_adoption_rate": float(
                prof.get("feature_adoption_rate") if prof.get("feature_adoption_rate") is not None else 45.0
            ),
            "usage_trend_pct": float(prof.get("usage_trend_pct") if prof.get("usage_trend_pct") is not None else 0.0),
            "support_tickets_90d": int(prof.get("support_tickets_90d") or 0),
            "late_payments_count": int(prof.get("late_payments_count") or 0),
        })

    df = pd.DataFrame(rows)
    scored = score_batch_early_warnings(df)
    flagged: List[Dict[str, Any]] = []
    for row, anom in zip(rows, scored, strict=False):
        if anom["early_warning"]:
            flagged.append({
                "customer_id": row["customer_id"],
                "company_name": row["company_name"],
                "churn_probability": row["churn_probability"],
                "revenue_at_risk": row["revenue_at_risk"],
                "anomaly_score": anom["anomaly_score"],
                "early_warning_reason": anom["early_warning_reason"],
            })

    flagged.sort(key=lambda x: (float(x["anomaly_score"]), float(x["revenue_at_risk"])), reverse=True)
    return {
        "total_accounts": len(accounts),
        "early_warning_count": len(flagged),
        "flagged_accounts": flagged,
    }
