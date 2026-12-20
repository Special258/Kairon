"""Phase 4 — Global & Local TreeSHAP Explainability Artifact & Figure Generator."""

import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple, cast

import joblib
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import shap
from sklearn.model_selection import train_test_split

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.explainability import (
    SHAP_BACKGROUND_FILENAME,
    aggregate_shap_by_canonical_feature,
    compute_feature_group_slices,
    unwrap_pipeline_components,
)
from app.ml_config import RIGOROUS_CATEGORICAL_FEATURES, RIGOROUS_NUMERIC_FEATURES

PROCESSED_PATH = ROOT_DIR / "ml" / "data" / "processed" / "ibm_telco_mapped.csv"
MODELS_DIR = BACKEND_DIR / "models"
FIGURES_DIR = ROOT_DIR / "docs" / "figures"

PINE = "#0d3b2e"
AMETHYST = "#7c3aed"
CRIMSON = "#be123c"
SLATE = "#64748b"

CANONICAL_DISPLAY_NAMES = {
    "tenure_months": "Contract Tenure (Months)",
    "monthly_charges": "Monthly Charges (MRR)",
    "feature_adoption_rate": "Service / Feature Adoption Rate",
    "contract_type": "Contract Term",
    "payment_method": "Payment Method",
    "has_tech_support": "Dedicated Tech Support",
}


