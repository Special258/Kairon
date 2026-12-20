"""Phase 2: Exploratory Data Analysis & Legacy 0.984 AUC Leakage Audit.

Analyzes both the real public IBM Telco dataset (/ml/data/processed/ibm_telco_mapped.csv)
and the legacy synthetic dataset (/backend/app/dataset.csv), generates Matplotlib/Seaborn
diagnostic plots into docs/figures/, and writes measured audit stats to JSON.
"""

import json
import os
from pathlib import Path
from typing import Any, Dict, List, cast

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

ROOT_DIR = Path(__file__).resolve().parents[2]
REAL_MAPPED_PATH = ROOT_DIR / "ml" / "data" / "processed" / "ibm_telco_mapped.csv"
RAW_TELCO_PATH = ROOT_DIR / "ml" / "data" / "raw" / "ibm_telco_customer_churn.csv"
LEGACY_SYNTH_PATH = ROOT_DIR / "backend" / "app" / "dataset.csv"
FIGURES_DIR = ROOT_DIR / "docs" / "figures"
AUDIT_SUMMARY_PATH = ROOT_DIR / "ml" / "data" / "processed" / "eda_audit_summary.json"

sns.set_theme(style="whitegrid", context="notebook")
PINE = "#164e3f"
SAND = "#d9c5a3"
AMETHYST = "#9333ea"
CRIMSON = "#9f1239"


def _compute_real_telco_stats(real_df: pd.DataFrame, raw_df: pd.DataFrame) -> Dict[str, Any]:
    churn_series: Any = pd.Series(real_df["churn"])
    n_rows = len(real_df)
    n_pos = int(cast(Any, churn_series).sum())
    n_neg = n_rows - n_pos

    contract_rates = {
        str(k): round(float(v) * 100.0, 2)
        for k, v in pd.Series(cast(Any, real_df.groupby("contract_type")["churn"].mean())).items()
    }
    payment_rates = {
        str(k): round(float(v) * 100.0, 2)
        for k, v in pd.Series(cast(Any, real_df.groupby("payment_method")["churn"].mean())).items()
    }
    tech_rates = {
        str(k): round(float(v) * 100.0, 2)
        for k, v in pd.Series(cast(Any, real_df.groupby("has_tech_support")["churn"].mean())).items()
    }

    tenure_bins = pd.cut(
        pd.Series(real_df["tenure_months"]),
        bins=[-1, 6, 12, 24, 48, 120],
        labels=["0-6m", "7-12m", "13-24m", "25-48m", "49m+"],
    )
    tenure_rates = {
        str(k): round(float(v) * 100.0, 2)
        for k, v in pd.Series(
            cast(Any, real_df.assign(tenure_bucket=tenure_bins).groupby("tenure_bucket", observed=False)["churn"].mean())
        ).items()
    }

    numeric_cols = ["tenure_months", "monthly_charges", "feature_adoption_rate", "total_charges", "churn"]
    corr_df = cast(Any, real_df[numeric_cols]).corr(numeric_only=True)
    corr_with_churn = {str(k): round(float(v), 4) for k, v in corr_df["churn"].items() if k != "churn"}

    # Multicollinearity check: tenure_months * monthly_charges vs total_charges
    valid_tc = real_df.dropna(subset=["total_charges"]).copy()
    approx_tc = pd.Series(valid_tc["tenure_months"], dtype=float) * pd.Series(valid_tc["monthly_charges"], dtype=float)
    tc_corr = float(pd.Series(valid_tc["total_charges"], dtype=float).corr(approx_tc))

    # Raw IBM gender/SeniorCitizen/InternetService checks
    internet_rates = {
        str(k): round(float(v) * 100.0, 2)
        for k, v in pd.Series(
            cast(Any, raw_df.assign(churn_bin=(raw_df["Churn"] == "Yes").astype(int)).groupby("InternetService")["churn_bin"].mean())
        ).items()
    }

    missing_counts = {str(k): int(v) for k, v in real_df.isna().sum().to_dict().items()}

    return {
        "rows": n_rows,
        "positive_churn": n_pos,
        "negative_retained": n_neg,
        "churn_rate_pct": round((n_pos / n_rows) * 100.0, 2),
        "duplicate_customer_ids": int(pd.Series(real_df["customer_id"]).duplicated().sum()),
        "duplicate_rows_exact": int(real_df.duplicated().sum()),
        "missing_counts": missing_counts,
        "churn_by_contract_pct": contract_rates,
        "churn_by_payment_pct": payment_rates,
        "churn_by_tech_support_pct": tech_rates,
        "churn_by_tenure_bucket_pct": tenure_rates,
        "churn_by_internet_service_raw_pct": internet_rates,
        "numeric_corr_with_churn": corr_with_churn,
        "total_charges_vs_tenure_x_mrr_corr": round(tc_corr, 4),
    }


