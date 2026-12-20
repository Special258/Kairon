# Kairon Leakage & Synthetic Metric Audit (`ROC-AUC 0.984` Investigation)

## Executive Verdict
The legacy model's reported **`ROC-AUC = 0.9840`** (`Accuracy = 93.57%`) on `backend/app/dataset.csv` is **not real-world predictive power**. When tested with a leak-free 5-fold Stratified Cross-Validation pipeline on the real **IBM Telco Customer Churn** dataset (`7,043` rows), an equivalent `LogisticRegression` pipeline achieves **`ROC-AUC = 0.8354 ± 0.0111`** (`Accuracy = 79.13%`), while `DummyClassifier(strategy="most_frequent")` achieves `ROC-AUC = 0.5000` (`Accuracy = 73.46%`).

---

## Measured Comparison: Legacy Synthetic vs. Real IBM Telco

| Check / Metric | Legacy Synthetic (`backend/app/dataset.csv`) | Real Public IBM Telco (`ibm_telco_mapped.csv`) |
| :--- | :--- | :--- |
| **Rows / Positive Rate** | `3,500` rows / `37.71%` churn | `7,043` rows / `26.54%` churn |
| **Exact Duplicate Rows** | `0` | `0` |
| **Duplicate Entity Names (`company_name`)** | `3,180` colliding names (`20 × 16 = 320` combos) | `0` duplicate `customer_id`s |
| **Hidden Oracle Column in CSV** | `churn_probability_latent` present (`AUC = 1.0000`) | None |
| **Hard Label Threshold Artifact** | `100.0%` match to `(latent_prob > 0.50)` | Natural stochastic real-world labels |
| **LogReg 5-Fold Stratified CV ROC-AUC** | `0.9880 ± 0.0016` (held-out split: `0.9840`) | **`0.8354 ± 0.0111`** |
| **Dummy Baseline (`most_frequent`) Acc / AUC** | — | `73.46%` Acc / `0.5000` AUC |

---

## 5 Root Causes Found in Code Audit

### 1. Deterministic Linear-Hyperplane Target Generation (`backend/app/data_generator.py`)
Lines `90–108` construct the target using an explicit linear combination of all 10 features (`-0.8 - 0.045*tenure + 1.35*(Month-to-Month) + ... + N(0, 0.45)`), pass it through `sigmoid(logit)`, and apply a **hard cutoff**:
```python
churned = (probabilities > 0.50).astype(int)  # 100.0% deterministic threshold
```
Instead of sampling stochastic Bernoulli outcomes (`rng.binomial(1, probabilities)`), thresholding at `p > 0.50` forces nearly linearly separable classes around `logit = 0`. Consequently, **Logistic Regression (`0.9840`) beats Gradient Boosting (`0.9779`) and Random Forest (`0.9739`)** in `backend/models/metadata.json`—the exact opposite of real tabular churn datasets where oblique/non-linear interactions are messy and irreducible noise bounds AUC around `0.83–0.86`.

### 2. Oracle Leakage Column Inside `dataset.csv`
`data_generator.py` writes `"churn_probability_latent"` directly into `backend/app/dataset.csv`. Although `model_trainer.py` explicitly excludes it via `X = df[NUMERICAL_FEATURES + CATEGORICAL_FEATURES]`, storing an oracle target probability inside the training CSV (`ROC-AUC = 1.0000` with `churn`) creates a severe leakage hazard for any downstream script or notebook.

### 3. Held-Out Test Set Reused for Model Selection (`backend/app/model_trainer.py`)
Lines `109–132` fit all 3 candidate models on `X_train_transformed`, evaluate every candidate directly on `X_test_transformed`, pick the winner (`max roc_auc`), and then report that **same test set's ROC-AUC and confusion matrix** as the final generalization metric. Proper ML discipline selects models/hyperparameters inside k-fold CV on the training split and touches the test set **once**.

### 4. Unnormalized Feature Weight Percentages (`metadata.json`)
`model_trainer.py` line `172` sets `importance_pct = round(float(imp) * 100, 2)` directly on `np.abs(model.coef_[0])`, producing misleading values such as **`"Contract: Month-to-Month": 377.5%`** (and sum > `2,000%`), because standardized logistic log-odds coefficients are unbounded rather than unit-sum importances.

### 5. Entity Name Collisions & Synthetic Multicollinearity Gap
- In `dataset.csv`, `3,180` of `3,500` rows share repeating `company_name` strings, whereas SQLite `save_account()` deduplicates on `lower(company_name)`.
- In real IBM Telco, `corr(total_charges, tenure_months * monthly_charges) = 0.9996`, and raw feature `InternetService` shows huge signal variance (**Fiber optic `41.89%`** churn vs **DSL `18.96%`** vs **No internet `7.40%`**) not captured cleanly by B2B-only aliases.

![Legacy Synthetic vs Real IBM Telco Audit](../docs/figures/eda_05_leakage_audit_synthetic_vs_real.png)
