# Model Card — Kairon Customer Churn Classifier (`v2.0.0-real-telco`)

## 1. Model Overview
- **Model Identifier:** `XGBoost Classifier (Native Logloss)`
- **Version:** `2.0.0-real-telco` (`pipeline_mode: "raw_df"`)
- **Task:** Binary classification estimating probability of 30-day customer churn ($P(\text{churn}=1 \mid x)$).
- **Training Pipeline:** End-to-end leak-safe `scikit-learn` `Pipeline` combining `ColumnTransformer` (`StandardScaler` on numeric features, `OneHotEncoder(handle_unknown="ignore")` on categorical features) with regularized `XGBClassifier` (`n_estimators=100`, `learning_rate=0.08`, `max_depth=3`, `reg_lambda=8.0`, `subsample=0.85`, `colsample_bytree=0.75`).
- **Artifacts:** `backend/models/best_model.joblib`, `backend/models/preprocessor.joblib`, `backend/models/metadata.json`, `backend/app/ml_config.py`.

---

## 2. Intended Use & Out-of-Scope Applications
- **Primary Intended Use:** Prioritizing customer retention outreach in SaaS/subscription customer success teams via calibrated risk probabilities, cost-optimal alert thresholding, and prescriptive retention workflows.
- **Intended Users:** Customer Success Managers, Revenue Operations analysts, and ML portfolio reviewers.
- **Out-of-Scope / Prohibited Uses:**
  - Automated credit denials, pricing discrimination, or punitive service termination without human review.
  - Zero-retraining transfer to fundamentally different domains (e.g., B2B enterprise annual contracts above $5k/mo) without calibration monitoring—because this model is trained on consumer/SMB Telco accounts ($18.25–$118.75/mo).

---

## 3. Training & Evaluation Data
- **Source Dataset:** Real public IBM Telco Customer Churn (`ml/data/processed/ibm_telco_mapped.csv`, `7,043` records, `26.54%` positive churn rate). See [DATA_CARD.md](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/docs/DATA_CARD.md).
- **Split Protocol:** Single stratified 80/20 split (`random_state=42`):
  - **Training + 5-fold Stratified CV (`X_train`):** `5,634` rows.
  - **Locked Held-Out Test Set (`X_test`):** `1,409` rows, evaluated **once** after all hyperparameter tuning, calibration selection, and cost-threshold selection were frozen on `X_train`.
- **Verified Feature Set (6 honest mapped features — zero synthetic columns):**
  1. `contract_type` (`Month-to-Month`, `One-Year`, `Two-Year`)
  2. `tenure_months` (integer `0–72`)
  3. `monthly_charges` (USD/month)
  4. `payment_method` (`Electronic Check`, `Credit Card`, `Bank Transfer`, `Manual Invoice`)
  5. `has_tech_support` (`True` / `False`)
  6. `feature_adoption_rate` (`%` count of subscribed add-on services across 6 Telco capabilities)

---

## 4. Before vs. After (Legacy Leakage Fix)
| Metric / Property | Legacy (`v1.0.0`, Synthetic) | Phase 3 (`v2.0.0-real-telco`, Real IBM Telco) | Why It Changed |
| :--- | :---: | :---: | :--- |
| **Training Dataset** | Synthetic `3,500` rows | Real IBM Telco `7,043` rows (`5,634` train / `1,409` test) | Eliminated scripted linear-logit artifacts ([leakage_audit.md](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/docs/leakage_audit.md)) |
| **Preprocessing Hygiene** | Fitted before selection | `Pipeline` + `ColumnTransformer` fitted **strictly inside CV folds** | Zero train-to-validation statistics leakage |
| **ROC-AUC (Test)** | `0.9840` (artificial) | **`0.8404`** (`95% CI: 0.8182 – 0.8609`) | Reflects genuine human churn unpredictability |
| **PR-AUC (Test)** | Not reported | **`0.6509`** (`95% CI: 0.6105 – 0.6935`) | Above no-skill prevalence baseline (`0.2654`) |
| **Brier Score (Test)** | Not reported | **`0.1375`** (`95% CI: 0.1294 – 0.1459`) | Directly measures probability calibration accuracy |
| **Decision Threshold** | Fixed `0.50` | **`0.09`** (cost-matrix optimal on OOF) | Cuts expected churn cost by `$130,050` on `X_test` |

---

## 5. Model Selection & Benchmarking (5-Fold Stratified CV on `X_train`)
All tuning ran via `RandomizedSearchCV` inside 5-fold Stratified CV strictly on `X_train` (`5,634` rows):

| Model Candidate | CV ROC-AUC (Mean ± SD) | CV PR-AUC | CV Brier Score | Selected Best Params |
| :--- | :---: | :---: | :---: | :--- |
| **Dummy Baseline (Majority)** | `0.5000 ± 0.0000` | `0.2654` | — | Majority class baseline |
| **Logistic Regression** | `0.8353 ± 0.0126` | `0.6317` | `0.1397` | `C=10.0` |
| **Random Forest Classifier** | `0.8413 ± 0.0108` | `0.6482` | `0.1373` | `n_estimators=120, max_depth=6, min_samples_leaf=20, max_features=0.7` |
| **Gradient Boosting Classifier** | `0.8430 ± 0.0115` | **`0.6529`** | `0.1369` | `n_estimators=220, lr=0.02, max_depth=3, subsample=0.85, min_samples_leaf=25` |
| **XGBoost Classifier (Winner)** | **`0.8431 ± 0.0115`** | `0.6506` | **`0.1366`** | `n_estimators=100, lr=0.08, max_depth=3, reg_lambda=8.0, subsample=0.85, colsample_bytree=0.75` |

