"""Phase 3: Rigorous, leak-safe modeling pipeline on real IBM Telco Customer Churn.

Implements:
- Locked 80/20 stratified split (test set touched ONCE at the end)
- Leak-safe sklearn Pipeline with ColumnTransformer fitted inside Stratified 5-fold CV
- Baselines: DummyClassifier, LogisticRegression
- Candidates: RandomForest, GradientBoosting, XGBoost (RandomizedSearchCV on X_train)
- Imbalance comparison inside CV: Baseline vs class_weight/scale_pos_weight vs SMOTE (ImbPipeline)
- Probability calibration (CalibratedClassifierCV sigmoid vs isotonic inside X_train CV)
- Business cost-matrix threshold selection strictly on OOF X_train predictions
- Bootstrap 95% confidence intervals on held-out test set (ROC-AUC, PR-AUC, F1, Brier)
"""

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
import seaborn as sns
from imblearn.over_sampling import SMOTE
from imblearn.pipeline import Pipeline as ImbPipeline
from sklearn.base import clone
from sklearn.calibration import CalibratedClassifierCV, calibration_curve
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import (
    RandomizedSearchCV,
    StratifiedKFold,
    cross_val_predict,
    cross_val_score,
    train_test_split,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from xgboost import XGBClassifier

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ml_config import (  # pyright: ignore[reportMissingImports]  # noqa: E402
    COST_MATRIX_USD,
    RIGOROUS_CATEGORICAL_FEATURES,
    RIGOROUS_NUMERIC_FEATURES,
    compute_business_cost,
    optimize_threshold_by_cost,
)

PROCESSED_PATH = ROOT_DIR / "ml" / "data" / "processed" / "ibm_telco_mapped.csv"
MODELS_DIR = BACKEND_DIR / "models"
FIGURES_DIR = ROOT_DIR / "docs" / "figures"

FEATURE_DISPLAY_NAMES: Dict[str, str] = {
    "tenure_months": "Contract Tenure (Months)",
    "monthly_charges": "Monthly Charges (MRR)",
    "feature_adoption_rate": "Service / Feature Adoption Rate",
    "contract_type": "Contract Term",
    "payment_method": "Payment Method",
    "has_tech_support": "Dedicated Tech Support",
}

sns.set_theme(style="whitegrid", context="notebook")
PINE = "#164e3f"
AMETHYST = "#9333ea"
CRIMSON = "#9f1239"


def _build_preprocessor() -> ColumnTransformer:
    num_pipe = Pipeline(
        [
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )
    cat_pipe = Pipeline(
        [
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("ohe", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
        ]
    )
    return ColumnTransformer(
        transformers=[
            ("num", num_pipe, RIGOROUS_NUMERIC_FEATURES),
            ("cat", cat_pipe, RIGOROUS_CATEGORICAL_FEATURES),
        ]
    )


def _bootstrap_ci(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    threshold: float,
    n_boot: int = 1000,
    seed: int = 42,
) -> Dict[str, Dict[str, float]]:
    """Computes stratified bootstrap 95% confidence intervals on held-out test predictions."""
    rng = np.random.default_rng(seed)
    pos_idx = np.where(y_true == 1)[0]
    neg_idx = np.where(y_true == 0)[0]

    aucs: List[float] = []
    praucs: List[float] = []
    f1s: List[float] = []
    briers: List[float] = []

    for _ in range(n_boot):
        boot_pos = rng.choice(pos_idx, size=len(pos_idx), replace=True)
        boot_neg = rng.choice(neg_idx, size=len(neg_idx), replace=True)
        idx = np.concatenate([boot_pos, boot_neg])
        yt = y_true[idx]
        yp = y_prob[idx]
        ypred = (yp >= threshold).astype(int)

        aucs.append(float(roc_auc_score(yt, yp)))
        praucs.append(float(average_precision_score(yt, yp)))
        f1s.append(float(f1_score(yt, ypred, zero_division=cast(Any, 0))))
        briers.append(float(brier_score_loss(yt, yp)))

    def summarize(vals: List[float]) -> Dict[str, float]:
        arr = np.array(vals, dtype=float)
        return {
            "mean": round(float(np.mean(arr)), 4),
            "ci_low": round(float(np.percentile(arr, 2.5)), 4),
            "ci_high": round(float(np.percentile(arr, 97.5)), 4),
        }

    return {
        "roc_auc": summarize(aucs),
        "pr_auc": summarize(praucs),
        "f1_score": summarize(f1s),
        "brier_score": summarize(briers),
    }


def _evaluate_imbalance_strategies(
    X_train: pd.DataFrame,
    y_train: np.ndarray,
    cv: StratifiedKFold,
) -> List[Dict[str, Any]]:
    """Honest CV comparison of Unweighted vs class_weight vs SMOTE (inside ImbPipeline only)."""
    neg_count = int(np.sum(y_train == 0))
    pos_count = max(1, int(np.sum(y_train == 1)))
    pos_weight = round(neg_count / pos_count, 3)

    configs: List[Tuple[str, Any]] = [
        (
            "LogisticRegression (Default)",
            Pipeline([("pre", _build_preprocessor()), ("clf", LogisticRegression(max_iter=1000, random_state=42))]),
        ),
        (
            "LogisticRegression (class_weight='balanced')",
            Pipeline([("pre", _build_preprocessor()), ("clf", LogisticRegression(max_iter=1000, class_weight="balanced", random_state=42))]),
        ),
        (
            "LogisticRegression (SMOTE inside CV)",
            ImbPipeline([("pre", _build_preprocessor()), ("smote", SMOTE(random_state=42)), ("clf", LogisticRegression(max_iter=1000, random_state=42))]),
        ),
        (
            "XGBoost (Default scale_pos_weight=1)",
            Pipeline([("pre", _build_preprocessor()), ("clf", XGBClassifier(n_estimators=160, max_depth=3, learning_rate=0.05, subsample=0.85, colsample_bytree=0.85, eval_metric="logloss", random_state=42))]),
        ),
        (
            f"XGBoost (scale_pos_weight={pos_weight})",
            Pipeline([("pre", _build_preprocessor()), ("clf", XGBClassifier(n_estimators=160, max_depth=3, learning_rate=0.05, subsample=0.85, colsample_bytree=0.85, scale_pos_weight=pos_weight, eval_metric="logloss", random_state=42))]),
        ),
        (
            "XGBoost (SMOTE inside CV)",
            ImbPipeline([("pre", _build_preprocessor()), ("smote", SMOTE(random_state=42)), ("clf", XGBClassifier(n_estimators=160, max_depth=3, learning_rate=0.05, subsample=0.85, colsample_bytree=0.85, eval_metric="logloss", random_state=42))]),
        ),
    ]

    results: List[Dict[str, Any]] = []
    for label, pipe in configs:
        oof_probs = np.asarray(cross_val_predict(pipe, X_train, y_train, cv=cv, method="predict_proba"), dtype=float)[:, 1]
        oof_preds = (oof_probs >= 0.50).astype(int)
        results.append({
            "strategy": label,
            "cv_roc_auc": round(float(roc_auc_score(y_train, oof_probs)), 4),
            "cv_pr_auc": round(float(average_precision_score(y_train, oof_probs)), 4),
            "cv_recall_at_050": round(float(recall_score(y_train, oof_preds, zero_division=cast(Any, 0))), 4),
            "cv_precision_at_050": round(float(precision_score(y_train, oof_preds, zero_division=cast(Any, 0))), 4),
            "cv_f1_at_050": round(float(f1_score(y_train, oof_preds, zero_division=cast(Any, 0))), 4),
            "cv_brier_score": round(float(brier_score_loss(y_train, oof_probs)), 4),
        })
    return results


def _save_phase3_plots(
    y_test: np.ndarray,
    uncal_probs: np.ndarray,
    sig_probs: np.ndarray,
    iso_probs: np.ndarray,
    chosen_probs: np.ndarray,
    chosen_cal_method: str,
    chosen_threshold: float,
) -> List[str]:
    os.makedirs(FIGURES_DIR, exist_ok=True)
    saved: List[str] = []

    # 1. Calibration Reliability Curve (compare Uncalibrated vs Platt Sigmoid vs Isotonic)
    fig, ax = plt.subplots(figsize=(7.0, 5.5))
    prob_true_raw, prob_pred_raw = calibration_curve(y_test, uncal_probs, n_bins=10, strategy="quantile")
    prob_true_sig, prob_pred_sig = calibration_curve(y_test, sig_probs, n_bins=10, strategy="quantile")
    prob_true_iso, prob_pred_iso = calibration_curve(y_test, iso_probs, n_bins=10, strategy="quantile")
    ax.plot([0, 1], [0, 1], linestyle="--", color="#64748b", label="Perfectly calibrated")
    ax.plot(
        prob_pred_raw, prob_true_raw, marker="o",
        linewidth=2.4 if chosen_cal_method == "uncalibrated" else 1.5,
        color=PINE,
        label=f"Native Logloss (Brier={brier_score_loss(y_test, uncal_probs):.4f})",
    )
    ax.plot(
        prob_pred_sig, prob_true_sig, marker="s",
        linewidth=2.4 if chosen_cal_method == "sigmoid" else 1.5,
        color=AMETHYST,
        label=f"Sigmoid / Platt (Brier={brier_score_loss(y_test, sig_probs):.4f})",
    )
    ax.plot(
        prob_pred_iso, prob_true_iso, marker="^",
        linewidth=2.4 if chosen_cal_method == "isotonic" else 1.5,
        color=CRIMSON,
        label=f"Isotonic (Brier={brier_score_loss(y_test, iso_probs):.4f})",
    )
    ax.set_title(f"Probability Calibration Reliability Curve (Selected: {chosen_cal_method})", fontsize=11.5, fontweight="bold")
    ax.set_xlabel("Mean Predicted Churn Probability")
    ax.set_ylabel("Observed Churn Fraction")
    ax.legend(loc="upper left")
    plt.tight_layout()
    p_cal = FIGURES_DIR / "phase3_calibration_curve.png"
    fig.savefig(p_cal, dpi=160)
    plt.close(fig)
    saved.append(str(p_cal))

    # 2. ROC & Precision-Recall Curves
    fig, axes = plt.subplots(1, 2, figsize=(12.2, 5.0))
    fpr, tpr, _ = roc_curve(y_test, chosen_probs)
    prec_pts, rec_pts, _ = precision_recall_curve(y_test, chosen_probs)
    auc_val = float(roc_auc_score(y_test, chosen_probs))
    pr_val = float(average_precision_score(y_test, chosen_probs))
    pos_prev = float(np.mean(y_test))

    axes[0].plot(fpr, tpr, color=PINE, linewidth=2.2, label=f"Selected Model (AUC={auc_val:.4f})")
    axes[0].plot([0, 1], [0, 1], "--", color="#64748b", label="Random (0.5000)")
    axes[0].set_title("ROC Curve (Held-Out Test)", fontweight="bold")
    axes[0].set_xlabel("False Positive Rate")
    axes[0].set_ylabel("True Positive Rate")
    axes[0].legend(loc="lower right")

    axes[1].plot(rec_pts, prec_pts, color=AMETHYST, linewidth=2.2, label=f"Selected Model (PR-AUC={pr_val:.4f})")
    axes[1].axhline(pos_prev, linestyle="--", color="#64748b", label=f"No-Skill Baseline ({pos_prev:.3f})")
    axes[1].set_title("Precision-Recall Curve (Held-Out Test)", fontweight="bold")
    axes[1].set_xlabel("Recall")
    axes[1].set_ylabel("Precision")
    axes[1].legend(loc="upper right")
    plt.tight_layout()
    p_pr = FIGURES_DIR / "phase3_pr_and_roc_curves.png"
    fig.savefig(p_pr, dpi=160)
    plt.close(fig)
    saved.append(str(p_pr))

    # 3. Business Cost-Matrix vs Decision Threshold Curve
    thresholds = np.linspace(0.05, 0.90, 86)
    costs_per_acct = [
        compute_business_cost(y_test, chosen_probs, float(t))[0] / len(y_test)
        for t in thresholds
    ]
    fig, ax = plt.subplots(figsize=(7.5, 4.8))
    ax.plot(thresholds, costs_per_acct, color=PINE, linewidth=2.2, label="Expected Cost / Account (USD)")
    ax.axvline(chosen_threshold, color=AMETHYST, linestyle="--", linewidth=2.0, label=f"CV Cost-Optimal Threshold = {chosen_threshold:.2f}")
    ax.axvline(0.50, color=CRIMSON, linestyle=":", linewidth=1.8, label="Naive 0.50 Threshold")
    ax.set_title("Business Cost Curve (FN=$1,200 Missed Churn vs FP=$150 Offer)", fontsize=11.5, fontweight="bold")
    ax.set_xlabel("Classification Probability Threshold")
    ax.set_ylabel("Expected Cost per Account (USD)")
    ax.legend()
    plt.tight_layout()
    p_cost = FIGURES_DIR / "phase3_threshold_cost_curve.png"
    fig.savefig(p_cost, dpi=160)
    plt.close(fig)
    saved.append(str(p_cost))

    return saved


def train_rigorous_pipeline() -> Dict[str, Any]:
    """Trains, benchmarks, calibrates, threshold-optimizes, and saves Kairon's Phase 3 model."""
    df = pd.read_csv(PROCESSED_PATH)
    feature_cols = RIGOROUS_NUMERIC_FEATURES + RIGOROUS_CATEGORICAL_FEATURES
    X = df[feature_cols].copy()
    y = df["churn"].to_numpy(dtype=int)

    # 1. Locked single 80/20 stratified split (test set touched ONCE at end)
    X_train, X_test, y_train, y_test = cast(
        Tuple[pd.DataFrame, pd.DataFrame, np.ndarray, np.ndarray],
        train_test_split(X, y, test_size=0.20, stratify=y, random_state=42),
    )

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_evaluations: Dict[str, Dict[str, float]] = {}

    # 2. Baseline 1: DummyClassifier
    dummy_pipe = Pipeline([("pre", _build_preprocessor()), ("clf", DummyClassifier(strategy="most_frequent"))])
    dummy_auc = cross_val_score(dummy_pipe, X_train, y_train, cv=cv, scoring="roc_auc")
    dummy_ap = cross_val_score(dummy_pipe, X_train, y_train, cv=cv, scoring="average_precision")
    cv_evaluations["Dummy Baseline (Majority)"] = {
        "cv_roc_auc_mean": round(float(np.mean(dummy_auc)), 4),
        "cv_roc_auc_std": round(float(np.std(dummy_auc)), 4),
        "cv_pr_auc_mean": round(float(np.mean(dummy_ap)), 4),
    }

    # 3. Hyperparameter Search (RandomizedSearchCV inside 5-fold Stratified CV on X_train only)
    search_specs: List[Tuple[str, Pipeline, Dict[str, Any], int]] = [
        (
            "Logistic Regression",
            Pipeline([("pre", _build_preprocessor()), ("clf", LogisticRegression(max_iter=1000, random_state=42))]),
            {"clf__C": [0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0]},
            8,
        ),
        (
            "Random Forest Classifier",
            Pipeline([("pre", _build_preprocessor()), ("clf", RandomForestClassifier(random_state=42, n_jobs=-1))]),
            {
                "clf__n_estimators": [120, 200, 300],
                "clf__max_depth": [4, 6, 8, 10, None],
                "clf__min_samples_leaf": [2, 5, 10, 20],
                "clf__max_features": ["sqrt", "log2", 0.7],
            },
            14,
        ),
        (
            "Gradient Boosting Classifier",
            Pipeline([("pre", _build_preprocessor()), ("clf", GradientBoostingClassifier(random_state=42))]),
            {
                "clf__n_estimators": [80, 120, 160, 220],
                "clf__learning_rate": [0.02, 0.04, 0.06, 0.08],
                "clf__max_depth": [2, 3, 4],
                "clf__subsample": [0.75, 0.85, 1.0],
                "clf__min_samples_leaf": [5, 15, 25],
            },
            14,
        ),
        (
            "XGBoost Classifier",
            Pipeline([("pre", _build_preprocessor()), ("clf", XGBClassifier(eval_metric="logloss", random_state=42))]),
            {
                "clf__n_estimators": [100, 150, 220],
                "clf__learning_rate": [0.02, 0.04, 0.06, 0.08],
                "clf__max_depth": [2, 3, 4],
                "clf__subsample": [0.75, 0.85, 1.0],
                "clf__colsample_bytree": [0.75, 0.9, 1.0],
                "clf__reg_lambda": [1.0, 3.0, 8.0],
            },
            14,
        ),
    ]

    best_cv_auc = -1.0
    best_model_name = ""
    best_tuned_pipeline: Any = None

    for name, base_pipe, param_dist, n_iter in search_specs:
        search = RandomizedSearchCV(
            estimator=base_pipe,
            param_distributions=param_dist,
            n_iter=n_iter,
            scoring="roc_auc",
            cv=cv,
            random_state=42,
            n_jobs=-1,
        )
        search.fit(X_train, y_train)
        best_pipe = search.best_estimator_
        cv_ap = cross_val_score(best_pipe, X_train, y_train, cv=cv, scoring="average_precision")
        cv_oof = np.asarray(cross_val_predict(best_pipe, X_train, y_train, cv=cv, method="predict_proba"), dtype=float)[:, 1]
        cv_roc_std = float(np.std(cross_val_score(best_pipe, X_train, y_train, cv=cv, scoring="roc_auc")))

        auc_mean = round(float(search.best_score_), 4)
        cv_evaluations[name] = {
            "cv_roc_auc_mean": auc_mean,
            "cv_roc_auc_std": round(cv_roc_std, 4),
            "cv_pr_auc_mean": round(float(np.mean(cv_ap)), 4),
            "cv_brier_score": round(float(brier_score_loss(y_train, cv_oof)), 4),
            "best_params": {str(k).replace("clf__", ""): v for k, v in search.best_params_.items()},
        }
        if auc_mean > best_cv_auc:
            best_cv_auc = auc_mean
            best_model_name = name
            best_tuned_pipeline = best_pipe

    assert best_tuned_pipeline is not None

    # 4. Honest class_weight vs SMOTE comparison strictly on X_train CV
    imbalance_comparison = _evaluate_imbalance_strategies(X_train, y_train, cv)

    # 5. Probability Calibration comparison strictly via CV on X_train
    uncal_oof = np.asarray(cross_val_predict(best_tuned_pipeline, X_train, y_train, cv=cv, method="predict_proba"), dtype=float)[:, 1]
    sig_cal = CalibratedClassifierCV(estimator=clone(best_tuned_pipeline), cv=cv, method="sigmoid")
    iso_cal = CalibratedClassifierCV(estimator=clone(best_tuned_pipeline), cv=cv, method="isotonic")

    sig_oof = np.asarray(cross_val_predict(sig_cal, X_train, y_train, cv=cv, method="predict_proba"), dtype=float)[:, 1]
    iso_oof = np.asarray(cross_val_predict(iso_cal, X_train, y_train, cv=cv, method="predict_proba"), dtype=float)[:, 1]

    brier_uncal_cv = float(brier_score_loss(y_train, uncal_oof))
    brier_sig_cv = float(brier_score_loss(y_train, sig_oof))
    brier_iso_cv = float(brier_score_loss(y_train, iso_oof))

    if brier_sig_cv <= brier_iso_cv and brier_sig_cv < brier_uncal_cv:
        chosen_cal_method = "sigmoid"
        final_model: Any = CalibratedClassifierCV(estimator=clone(best_tuned_pipeline), cv=cv, method="sigmoid")
        oof_for_threshold = sig_oof
    elif brier_iso_cv < brier_uncal_cv:
        chosen_cal_method = "isotonic"
        final_model = CalibratedClassifierCV(estimator=clone(best_tuned_pipeline), cv=cv, method="isotonic")
        oof_for_threshold = iso_oof
    else:
        chosen_cal_method = "uncalibrated"
        final_model = clone(best_tuned_pipeline)
        oof_for_threshold = uncal_oof

    # 6. Business cost-matrix threshold selection on X_train OOF probabilities ONLY
    threshold_opt = optimize_threshold_by_cost(y_train, oof_for_threshold)
    chosen_threshold = float(threshold_opt["optimal_threshold"])

    # Fit uncalibrated clone, Platt sigmoid, Isotonic, and selected final model on X_train ONLY
    uncal_fit = clone(best_tuned_pipeline)
    uncal_fit.fit(X_train, y_train)
    sig_fit = CalibratedClassifierCV(estimator=clone(best_tuned_pipeline), cv=cv, method="sigmoid")
    sig_fit.fit(X_train, y_train)
    iso_fit = CalibratedClassifierCV(estimator=clone(best_tuned_pipeline), cv=cv, method="isotonic")
    iso_fit.fit(X_train, y_train)
    final_model.fit(X_train, y_train)

    # 7. Touch locked held-out test set ONCE
    uncal_test_probs = np.asarray(uncal_fit.predict_proba(X_test), dtype=float)[:, 1]
    sig_test_probs = np.asarray(sig_fit.predict_proba(X_test), dtype=float)[:, 1]
    iso_test_probs = np.asarray(iso_fit.predict_proba(X_test), dtype=float)[:, 1]
    test_probs = np.asarray(final_model.predict_proba(X_test), dtype=float)[:, 1]
    test_preds = (test_probs >= chosen_threshold).astype(int)

    roc_auc_test = round(float(roc_auc_score(y_test, test_probs)), 4)
    pr_auc_test = round(float(average_precision_score(y_test, test_probs)), 4)
    acc_test = round(float(accuracy_score(y_test, test_preds)), 4)
    prec_test = round(float(precision_score(y_test, test_preds, zero_division=cast(Any, 0))), 4)
    rec_test = round(float(recall_score(y_test, test_preds, zero_division=cast(Any, 0))), 4)
    f1_test = round(float(f1_score(y_test, test_preds, zero_division=cast(Any, 0))), 4)
    brier_test = round(float(brier_score_loss(y_test, test_probs)), 4)

    cm = confusion_matrix(y_test, test_preds)
    cm_dict = {
        "true_negatives": int(cm[0][0]),
        "false_positives": int(cm[0][1]),
        "false_negatives": int(cm[1][0]),
        "true_positives": int(cm[1][1]),
    }

    fpr, tpr, _ = roc_curve(y_test, test_probs)
    indices = np.linspace(0, len(fpr) - 1, min(30, len(fpr))).astype(int)
    roc_curve_points = [
        {"fpr": round(float(fpr[i]), 3), "tpr": round(float(tpr[i]), 3)}
        for i in indices
    ]
    if roc_curve_points[-1]["fpr"] < 1.0:
        roc_curve_points.append({"fpr": 1.0, "tpr": 1.0})

    bootstrap_cis = _bootstrap_ci(y_test, test_probs, chosen_threshold, n_boot=1000, seed=42)

    # Permutation importance on held-out X_test (honest, normalized to sum=100%)
    perm = cast(Any, permutation_importance(final_model, X_test, y_test, n_repeats=10, scoring="roc_auc", random_state=42))
    raw_imp = np.maximum(0.0, np.asarray(perm.importances_mean, dtype=float))
    imp_sum = float(np.sum(raw_imp)) or 1.0
    feat_imp: List[Dict[str, Any]] = []
    for col, val in zip(feature_cols, raw_imp, strict=False):
        feat_imp.append({
            "feature": col,
            "display_name": FEATURE_DISPLAY_NAMES.get(col, col.replace("_", " ").title()),
            "importance": round(float(val), 4),
            "importance_pct": round(float(val / imp_sum) * 100.0, 2),
        })
    feat_imp.sort(key=lambda x: float(x["importance"]), reverse=True)

    test_cost_opt, test_fn, test_fp = compute_business_cost(y_test, test_probs, chosen_threshold)
    test_cost_050, _, _ = compute_business_cost(y_test, test_probs, 0.50)

    # Calibration curve points for JSON inspection
    p_true, p_pred = calibration_curve(y_test, test_probs, n_bins=10, strategy="quantile")
    cal_curve_points = [
        {"predicted": round(float(pp), 4), "observed": round(float(pt), 4)}
        for pp, pt in zip(p_pred, p_true, strict=False)
    ]

    figures = _save_phase3_plots(
        y_test,
        uncal_test_probs,
        sig_test_probs,
        iso_test_probs,
        test_probs,
        chosen_cal_method,
        chosen_threshold,
    )

    # Fit standalone preprocessor artifact for full backward compatibility + save full Pipeline
    compat_pre = _build_preprocessor()
    compat_pre.fit(X_train)

    os.makedirs(MODELS_DIR, exist_ok=True)
    joblib.dump(final_model, MODELS_DIR / "best_model.joblib")
    joblib.dump(compat_pre, MODELS_DIR / "preprocessor.joblib")

    cal_label = "Native Logloss" if chosen_cal_method == "uncalibrated" else f"Calibrated {chosen_cal_method.title()}"
    metadata: Dict[str, Any] = {
        "model_name": f"{best_model_name} ({cal_label})",
        "version": "2.0.0-real-telco",
        "pipeline_mode": "raw_df",
        "input_columns": feature_cols,
        "roc_auc": roc_auc_test,
        "pr_auc": pr_auc_test,
        "brier_score": brier_test,
        "accuracy": acc_test,
        "precision": prec_test,
        "recall": rec_test,
        "f1_score": f1_test,
        "decision_threshold": chosen_threshold,
        "cost_matrix": COST_MATRIX_USD,
        "test_business_cost": {
            "cost_at_optimal_threshold_usd": round(test_cost_opt, 2),
            "cost_per_account_usd": round(test_cost_opt / len(y_test), 2),
            "cost_at_050_threshold_usd": round(test_cost_050, 2),
            "net_savings_on_test_usd": round(max(0.0, test_cost_050 - test_cost_opt), 2),
            "test_false_negatives": test_fn,
            "test_false_positives": test_fp,
        },
        "confidence_intervals_95": bootstrap_cis,
        "calibration_summary": {
            "chosen_method": chosen_cal_method,
            "cv_brier_uncalibrated": round(brier_uncal_cv, 4),
            "cv_brier_sigmoid": round(brier_sig_cv, 4),
            "cv_brier_isotonic": round(brier_iso_cv, 4),
            "test_brier_uncalibrated": round(float(brier_score_loss(y_test, uncal_test_probs)), 4),
            "test_brier_calibrated": brier_test,
            "reliability_curve": cal_curve_points,
        },
        "class_weight_vs_smote": imbalance_comparison,
        "oof_threshold_optimization": threshold_opt,
        "confusion_matrix": cm_dict,
        "roc_curve": roc_curve_points,
        "feature_importances": feat_imp,
        "feature_names": feature_cols,
        "numerical_features": RIGOROUS_NUMERIC_FEATURES,
        "categorical_features": RIGOROUS_CATEGORICAL_FEATURES,
        "all_model_evaluations": cv_evaluations,
        "total_training_samples": len(X_train),
        "test_samples": len(X_test),
        "training_dataset": "ml/data/processed/ibm_telco_mapped.csv",
        "generated_figures": [os.path.relpath(f, ROOT_DIR).replace("\\", "/") for f in figures],
    }

    with open(MODELS_DIR / "metadata.json", "w", encoding="utf-8") as fh:
        json.dump(metadata, fh, indent=2)

    np.savez_compressed(MODELS_DIR / "test_eval_cache.npz", y_true=y_test, y_prob=test_probs)

    from app.drift_detector import build_training_drift_baseline  # pyright: ignore[reportMissingImports]
    build_training_drift_baseline(save=True)

    from app.segmentation import build_kmeans_segmentation  # pyright: ignore[reportMissingImports]
    build_kmeans_segmentation(save=True)

    from app.survival_forecast import build_survival_models  # pyright: ignore[reportMissingImports]
    build_survival_models(save=True)

    from app.anomaly_detector import build_isolation_forest_model  # pyright: ignore[reportMissingImports]
    build_isolation_forest_model(save=True)

    from ml.src.generate_shap_artifacts import generate_shap_artifacts  # type: ignore[import-not-found]
    shap_summary = generate_shap_artifacts(save_plots=True)
    metadata["global_shap_importances"] = shap_summary["global_shap_importances"]
    metadata["shap_base_value_pct"] = shap_summary["shap_base_value_pct"]

    return metadata


if __name__ == "__main__":
    meta = train_rigorous_pipeline()
    print(json.dumps({
        "model_name": meta["model_name"],
        "version": meta["version"],
        "roc_auc": meta["roc_auc"],
        "pr_auc": meta["pr_auc"],
        "brier_score": meta["brier_score"],
        "accuracy": meta["accuracy"],
        "precision": meta["precision"],
        "recall": meta["recall"],
        "f1_score": meta["f1_score"],
        "decision_threshold": meta["decision_threshold"],
        "confidence_intervals_95": meta["confidence_intervals_95"],
        "calibration_summary": {k: v for k, v in meta["calibration_summary"].items() if k != "reliability_curve"},
        "class_weight_vs_smote": meta["class_weight_vs_smote"],
        "all_model_evaluations": meta["all_model_evaluations"],
        "test_business_cost": meta["test_business_cost"],
    }, indent=2))
