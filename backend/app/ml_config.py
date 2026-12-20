"""Backend ML configuration: business cost matrix, threshold optimization, and canonical model columns."""

from typing import Dict, Tuple

import numpy as np

# Business Cost Matrix (USD per account per annual cycle)
# False Negative: missed churner loses ~12-month margin / retention opportunity
# False Positive: unnecessary retention incentive discount / CSM touchpoint
COST_MATRIX_USD: Dict[str, float] = {
    "false_negative_cost_usd": 1200.0,
    "false_positive_cost_usd": 150.0,
}

# Real observable canonical features present cleanly in both IBM Telco & uploaded business CSVs
RIGOROUS_NUMERIC_FEATURES = [
    "tenure_months",
    "monthly_charges",
    "feature_adoption_rate",
]

RIGOROUS_CATEGORICAL_FEATURES = [
    "contract_type",
    "payment_method",
    "has_tech_support",
]

DEFAULT_DECISION_THRESHOLD = 0.25


def compute_business_cost(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    threshold: float,
    fn_cost: float = COST_MATRIX_USD["false_negative_cost_usd"],
    fp_cost: float = COST_MATRIX_USD["false_positive_cost_usd"],
) -> Tuple[float, int, int]:
    """Computes total and expected cost per 100 accounts at a given probability threshold."""
    y_pred = (y_prob >= threshold).astype(int)
    fn = int(np.sum((y_true == 1) & (y_pred == 0)))
    fp = int(np.sum((y_true == 0) & (y_pred == 1)))
    total_cost = (fn * fn_cost) + (fp * fp_cost)
    return float(total_cost), fn, fp


def optimize_threshold_by_cost(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    fn_cost: float = COST_MATRIX_USD["false_negative_cost_usd"],
    fp_cost: float = COST_MATRIX_USD["false_positive_cost_usd"],
) -> Dict[str, float]:
    """Finds the threshold in [0.05, 0.90] minimizing expected business cost on OOF predictions."""
    best_thresh = DEFAULT_DECISION_THRESHOLD
    best_cost = float("inf")
    best_fn = 0
    best_fp = 0

    for thresh in np.linspace(0.05, 0.90, 86):
        cost, fn, fp = compute_business_cost(y_true, y_prob, float(thresh), fn_cost, fp_cost)
        if cost < best_cost:
            best_cost = cost
            best_thresh = float(round(float(thresh), 3))
            best_fn = fn
            best_fp = fp

    default_cost, _, _ = compute_business_cost(y_true, y_prob, 0.50, fn_cost, fp_cost)
    savings_vs_05 = max(0.0, default_cost - best_cost)

    return {
        "optimal_threshold": best_thresh,
        "min_total_cost_usd": round(best_cost, 2),
        "cost_per_account_usd": round(best_cost / max(1, len(y_true)), 2),
        "cost_at_050_usd": round(default_cost, 2),
        "expected_savings_vs_050_usd": round(savings_vs_05, 2),
        "oof_false_negatives": float(best_fn),
        "oof_false_positives": float(best_fp),
    }
