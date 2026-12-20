import os
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
import shap

from app.ml_config import (
    RIGOROUS_CATEGORICAL_FEATURES,
    RIGOROUS_NUMERIC_FEATURES,
)
from app.model_trainer import MODELS_DIR
from app.schemas import CustomerProfile, FeatureImpact

SHAP_BACKGROUND_FILENAME = "shap_background.joblib"

_cached_explainer: Optional[Any] = None
_cached_pre: Optional[Any] = None
_cached_group_slices: Optional[List[Tuple[str, slice]]] = None
_cached_base_value_pct: Optional[float] = None


def reset_explainer_cache() -> None:
    """Clears cached TreeSHAP explainer when model artifacts are retrained."""
    global _cached_explainer, _cached_pre, _cached_group_slices, _cached_base_value_pct
    _cached_explainer = None
    _cached_pre = None
    _cached_group_slices = None
    _cached_base_value_pct = None


def unwrap_pipeline_components(model: Any) -> Optional[Tuple[Any, Any]]:
    """Extracts (ColumnTransformer, classifier) from a Pipeline or CalibratedClassifierCV."""
    if hasattr(model, "named_steps") and "pre" in model.named_steps and "clf" in model.named_steps:
        return model.named_steps["pre"], model.named_steps["clf"]
    if hasattr(model, "calibrated_classifiers_") and model.calibrated_classifiers_:
        est = getattr(model.calibrated_classifiers_[0], "estimator", None)
        if est is not None and hasattr(est, "named_steps") and "pre" in est.named_steps and "clf" in est.named_steps:
            return est.named_steps["pre"], est.named_steps["clf"]
    return None


def compute_feature_group_slices(preprocessor: Any) -> List[Tuple[str, slice]]:
    """Maps OneHotEncoded + numeric columns deterministically back to canonical raw feature slices."""
    slices: List[Tuple[str, slice]] = []
    idx = 0
    for feat in RIGOROUS_NUMERIC_FEATURES:
        slices.append((feat, slice(idx, idx + 1)))
        idx += 1

    cat_step = preprocessor.named_transformers_.get("cat")
    ohe = cat_step.named_steps.get("ohe") if hasattr(cat_step, "named_steps") else cat_step
    if ohe is not None and hasattr(ohe, "categories_"):
        for feat, cats in zip(RIGOROUS_CATEGORICAL_FEATURES, ohe.categories_, strict=False):
            width = len(cats)
            slices.append((feat, slice(idx, idx + width)))
            idx += width
    return slices


def aggregate_shap_by_canonical_feature(
    raw_shap_matrix: np.ndarray,
    group_slices: List[Tuple[str, slice]],
) -> Dict[str, np.ndarray]:
    """Sums additive Shapley values across one-hot columns for each canonical feature (in probability * 100 pts)."""
    arr = np.asarray(raw_shap_matrix, dtype=float)
    if arr.ndim == 3:
        # Handle binary tree outputs returning shape (n_samples, n_features, 2)
        arr = arr[:, :, 1]
    if arr.ndim == 1:
        arr = arr.reshape(1, -1)

    grouped: Dict[str, np.ndarray] = {}
    for feat, sl in group_slices:
        grouped[feat] = np.sum(arr[:, sl], axis=1) * 100.0
    return grouped


def _load_shap_bundle(model: Any) -> Optional[Tuple[Any, Any, List[Tuple[str, slice]], float]]:
    global _cached_explainer, _cached_pre, _cached_group_slices, _cached_base_value_pct
    if (
        _cached_explainer is not None
        and _cached_pre is not None
        and _cached_group_slices is not None
        and _cached_base_value_pct is not None
    ):
        return _cached_explainer, _cached_pre, _cached_group_slices, _cached_base_value_pct

    parts = unwrap_pipeline_components(model)
    if parts is None:
        return None
    pre, clf = parts

    bg_path = os.path.join(MODELS_DIR, SHAP_BACKGROUND_FILENAME)
    if os.path.exists(bg_path):
        bg_transformed = joblib.load(bg_path)
        explainer = shap.TreeExplainer(
            clf,
            data=bg_transformed,
            feature_perturbation="interventional",
            model_output="probability",
        )
    else:
        # Tree-path-dependent fallback in margin units is skipped if interventional background missing
        return None

    exp_val = getattr(explainer, "expected_value", 0.0)
    if isinstance(exp_val, (list, tuple, np.ndarray)):
        base_prob = float(np.asarray(exp_val).ravel()[-1])
    else:
        base_prob = float(exp_val)

    _cached_pre = pre
    _cached_explainer = explainer
    _cached_group_slices = compute_feature_group_slices(pre)
    _cached_base_value_pct = base_prob * 100.0
    return _cached_explainer, _cached_pre, _cached_group_slices, _cached_base_value_pct


