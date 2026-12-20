# Step 02 — Exploratory Data Analysis & Leakage Audit

## 1. What We Did & Why
1. **Built Reproducible EDA & Generated Matplotlib/Seaborn Visuals ([eda_and_audit.py](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/ml/src/eda_and_audit.py), [01_eda.ipynb](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/ml/notebooks/01_eda.ipynb)):**
   - Audited missingness, class balance, numeric distributions (`tenure_months`, `monthly_charges`, `total_charges`), churn rate across segments (`contract_type`, `payment_method`, `has_tech_support`, `tenure_bucket`), numeric correlations, and multicollinearity on real **IBM Telco Customer Churn** (`7,043` rows).
   - Saved 5 publication-ready Matplotlib/Seaborn figures in `docs/figures/`.
2. **Conducted a Root-Cause Leakage & Synthetic Audit ([leakage_audit.md](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/docs/leakage_audit.md)):**
   - Audited `backend/app/data_generator.py`, `backend/app/model_trainer.py`, `backend/app/dataset.csv`, and `backend/models/metadata.json` to explain mathematically and empirically why the original Logistic Regression reported `ROC-AUC = 0.9840`.

## 2. Key Empirical Findings
- **Real IBM Telco Baseline (`5-fold Stratified CV`):** Leak-safe `LogisticRegression` pipeline scores **`ROC-AUC = 0.8354 ± 0.0111`** (`Accuracy = 79.13%`), compared to `DummyClassifier(most_frequent)` (`ROC-AUC = 0.5000`, `Accuracy = 73.46%`).
- **Strongest Real Risk Segments:**
  - `Month-to-Month` contracts churn at **`42.71%`** vs `One-Year` (**`11.27%`**) and `Two-Year` (**`2.83%`**).
  - First 6 months (`0–6m`) churn at **`52.94%`** vs `49m+` (**`9.51%`**).
  - `Electronic Check` payers churn at **`45.29%`** vs `Credit Card` (**`15.24%`**).
  - Accounts without Tech Support churn at **`31.19%`** vs **`15.17%`** with Tech Support.
- **Why Legacy AUC Was `0.9840` (`0.9880` 5-fold CV):**
  - Target `churn` used a deterministic `probabilities > 0.50` step function on an additive linear equation (`100.0%` match to the planted hyperplane), making Logistic Regression artificially outperform Gradient Boosting (`0.9779`) and Random Forest (`0.9739`).
  - `dataset.csv` also shipped a latent oracle column (`churn_probability_latent`, `AUC = 1.0000`), `model_trainer.py` selected the winning model directly on `X_test`, and `importance_pct` scaled unbounded log-odds weights (`377.5%`).

## 3. Alternatives Rejected
- **Replacing the production model right inside Phase 2:** Rejected per plan discipline—we first diagnose and document the audit cleanly, keeping production unchanged until Phase 3 builds the calibrated CV-selected pipeline.
- **Reporting only high-level averages instead of segment slices & multicollinearity checks:** Rejected; checking `corr(total_charges, tenure * MRR) = 0.9996` and `InternetService` (`41.89%` Fiber optic churn) directly guides Phase 3 feature engineering.

## 4. Pitfalls Highlighted
- Never mistake **`Linear Regression / Logistic Regression > GBDT`** on tabular behavioral data as normal without checking for synthetic linear data generation!
- Never reuse `X_test` to pick the best model family (`best_roc_auc` loop in `model_trainer.py`).
- Always verify whether `"importance_pct"` actually sums to `100%` (standardized coefficients are log-odds magnitudes, not normalized percentage shares).

## 5. Interview Questions & Answers

1. **Q: You inherited a churn model claiming `0.984 ROC-AUC`. Why did that immediately raise a red flag during EDA?**
   *A:* In real-world subscription churn (including IBM Telco), human behavior contains unobserved confounders (competitor offers, budget cuts, champion turnover), typically bounding `ROC-AUC` around `0.80–0.86`. Moreover, Logistic Regression (`0.9840`) beat Gradient Boosting (`0.9779`) and Random Forest (`0.9739`), which strongly suggests either target leakage or a synthetic dataset generated from a linear logit equation. Auditing `data_generator.py` confirmed a hard `(sigmoid(linear_logit) > 0.50)` cutoff (`100%` deterministic match).

2. **Q: Why is hard thresholding `probabilities > 0.50` wrong when simulating binary classification targets?**
   *A:* Real outcomes follow a Bernoulli draw `y ~ Bernoulli(p)`, which preserves irreducible uncertainty near `p = 0.5`. Hard thresholding at `p > 0.50` deletes all uncertainty across the decision boundary, creating an unnaturally clean linear separator that inflates AUC from `~0.83` to `~0.988`.

3. **Q: What pipeline leakage did you spot in `model_trainer.py`, and how will Phase 3 fix it?**
   *A:* First, `model_trainer.py` compared 3 candidate models on `X_test` and reported that same `X_test` AUC as the final unbiased metric (test-set selection leakage). Second, `ColumnTransformer` was fitted manually outside a `Pipeline`, which breaks if expanded to k-fold CV. Phase 3 wraps imputation, scaling, and encoding inside an `sklearn.pipeline.Pipeline` fitted per fold in `StratifiedKFold`, tunes hyperparameters via CV on `X_train` only, and evaluates the locked held-out test set once.

4. **Q: Your EDA found `corr(total_charges, tenure_months * monthly_charges) = 0.9996`. Does that hurt tree models or linear models more?**
   *A:* It affects linear models (`LogisticRegression`) much more than tree ensembles (`RandomForest` / `GradientBoosting`). Extreme multicollinearity (`r = 0.9996`) inflates coefficient variance and makes individual feature weights unstable/uninterpretable in Logistic Regression (`total_charges` vs `tenure` split weight unpredictably), whereas L2 regularization dampens it and tree splits pick whichever single feature gives best Gini/gain. Even better, checking `VIF` or dropping/regularizing redundant features keeps coefficients clean for SHAP and stakeholder explanation.

5. **Q: In IBM Telco EDA, `accuracy = 73.46%` for a `DummyClassifier` that predicts everyone stays (`0`). How do you explain this to an executive?**
   *A:* A model that predicts zero churn is right `73.5%` of the time solely because `73.5%` of subscribers didn't churn—yet it captures `0%` of revenue risk (`Recall = 0`, `ROC-AUC = 0.50`). That's why we evaluate churn models on **ranking & calibration (`ROC-AUC`, `PR-AUC`, `Brier score`)** and pick the operating threshold using a **business cost matrix** rather than raw accuracy.