---

## 6. Class Imbalance Comparison (`class_weight` vs `SMOTE` Inside CV)
Because Telco churn is moderately imbalanced (`26.54%` positive), we benchmarked unweighted log-loss, class weighting, and `imblearn` SMOTE strictly inside CV folds (`ImbPipeline`):

| Strategy | CV ROC-AUC | CV PR-AUC | Recall @ 0.50 | Precision @ 0.50 | F1 @ 0.50 | CV Brier Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `LogisticRegression (Default)` | `0.8349` | `0.6285` | `0.5157` | `0.6409` | `0.5715` | `0.1397` |
| `LogisticRegression (class_weight='balanced')` | `0.8346` | `0.6273` | `0.7866` | `0.5056` | `0.6155` | `0.1707` |
| `LogisticRegression (SMOTE inside CV)` | `0.8343` | `0.6267` | `0.7833` | `0.5105` | `0.6181` | `0.1695` |
| `XGBoost (Default scale_pos_weight=1)` | **`0.8420`** | **`0.6483`** | `0.5037` | **`0.6571`** | `0.5702` | **`0.1367`** |
| `XGBoost (scale_pos_weight=2.769)` | `0.8417` | `0.6468` | **`0.8047`** | `0.5132` | `0.6267` | `0.1650` |
| `XGBoost (SMOTE inside CV)` | `0.8405` | `0.6418` | `0.7886` | `0.5226` | **`0.6286`** | `0.1608` |

**Decision & Finding:** Neither `SMOTE` nor `scale_pos_weight` improved ranking (`ROC-AUC` and `PR-AUC` dropped slightly), while **both systematically degraded probability calibration** (Brier worsened from `0.1367` to `0.1608–0.1650` due to prior shift). Therefore, the production model retains **true base-rate probabilities (`scale_pos_weight=1`)** and shifts the **decision threshold** via the business cost matrix instead.

---

## 7. Probability Calibration & Reliability
Evaluated via CV Brier score on `X_train` before touching `X_test`:
- **Native Logloss (Uncalibrated XGBoost):** CV Brier = **`0.1366`** (Test Brier = **`0.1375`**) — **Selected**
- **Platt Sigmoid (`CalibratedClassifierCV(method='sigmoid')`):** CV Brier = `0.1382`
- **Isotonic Regression (`CalibratedClassifierCV(method='isotonic')`):** CV Brier = `0.1371`

Because shallow regularized `XGBClassifier` (`max_depth=3`, `reg_lambda=8.0`) directly optimizes binary log-loss (a strictly proper scoring rule), its native probabilities already achieved the best calibration on CV and held-out test (`phase3_calibration_curve.png`).

---

## 8. Cost-Matrix Threshold Optimization & Held-Out Test Performance
Using Kairon's configured business cost matrix (`backend/app/ml_config.py`):
- **Missed Churner (`False Negative`):** `$1,200` average annual revenue loss
- **Wasted Retention Outreach (`False Positive`):** `$150` Customer Success incentive/outreach cost
- Cost ratio `1200 : 150` (`8 : 1`) places the theoretical Bayes-optimal probability cutoff near $150 / (1200 + 150) \approx 0.111$. Grid optimization over OOF probabilities selected **`threshold = 0.09`**.

**Held-Out Test Results (`1,409` accounts, `374` churners) at `threshold = 0.09`:**
- **Confusion Matrix:** `TN = 488`, `FP = 547`, `FN = 20`, `TP = 354`
- **Recall:** `0.9465` (`354 / 374` actual churners caught!)
- **Precision:** `0.3929` | **Accuracy:** `0.5976` | **F1:** `0.5553`
- **Total Business Cost on Test Set:** **`$106,050`** (`$75.27 / account`), compared to **`$236,100`** at the naive `0.50` threshold — saving **`$130,050`** across `1,409` accounts.

---

## 9. Global Permutation Feature Importance (Test Set, ROC-AUC Drop)
| Feature | Display Name | Normalized Share | Mean AUC Drop |
| :--- | :--- | :---: | :---: |
| `contract_type` | Contract Term | **42.13%** | `0.1081` |
| `tenure_months` | Contract Tenure (Months) | **27.72%** | `0.0711` |
| `monthly_charges` | Monthly Charges (MRR) | **25.76%** | `0.0661` |
| `payment_method` | Payment Method | `2.19%` | `0.0056` |
| `has_tech_support` | Dedicated Tech Support | `1.64%` | `0.0042` |
| `feature_adoption_rate` | Service / Feature Adoption Rate | `0.56%` | `0.0014` |

---

## 10. Diagnostic Plots & Limitations
- Saved artifacts in `docs/figures/`: `phase3_calibration_curve.png`, `phase3_pr_and_roc_curves.png`, `phase3_threshold_cost_curve.png`.
- **Known Limitations:**
  1. **Unmapped B2B Telemetry:** 4 SaaS columns in batch CSVs (`support_tickets_90d`, `late_payments_count`, `usage_trend_pct`, `nps_score`) had no equivalent in IBM Telco (`feature_mapping.json`) and are excluded from model training weights until real B2B telemetry is collected.
  2. **High False-Positive Volume at `0.09`:** Catching `94.65%` of churners under an `8:1` cost ratio sends outreach to `547` non-churners on `X_test`. If CS capacity is constrained, operators should filter by highest `revenue_at_risk` or raise `false_positive_cost_usd` in `ml_config.py`.
  3. **Fairness Monitoring Needed:** Segment recall/precision differences across `contract_type` and `payment_method` (Electronic Check correlates with both higher churn and specific billing demographics) should be audited regularly.