def _audit_legacy_vs_real_cv(real_df: pd.DataFrame, old_df: pd.DataFrame) -> Dict[str, Any]:
    """Benchmarks leak-safe 5-fold Stratified CV on real IBM Telco vs legacy synthetic dataset."""
    old_dups_exact = int(old_df.duplicated().sum())
    old_dups_company = int(pd.Series(old_df["company_name"]).duplicated().sum())
    old_dups_features = int(old_df.drop(columns=["customer_id", "company_name", "churn", "churn_probability_latent"], errors="ignore").duplicated().sum())
    has_latent_oracle = "churn_probability_latent" in old_df.columns

    # Verify how close synthetic `churn` matches the deterministic threshold logit > 0.0 (sigmoid > 0.50)
    oracle_auc = float(roc_auc_score(old_df["churn"], old_df["churn_probability_latent"])) if has_latent_oracle else 0.0
    threshold_exact_match = (
        float(((pd.Series(old_df["churn_probability_latent"]) > 0.50).astype(int) == old_df["churn"]).mean()) * 100.0
        if has_latent_oracle
        else 0.0
    )

    # 1. Leak-safe 5-fold CV on legacy synthetic dataset (10 observable features)
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    synth_num = [
        "tenure_months", "monthly_charges", "feature_adoption_rate",
        "support_tickets_90d", "late_payments_count", "usage_trend_pct", "nps_score",
    ]
    synth_cat = ["contract_type", "payment_method", "has_tech_support"]
    synth_pre = ColumnTransformer([
        ("num", StandardScaler(), synth_num),
        ("cat", OneHotEncoder(handle_unknown="ignore"), synth_cat),
    ])
    synth_pipe = Pipeline([("pre", synth_pre), ("clf", LogisticRegression(max_iter=1000, random_state=42))])
    synth_auc_cv = cross_val_score(synth_pipe, old_df[synth_num + synth_cat], old_df["churn"], cv=cv, scoring="roc_auc")

    # 2. Leak-safe 5-fold CV on REAL IBM Telco (mapped available features only, no fabricated cols)
    real_num = ["tenure_months", "monthly_charges", "feature_adoption_rate", "total_charges"]
    real_cat = ["contract_type", "payment_method", "has_tech_support"]
    real_pre = ColumnTransformer([
        ("num", Pipeline([("imp", SimpleImputer(strategy="median")), ("sc", StandardScaler())]), real_num),
        ("cat", OneHotEncoder(handle_unknown="ignore"), real_cat),
    ])
    real_dummy_pipe = Pipeline([("pre", real_pre), ("clf", DummyClassifier(strategy="most_frequent"))])
    real_lr_pipe = Pipeline([("pre", real_pre), ("clf", LogisticRegression(max_iter=1000, random_state=42))])

    dummy_auc = cross_val_score(real_dummy_pipe, real_df[real_num + real_cat], real_df["churn"], cv=cv, scoring="roc_auc")
    dummy_acc = cross_val_score(real_dummy_pipe, real_df[real_num + real_cat], real_df["churn"], cv=cv, scoring="accuracy")
    real_lr_auc = cross_val_score(real_lr_pipe, real_df[real_num + real_cat], real_df["churn"], cv=cv, scoring="roc_auc")
    real_lr_acc = cross_val_score(real_lr_pipe, real_df[real_num + real_cat], real_df["churn"], cv=cv, scoring="accuracy")

    # Measure synthetic correlation of logit vs Logistic Regression predictions
    return {
        "legacy_rows": len(old_df),
        "legacy_churn_rate_pct": round(float(pd.Series(old_df["churn"]).mean()) * 100.0, 2),
        "legacy_exact_row_duplicates": old_dups_exact,
        "legacy_company_name_duplicates": old_dups_company,
        "legacy_feature_duplicates": old_dups_features,
        "legacy_contains_latent_oracle_column": has_latent_oracle,
        "legacy_latent_oracle_auc": round(oracle_auc, 4),
        "legacy_hard_threshold_determinism_pct": round(threshold_exact_match, 2),
        "legacy_synth_logreg_5fold_cv_auc_mean": round(float(np.mean(synth_auc_cv)), 4),
        "legacy_synth_logreg_5fold_cv_auc_std": round(float(np.std(synth_auc_cv)), 4),
        "real_telco_dummy_5fold_auc_mean": round(float(np.mean(dummy_auc)), 4),
        "real_telco_dummy_5fold_accuracy_mean": round(float(np.mean(dummy_acc)), 4),
        "real_telco_logreg_5fold_auc_mean": round(float(np.mean(real_lr_auc)), 4),
        "real_telco_logreg_5fold_auc_std": round(float(np.std(real_lr_auc)), 4),
        "real_telco_logreg_5fold_accuracy_mean": round(float(np.mean(real_lr_acc)), 4),
    }