def generate_shap_artifacts(save_plots: bool = True) -> Dict[str, Any]:
    df = pd.read_csv(PROCESSED_PATH)
    feature_cols = RIGOROUS_NUMERIC_FEATURES + RIGOROUS_CATEGORICAL_FEATURES
    X = df[feature_cols].copy()
    y = df["churn"].to_numpy(dtype=int)

    # Exact same stratified 80/20 split as train_rigorous.py
    X_train, X_test, y_train, y_test = cast(
        Tuple[pd.DataFrame, pd.DataFrame, np.ndarray, np.ndarray],
        train_test_split(X, y, test_size=0.20, stratify=y, random_state=42),
    )

    model = joblib.load(MODELS_DIR / "best_model.joblib")
    with open(MODELS_DIR / "metadata.json", "r", encoding="utf-8") as fh:
        metadata: Dict[str, Any] = json.load(fh)

    parts = unwrap_pipeline_components(model)
    if parts is None:
        raise RuntimeError("Loaded model is not a Pipeline / CalibratedClassifierCV with pre+clf.")
    pre, clf = parts

    # Stratified 100-row training background sample for fast exact interventional TreeSHAP
    X_bg_df, _, _, _ = cast(
        Tuple[pd.DataFrame, pd.DataFrame, np.ndarray, np.ndarray],
        train_test_split(X_train, y_train, train_size=100, stratify=y_train, random_state=42),
    )
    X_bg_trans = pre.transform(X_bg_df[feature_cols])
    joblib.dump(X_bg_trans, MODELS_DIR / SHAP_BACKGROUND_FILENAME)

    explainer = shap.TreeExplainer(
        clf,
        data=X_bg_trans,
        feature_perturbation="interventional",
        model_output="probability",
    )
    base_val = getattr(explainer, "expected_value", 0.0)
    if isinstance(base_val, (list, tuple, np.ndarray)):
        base_prob = float(np.asarray(base_val).ravel()[-1])
    else:
        base_prob = float(base_val)
    base_value_pct = round(base_prob * 100.0, 2)

    X_test_trans = pre.transform(X_test[feature_cols])
    raw_sv_test = np.asarray(explainer.shap_values(X_test_trans), dtype=float)
    if raw_sv_test.ndim == 3:
        raw_sv_test = raw_sv_test[:, :, 1]

    group_slices = compute_feature_group_slices(pre)
    grouped_test = aggregate_shap_by_canonical_feature(raw_sv_test, group_slices)

    # Verify Shapley additivity mathematically on held-out test set
    test_probs_pct = np.asarray(model.predict_proba(X_test[feature_cols]), dtype=float)[:, 1] * 100.0
    recon_probs_pct = base_prob * 100.0 + sum(grouped_test[c] for c in feature_cols)
    max_additivity_error_pts = float(np.max(np.abs(recon_probs_pct - test_probs_pct)))

    mean_abs = {c: float(np.mean(np.abs(grouped_test[c]))) for c in feature_cols}
    total_abs = sum(mean_abs.values()) or 1.0
    global_shap: List[Dict[str, Any]] = []
    for c in feature_cols:
        global_shap.append({
            "feature": c,
            "display_name": CANONICAL_DISPLAY_NAMES.get(c, c),
            "mean_abs_shap_pts": round(mean_abs[c], 3),
            "importance_pct": round((mean_abs[c] / total_abs) * 100.0, 2),
        })
    global_shap.sort(key=lambda item: float(item["mean_abs_shap_pts"]), reverse=True)

    saved_plots: List[str] = []
    if save_plots:
        os.makedirs(FIGURES_DIR, exist_ok=True)
        # 1. Global SHAP vs Permutation Importance Comparison Bar Chart
        perm_map = {item["feature"]: float(item["importance_pct"]) for item in metadata.get("feature_importances", [])}
        labels = [item["display_name"] for item in global_shap][::-1]
        shap_vals = [float(item["importance_pct"]) for item in global_shap][::-1]
        perm_vals = [perm_map.get(item["feature"], 0.0) for item in global_shap][::-1]

        y_pos = np.arange(len(labels))
        fig, ax = plt.subplots(figsize=(9.2, 5.2))
        ax.barh(y_pos + 0.18, shap_vals, height=0.35, color=PINE, label="Global Mean |TreeSHAP| (% Share)")
        ax.barh(y_pos - 0.18, perm_vals, height=0.35, color=AMETHYST, label="Permutation Importance ROC-AUC (% Share)")
        ax.set_yticks(y_pos)
        ax.set_yticklabels(labels)
        ax.set_xlabel("Normalized Importance Share (%)")
        ax.set_title("Global Explainability: TreeSHAP vs Permutation Importance (Held-Out Test)", fontweight="bold")
        ax.legend(loc="lower right")
        plt.tight_layout()
        p_bar = FIGURES_DIR / "phase4_shap_global_bar.png"
        fig.savefig(p_bar, dpi=160)
        plt.close(fig)
        saved_plots.append(os.path.relpath(p_bar, ROOT_DIR).replace("\\", "/"))

        # 2. Global Beeswarm Plot across One-Hot / Numeric Feature Matrix
        pretty_trans_names = [
            name.replace("num__", "").replace("cat__", "").replace("_", " ").title()
            for name in pre.get_feature_names_out()
        ]
        explanation_matrix = shap.Explanation(
            values=raw_sv_test * 100.0,
            base_values=np.full(len(X_test_trans), base_value_pct),
            data=X_test_trans,
            feature_names=pretty_trans_names,
        )
        plt.figure(figsize=(9.2, 5.6))
        shap.plots.beeswarm(explanation_matrix, max_display=12, show=False)
        plt.title("TreeSHAP Summary Beeswarm (Probability Impact in Percentage Points)", fontweight="bold")
        plt.xlabel("SHAP Value (Impact on Churn Probability, pts)")
        plt.tight_layout()
        p_bee = FIGURES_DIR / "phase4_shap_beeswarm.png"
        plt.savefig(p_bee, dpi=160)
        plt.close()
        saved_plots.append(os.path.relpath(p_bee, ROOT_DIR).replace("\\", "/"))

        # 3 & 4. Canonical Waterfall Plots (1 High-Risk Churner, 1 Retained Low-Risk Account)
        high_idx = int(np.argmax(test_probs_pct))
        low_idx = int(np.argmin(test_probs_pct))
        for tag, idx, title_prefix in [
            ("high_risk", high_idx, "High-Risk Account Explanation"),
            ("retained", low_idx, "Retained Low-Risk Account Explanation"),
        ]:
            canon_vals = [float(grouped_test[c][idx]) for c in feature_cols]
            canon_names = [f"{CANONICAL_DISPLAY_NAMES[c]} = {X_test.iloc[idx][c]}" for c in feature_cols]
            order = np.argsort(np.abs(canon_vals))
            sorted_vals = [canon_vals[i] for i in order]
            sorted_names = [canon_names[i] for i in order]
            colors = [CRIMSON if v >= 0 else PINE for v in sorted_vals]

            fig, ax = plt.subplots(figsize=(8.8, 4.8))
            ax.barh(np.arange(len(sorted_vals)), sorted_vals, color=colors)
            ax.axvline(0.0, color=SLATE, linewidth=1.2, linestyle="--")
            ax.set_yticks(np.arange(len(sorted_vals)))
            ax.set_yticklabels(sorted_names)
            for yi, val in enumerate(sorted_vals):
                offset = 0.6 if val >= 0 else -0.6
                ha = "left" if val >= 0 else "right"
                ax.text(val + offset, yi, f"{val:+.1f} pts", va="center", ha=ha, fontsize=9)
            ax.set_xlabel("SHAP Contribution vs Baseline (Percentage Points)")
            ax.set_title(
                f"{title_prefix} (Baseline {base_value_pct:.1f}% -> Predicted {test_probs_pct[idx]:.1f}%)",
                fontweight="bold",
            )
            plt.xlim(min(min(sorted_vals) - 9, -20), max(max(sorted_vals) + 9, 20))
            plt.tight_layout()
            p_wf = FIGURES_DIR / f"phase4_shap_waterfall_{tag}.png"
            fig.savefig(p_wf, dpi=160)
            plt.close(fig)
            saved_plots.append(os.path.relpath(p_wf, ROOT_DIR).replace("\\", "/"))

    metadata["global_shap_importances"] = global_shap
    metadata["shap_base_value_pct"] = base_value_pct
    existing_figs = list(metadata.get("generated_figures") or [])
    for p in saved_plots:
        if p not in existing_figs:
            existing_figs.append(p)
    metadata["generated_figures"] = existing_figs

    with open(MODELS_DIR / "metadata.json", "w", encoding="utf-8") as fh:
        json.dump(metadata, fh, indent=2)

    return {
        "shap_base_value_pct": base_value_pct,
        "max_additivity_error_pts": round(max_additivity_error_pts, 6),
        "global_shap_importances": global_shap,
        "saved_plots": saved_plots,
    }


if __name__ == "__main__":
    summary = generate_shap_artifacts(save_plots=True)
    print(json.dumps(summary, indent=2))
