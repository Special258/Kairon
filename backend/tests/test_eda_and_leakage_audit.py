"""Phase 2 tests: EDA outputs, leakage audit measurements, and notebook validity."""

import json
from pathlib import Path

import nbformat as nbf

ROOT_DIR = Path(__file__).resolve().parents[2]
SUMMARY_PATH = ROOT_DIR / "ml" / "data" / "processed" / "eda_audit_summary.json"
NOTEBOOK_PATH = ROOT_DIR / "ml" / "notebooks" / "01_eda.ipynb"
LEAKAGE_DOC_PATH = ROOT_DIR / "docs" / "leakage_audit.md"


def test_eda_summary_and_figures_exist():
    assert SUMMARY_PATH.exists(), "Run ml/src/eda_and_audit.py to generate eda_audit_summary.json"
    assert LEAKAGE_DOC_PATH.exists(), "docs/leakage_audit.md is missing"

    with open(SUMMARY_PATH, "r", encoding="utf-8") as fh:
        summary = json.load(fh)

    stats = summary["real_telco_eda"]
    audit = summary["legacy_leakage_audit"]

    assert stats["rows"] == 7043
    assert stats["churn_rate_pct"] == 26.54
    assert stats["churn_by_contract_pct"]["Month-to-Month"] > stats["churn_by_contract_pct"]["Two-Year"]
    assert stats["total_charges_vs_tenure_x_mrr_corr"] > 0.99

    # Honest audit verification: legacy synthetic AUC inflated vs real IBM Telco leak-free CV
    assert audit["legacy_contains_latent_oracle_column"] is True
    assert audit["legacy_hard_threshold_determinism_pct"] == 100.0
    assert audit["legacy_synth_logreg_5fold_cv_auc_mean"] > 0.97
    assert 0.80 <= audit["real_telco_logreg_5fold_auc_mean"] <= 0.87

    for rel_fig in summary["generated_figures"]:
        fig_path = ROOT_DIR / rel_fig
        assert fig_path.exists() and fig_path.stat().st_size > 10_000, f"Missing/empty figure: {rel_fig}"


def test_eda_notebook_valid_nbformat():
    assert NOTEBOOK_PATH.exists(), "ml/notebooks/01_eda.ipynb missing"
    nb = nbf.read(NOTEBOOK_PATH, as_version=4)
    assert len(nb.cells) >= 6
    code_cells = [c for c in nb.cells if c.cell_type == "code"]
    assert len(code_cells) >= 3
    assert any(c.get("outputs") for c in code_cells)