def _format_canonical_impact(
    feature_name: str,
    shap_pts: float,
    row_values: Dict[str, Any],
    base_value_pct: float,
) -> FeatureImpact:
    is_risk_up = shap_pts >= 0.0
    impact_type = "risk_increasing" if is_risk_up else "risk_reducing"
    direction_word = "raises" if is_risk_up else "lowers"
    abs_pts = abs(shap_pts)

    if feature_name == "contract_type":
        val = str(row_values["contract_type"])
        display = f"Contract Term: {val}"
        curr = val
        bench = "Annual / Two-Year"
        desc = (
            f"SHAP attribution: {val} contract {direction_word} churn risk by "
            f"{abs_pts:.1f} pts vs {base_value_pct:.1f}% baseline."
        )
    elif feature_name == "tenure_months":
        val_m = int(row_values["tenure_months"])
        display = f"Contract Tenure ({val_m}m)"
        curr = f"{val_m} months"
        bench = "Median 29m"
        desc = (
            f"SHAP attribution: {val_m}-month tenure {direction_word} churn probability by "
            f"{abs_pts:.1f} pts relative to cohort baseline."
        )
    elif feature_name == "monthly_charges":
        mrr = float(row_values["monthly_charges"])
        display = f"Monthly Charges (${mrr:,.0f}/mo)"
        curr = f"${mrr:,.2f}/mo"
        bench = "Median $70.35"
        desc = (
            f"SHAP attribution: ${mrr:,.2f} MRR tier {direction_word} churn risk by "
            f"{abs_pts:.1f} pts via pricing sensitivity."
        )
    elif feature_name == "payment_method":
        pm = str(row_values["payment_method"])
        display = f"Payment: {pm}"
        curr = pm
        bench = "Auto-pay / Card"
        desc = (
            f"SHAP attribution: {pm} billing {direction_word} churn probability by "
            f"{abs_pts:.1f} pts relative to baseline."
        )
    elif feature_name == "has_tech_support":
        tech = bool(row_values["has_tech_support"])
        status = "Dedicated Tier" if tech else "Standard Support"
        display = "Tech Support: Active" if tech else "No Dedicated Tech Support"
        curr = status
        bench = "Dedicated Tier"
        desc = (
            f"SHAP attribution: {status} {direction_word} churn probability by "
            f"{abs_pts:.1f} pts vs portfolio baseline."
        )
    else:
        adopt = float(row_values["feature_adoption_rate"])
        display = f"Feature Adoption ({adopt:.0f}%)"
        curr = f"{adopt:.1f}%"
        bench = "Median 33.3%"
        desc = (
            f"SHAP attribution: {adopt:.1f}% service adoption {direction_word} churn risk by "
            f"{abs_pts:.1f} pts."
        )

    return FeatureImpact(
        feature_name=feature_name,
        display_name=display,
        impact_score=round(float(shap_pts), 2),
        impact_type=impact_type,
        current_value=curr,
        benchmark_value=bench,
        description=desc,
    )


def compute_single_shap_impacts(
    model: Any,
    profile: CustomerProfile,
    input_df: pd.DataFrame,
) -> Optional[Tuple[List[FeatureImpact], float]]:
    """Computes exact per-account local TreeSHAP FeatureImpacts in probability percentage points."""
    bundle = _load_shap_bundle(model)
    if bundle is None:
        return None
    explainer, pre, group_slices, base_value_pct = bundle

    cols = RIGOROUS_NUMERIC_FEATURES + RIGOROUS_CATEGORICAL_FEATURES
    X_trans = pre.transform(input_df[cols])
    raw_sv = explainer.shap_values(X_trans)
    grouped = aggregate_shap_by_canonical_feature(raw_sv, group_slices)

    row_vals = {
        "tenure_months": profile.tenure_months,
        "monthly_charges": profile.monthly_charges,
        "feature_adoption_rate": profile.feature_adoption_rate,
        "contract_type": profile.contract_type,
        "payment_method": profile.payment_method,
        "has_tech_support": profile.has_tech_support,
    }
    impacts = [
        _format_canonical_impact(feat, float(grouped[feat][0]), row_vals, base_value_pct)
        for feat in cols
    ]
    impacts.sort(key=lambda item: abs(item.impact_score), reverse=True)
    return impacts, round(base_value_pct, 2)


def compute_batch_shap_top_drivers(
    model: Any,
    cleaned_df: pd.DataFrame,
    top_k: int = 3,
) -> Optional[List[List[str]]]:
    """Computes vectorized TreeSHAP top-k feature driver summaries for an entire batch DataFrame."""
    bundle = _load_shap_bundle(model)
    if bundle is None:
        return None
    explainer, pre, group_slices, base_value_pct = bundle

    cols = RIGOROUS_NUMERIC_FEATURES + RIGOROUS_CATEGORICAL_FEATURES
    X_trans = pre.transform(cleaned_df[cols])
    raw_sv = explainer.shap_values(X_trans)
    grouped = aggregate_shap_by_canonical_feature(raw_sv, group_slices)

    n_rows = len(cleaned_df)
    top_drivers_per_row: List[List[str]] = []
    records = cleaned_df[cols].to_dict(orient="records")
    for idx in range(n_rows):
        row_dict = {str(k): v for k, v in records[idx].items()}
        impacts = [
            _format_canonical_impact(feat, float(grouped[feat][idx]), row_dict, base_value_pct)
            for feat in cols
        ]
        impacts.sort(key=lambda item: abs(item.impact_score), reverse=True)
        top_drivers_per_row.append([
            f"{imp.display_name} ({'+' if imp.impact_score >= 0 else '-'}{abs(imp.impact_score):.1f} pts)"
            for imp in impacts[:top_k]
        ])
    return top_drivers_per_row