def _generate_figures(real_df: pd.DataFrame, old_df: pd.DataFrame, stats: Dict[str, Any], audit: Dict[str, Any]) -> List[str]:
    os.makedirs(FIGURES_DIR, exist_ok=True)
    generated: List[str] = []

    # Figure 1: Class Imbalance & Missingness
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.8))
    balance_df = pd.DataFrame({
        "Dataset": ["IBM Telco (Real)", "IBM Telco (Real)", "Legacy Synthetic", "Legacy Synthetic"],
        "Class": ["Retained (0)", "Churned (1)", "Retained (0)", "Churned (1)"],
        "Percent": [
            100.0 - stats["churn_rate_pct"],
            stats["churn_rate_pct"],
            100.0 - audit["legacy_churn_rate_pct"],
            audit["legacy_churn_rate_pct"],
        ],
    })
    sns.barplot(data=balance_df, x="Dataset", y="Percent", hue="Class", palette=[PINE, CRIMSON], ax=axes[0])
    axes[0].set_title("Class Balance: Real IBM Telco vs Legacy Synthetic", fontsize=12, fontweight="bold")
    axes[0].set_ylim(0, 90)
    for container in axes[0].containers:
        axes[0].bar_label(cast(Any, container), fmt="%.1f%%", fontsize=9)

    miss_items = [(k, v) for k, v in stats["missing_counts"].items() if v > 0]
    miss_df = pd.DataFrame(miss_items, columns=["Column", "MissingRows"])
    miss_df["MissingPct"] = (miss_df["MissingRows"] / len(real_df)) * 100.0
    sns.barplot(data=miss_df, y="Column", x="MissingPct", color=AMETHYST, ax=axes[1])
    axes[1].set_title("Missingness in Mapped IBM Telco (Honest Nulls)", fontsize=12, fontweight="bold")
    axes[1].set_xlabel("Missing Percentage (%)")
    axes[1].set_xlim(0, 118)
    for idx_pos, row_dict in enumerate(miss_df.to_dict(orient="records")):
        pct_val = float(row_dict["MissingPct"])
        rows_val = int(row_dict["MissingRows"])
        axes[1].text(pct_val + 1.5, float(idx_pos), f"{rows_val} ({pct_val:.1f}%)", va="center", fontsize=8.5)
    plt.tight_layout()
    p1 = FIGURES_DIR / "eda_01_class_imbalance_and_missingness.png"
    fig.savefig(p1, dpi=160)
    plt.close(fig)
    generated.append(str(p1))

    # Figure 2: Tenure & Monthly Charges Distributions by Churn (Real IBM Telco)
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.8))
    plot_real = real_df.copy()
    plot_real["Status"] = pd.Series(plot_real["churn"]).map(lambda v: "Churned (1)" if int(v) == 1 else "Retained (0)")
    sns.histplot(data=plot_real, x="tenure_months", hue="Status", kde=True, bins=24, palette=[PINE, CRIMSON], alpha=0.45, ax=axes[0])
    axes[0].set_title("Tenure Distribution by Churn (Real IBM Telco)", fontsize=12, fontweight="bold")
    axes[0].set_xlabel("Tenure (Months)")

    sns.boxplot(data=plot_real, x="Status", y="monthly_charges", hue="Status", palette=[PINE, CRIMSON], legend=False, width=0.5, ax=axes[1])
    axes[1].set_title("Monthly Charges by Churn Status (Real IBM Telco)", fontsize=12, fontweight="bold")
    axes[1].set_ylabel("Monthly Charges (USD)")
    plt.tight_layout()
    p2 = FIGURES_DIR / "eda_02_distributions_tenure_charges.png"
    fig.savefig(p2, dpi=160)
    plt.close(fig)
    generated.append(str(p2))

    # Figure 3: Churn Rate by Segments
    fig, axes = plt.subplots(2, 2, figsize=(13, 8.5))
    c_df = pd.DataFrame(list(stats["churn_by_contract_pct"].items()), columns=["Segment", "ChurnRate"]).sort_values("ChurnRate", ascending=False)
    sns.barplot(data=c_df, x="Segment", y="ChurnRate", color=PINE, ax=axes[0, 0])
    axes[0, 0].set_title("Churn Rate by Contract Term", fontweight="bold")
    axes[0, 0].set_ylabel("Churn Rate (%)")
    axes[0, 0].set_ylim(0, 55)
    axes[0, 0].bar_label(cast(Any, axes[0, 0].containers[0]), fmt="%.1f%%")

    p_df = pd.DataFrame(list(stats["churn_by_payment_pct"].items()), columns=["Payment", "ChurnRate"]).sort_values("ChurnRate", ascending=False)
    sns.barplot(data=p_df, x="Payment", y="ChurnRate", color=AMETHYST, ax=axes[0, 1])
    axes[0, 1].set_title("Churn Rate by Payment Method", fontweight="bold")
    axes[0, 1].set_ylabel("Churn Rate (%)")
    axes[0, 1].set_ylim(0, 55)
    axes[0, 1].tick_params(axis="x", rotation=15)
    axes[0, 1].bar_label(cast(Any, axes[0, 1].containers[0]), fmt="%.1f%%")

    t_df = pd.DataFrame(list(stats["churn_by_tenure_bucket_pct"].items()), columns=["TenureBucket", "ChurnRate"])
    sns.barplot(data=t_df, x="TenureBucket", y="ChurnRate", color=CRIMSON, ax=axes[1, 0])
    axes[1, 0].set_title("Churn Rate by Tenure Bucket", fontweight="bold")
    axes[1, 0].set_ylabel("Churn Rate (%)")
    axes[1, 0].set_ylim(0, 62)
    axes[1, 0].bar_label(cast(Any, axes[1, 0].containers[0]), fmt="%.1f%%")

    ts_df = pd.DataFrame(
        [("No Tech Support", stats["churn_by_tech_support_pct"].get("False", 0.0)),
         ("Has Tech Support", stats["churn_by_tech_support_pct"].get("True", 0.0))],
        columns=["TechSupport", "ChurnRate"],
    )
    sns.barplot(data=ts_df, x="TechSupport", y="ChurnRate", hue="TechSupport", palette=[CRIMSON, PINE], legend=False, ax=axes[1, 1])
    axes[1, 1].set_title("Churn Rate by Dedicated Tech Support", fontweight="bold")
    axes[1, 1].set_ylabel("Churn Rate (%)")
    axes[1, 1].set_ylim(0, 42)
    axes[1, 1].bar_label(cast(Any, axes[1, 1].containers[0]), fmt="%.1f%%")

    plt.tight_layout()
    p3 = FIGURES_DIR / "eda_03_churn_by_segments.png"
    fig.savefig(p3, dpi=160)
    plt.close(fig)
    generated.append(str(p3))

    # Figure 4: Correlation Heatmap (Real IBM Telco numeric features)
    fig, ax = plt.subplots(figsize=(7.5, 6))
    corr_cols = ["tenure_months", "monthly_charges", "feature_adoption_rate", "total_charges", "churn"]
    corr_mat = cast(Any, real_df[corr_cols]).corr(numeric_only=True)
    sns.heatmap(corr_mat, annot=True, fmt=".2f", cmap="RdBu_r", center=0, vmin=-1, vmax=1, square=True, ax=ax)
    ax.set_title("Numeric Feature Correlations (Real IBM Telco)", fontsize=12, fontweight="bold")
    plt.tight_layout()
    p4 = FIGURES_DIR / "eda_04_correlation_heatmap.png"
    fig.savefig(p4, dpi=160)
    plt.close(fig)
    generated.append(str(p4))

    # Figure 5: Leakage & Synthetic Target Artifact Audit
    fig, axes = plt.subplots(1, 2, figsize=(12.5, 4.8))
    if "churn_probability_latent" in old_df.columns:
        old_plot = old_df.copy()
        old_plot["Label"] = pd.Series(old_plot["churn"]).map(lambda v: "Churned (1)" if int(v) == 1 else "Retained (0)")
        sns.histplot(data=old_plot, x="churn_probability_latent", hue="Label", bins=30, palette=[PINE, CRIMSON], ax=axes[0])
        axes[0].axvline(0.50, color="#111111", linestyle="--", linewidth=1.5, label="Hard threshold (p > 0.50)")
        axes[0].set_title("Legacy Synthetic Target Artifact (Hard Cutoff at p=0.50)", fontsize=11.5, fontweight="bold")
        axes[0].set_xlabel("Planted Latent Logit Probability")
        axes[0].legend()

    comp_df = pd.DataFrame({
        "Evaluation": [
            "Legacy Synthetic\n(LogReg 5-Fold CV)",
            "Real IBM Telco\n(LogReg 5-Fold CV)",
            "Real IBM Telco\n(Dummy Baseline)",
        ],
        "ROC_AUC": [
            audit["legacy_synth_logreg_5fold_cv_auc_mean"],
            audit["real_telco_logreg_5fold_auc_mean"],
            audit["real_telco_dummy_5fold_auc_mean"],
        ],
    })
    sns.barplot(data=comp_df, x="Evaluation", y="ROC_AUC", hue="Evaluation", palette=[CRIMSON, PINE, SAND], legend=False, ax=axes[1])
    axes[1].set_title("ROC-AUC Reality Check: Synthetic (0.98) vs Real (5-Fold CV)", fontsize=11.5, fontweight="bold")
    axes[1].set_ylim(0, 1.12)
    axes[1].bar_label(cast(Any, axes[1].containers[0]), fmt="%.4f")
    plt.tight_layout()
    p5 = FIGURES_DIR / "eda_05_leakage_audit_synthetic_vs_real.png"
    fig.savefig(p5, dpi=160)
    plt.close(fig)
    generated.append(str(p5))

    return generated


def run_eda_and_audit() -> Dict[str, Any]:
    real_df = pd.read_csv(REAL_MAPPED_PATH)
    raw_df = pd.read_csv(RAW_TELCO_PATH)
    old_df = pd.read_csv(LEGACY_SYNTH_PATH)

    stats = _compute_real_telco_stats(real_df, raw_df)
    audit = _audit_legacy_vs_real_cv(real_df, old_df)
    figures = _generate_figures(real_df, old_df, stats, audit)

    summary = {
        "real_telco_eda": stats,
        "legacy_leakage_audit": audit,
        "generated_figures": [os.path.relpath(f, ROOT_DIR).replace("\\", "/") for f in figures],
    }
    with open(AUDIT_SUMMARY_PATH, "w", encoding="utf-8") as fh:
        json.dump(summary, fh, indent=2)
    return summary


if __name__ == "__main__":
    result = run_eda_and_audit()
    print(json.dumps(result, indent=2))
