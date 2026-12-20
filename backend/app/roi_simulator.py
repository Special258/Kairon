"""Cost-based Threshold & ROI Simulator built strictly on held-out empirical predictions."""

from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import precision_score, recall_score
from sklearn.model_selection import train_test_split

from app.ml_config import (
    RIGOROUS_CATEGORICAL_FEATURES,
    RIGOROUS_NUMERIC_FEATURES,
    compute_business_cost,
)
from app.model_trainer import MODELS_DIR

EVAL_CACHE_PATH = Path(MODELS_DIR) / "test_eval_cache.npz"
_cached_eval_arrays: Optional[Tuple[np.ndarray, np.ndarray]] = None


def reset_eval_cache() -> None:
    """Clears cached held-out evaluation probabilities after model retraining."""
    global _cached_eval_arrays
    _cached_eval_arrays = None


def _load_or_build_eval_cache() -> Tuple[np.ndarray, np.ndarray]:
    global _cached_eval_arrays
    if _cached_eval_arrays is not None:
        return _cached_eval_arrays

    if EVAL_CACHE_PATH.exists():
        data = np.load(EVAL_CACHE_PATH)
        y_true = np.asarray(data["y_true"], dtype=int)
        y_prob = np.asarray(data["y_prob"], dtype=float)
        _cached_eval_arrays = (y_true, y_prob)
        return _cached_eval_arrays

    root_dir = Path(__file__).resolve().parents[2]
    processed_path = root_dir / "ml" / "data" / "processed" / "ibm_telco_mapped.csv"
    if not processed_path.exists():
        raise FileNotFoundError("Real processed Telco dataset missing; cannot run empirical ROI curve.")

    df = pd.read_csv(processed_path)
    feature_cols = RIGOROUS_NUMERIC_FEATURES + RIGOROUS_CATEGORICAL_FEATURES
    X = df[feature_cols].copy()
    y = df["churn"].to_numpy(dtype=int)
    _, X_test, _, y_test = train_test_split(X, y, test_size=0.20, stratify=y, random_state=42)

    model = joblib.load(Path(MODELS_DIR) / "best_model.joblib")
    y_prob = np.asarray(model.predict_proba(X_test), dtype=float)[:, 1]
    y_true = np.asarray(y_test, dtype=int)

    np.savez_compressed(EVAL_CACHE_PATH, y_true=y_true, y_prob=y_prob)
    _cached_eval_arrays = (y_true, y_prob)
    return _cached_eval_arrays


def simulate_threshold_roi(
    customer_value_usd: float,
    retention_offer_cost_usd: float,
) -> Dict[str, Any]:
    """Sweeps thresholds 0.05..0.90 over real held-out test probabilities to compute cost & ROI."""
    y_true, y_prob = _load_or_build_eval_cache()
    n_accounts = int(len(y_true))

    thresholds = [round(float(t), 2) for t in np.linspace(0.05, 0.90, 18)]
    # Ensure exact 0.50 naive baseline and fine grid search for optimal threshold
    fine_grid = [round(float(t), 2) for t in np.linspace(0.05, 0.90, 86)]

    best_thresh = 0.50
    best_cost = float("inf")
    best_fn = 0
    best_fp = 0
    best_tp = 0

    for t in fine_grid:
        cost, fn, fp = compute_business_cost(y_true, y_prob, t, customer_value_usd, retention_offer_cost_usd)
        if cost < best_cost:
            best_cost = cost
            best_thresh = t
            best_fn = fn
            best_fp = fp
            y_pred = (y_prob >= t).astype(int)
            best_tp = int(np.sum((y_true == 1) & (y_pred == 1)))

    naive_cost, _, _ = compute_business_cost(y_true, y_prob, 0.50, customer_value_usd, retention_offer_cost_usd)
    expected_savings = max(0.0, naive_cost - best_cost)
    savings_pct = round((expected_savings / max(1.0, naive_cost)) * 100.0, 1)

    y_pred_opt = (y_prob >= best_thresh).astype(int)
    recall_opt = round(float(recall_score(y_true, y_pred_opt, zero_division=0)), 4)  # type: ignore[arg-type]
    precision_opt = round(float(precision_score(y_true, y_pred_opt, zero_division=0)), 4)  # type: ignore[arg-type]

    # Build clean chart curve including 0.05..0.90 (0.05 steps) + exact best_thresh + 0.50
    plot_thresholds = sorted(set(thresholds + [best_thresh, 0.50]))
    curve: List[Dict[str, Any]] = []
    for t in plot_thresholds:
        cost, fn, fp = compute_business_cost(y_true, y_prob, t, customer_value_usd, retention_offer_cost_usd)
        y_pred = (y_prob >= t).astype(int)
        tp = int(np.sum((y_true == 1) & (y_pred == 1)))
        rec = round(float(recall_score(y_true, y_pred, zero_division=0)), 4)  # type: ignore[arg-type]
        prec = round(float(precision_score(y_true, y_pred, zero_division=0)), 4)  # type: ignore[arg-type]
        curve.append({
            "threshold": t,
            "total_cost_usd": round(cost, 2),
            "cost_per_account_usd": round(cost / max(1, n_accounts), 2),
            "expected_savings_vs_050_usd": round(naive_cost - cost, 2),
            "recall": rec,
            "precision": prec,
            "false_negatives": fn,
            "false_positives": fp,
            "true_positives": tp,
        })

    bayes_cutoff = round(
        retention_offer_cost_usd / max(1e-6, customer_value_usd + retention_offer_cost_usd),
        3,
    )

    return {
        "customer_value_usd": round(float(customer_value_usd), 2),
        "retention_offer_cost_usd": round(float(retention_offer_cost_usd), 2),
        "bayes_theoretical_threshold": bayes_cutoff,
        "optimal_threshold": best_thresh,
        "min_total_cost_usd": round(best_cost, 2),
        "cost_per_account_usd": round(best_cost / max(1, n_accounts), 2),
        "naive_050_cost_usd": round(naive_cost, 2),
        "expected_savings_vs_050_usd": round(expected_savings, 2),
        "savings_pct_vs_050": savings_pct,
        "recall_at_optimal": recall_opt,
        "precision_at_optimal": precision_opt,
        "true_positives_at_optimal": best_tp,
        "false_positives_at_optimal": best_fp,
        "false_negatives_at_optimal": best_fn,
        "evaluated_sample_count": n_accounts,
        "cost_curve": curve,
    }
