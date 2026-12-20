# Step 01 — Data Foundation & Schema Contracts

## 1. What We Did & Why
1. **Strict Separation of Training Data vs. Portfolio Data:**
   - Placed the raw (`ml/data/raw/ibm_telco_customer_churn.csv`) and mapped (`ml/data/processed/ibm_telco_mapped.csv`) training datasets inside `/ml/data/`, completely isolated from runtime SQLite portfolio tables (`backend/kairon.db`).
   - *Why:* Mixing benchmark training records into a user's workspace creates fake business accounts, misleads product analytics, and risks accidental data leakage between evaluation splits and production telemetry.
2. **Adopted a Real Public Dataset (IBM Telco Customer Churn) with Honest Feature Mapping:**
   - Replaced synthetic reliance for training/benchmarking with 7,043 real subscriber records (`1,869` churned / `26.54%` positive rate, `5,174` retained / `73.46%`) mapped via `ml/feature_mapping.json` and `ml/src/prepare_telco_data.py`.
   - *Why:* Real datasets expose authentic messy artifacts (such as `11` silent whitespace `' '` strings in `TotalCharges` for month-0 customers) and force honest feature engineering instead of circular high-AUC synthetic logit data.
   - Where IBM Telco lacked an equivalent column (`support_tickets_90d`, `late_payments_count`, `usage_trend_pct`, `nps_score`), we left them explicitly `NaN` rather than inventing random or target-correlated values.
3. **Enforced Pydantic v2 Schema Validation (`backend/app/data_contracts.py`):**
   - Added typed Pydantic contracts (`RawTelcoRow`, `CanonicalTrainingRow`, `BatchScoredInputRow`) validating raw Telco ingestion, processed training outputs, and normalized user CSV batches right before ML scoring (`backend/app/predictor.py`), while leaving existing API HTTP error formatting untouched.

## 2. Alternatives Rejected
- **Synthesizing fake values for missing B2B columns:** Rejected because injecting target-correlated noise artificially inflates CV metrics and teaches meaningless rules.
- **Dropping rows with blank `TotalCharges` silently or coercing before inspection:** Rejected; inspecting why they occurred revealed all 11 rows are valid `tenure == 0` subscribers (`Churn == 'No'`). Simply dropping them without analysis hides a real business boundary condition (day-0 billing).
- **Keeping sample rows inside `backend/kairon.db` or UI presets:** Rejected because runtime portfolio dashboards must reflect strictly the signed-in user's own uploaded business CSV data.

## 3. Common Pitfalls Caught
- **Silent whitespace strings in CSV numeric columns:** `pandas.read_csv()` reported `0` nulls across all 21 IBM columns even though `TotalCharges` was `object` dtype because of `' '` in 11 rows. Always check both `.isna().sum()` and `dtype` / stripped empty strings.
- **Target class imbalance assumption:** `26.54%` churn means accuracy alone is deceptive (a dummy always-predict-retained classifier already hits `73.46%` accuracy).

## 4. Interview Questions & Answers

1. **Q: Why did you separate `/ml/data/` from `backend/kairon.db` instead of storing training samples in the app's SQLite database?**
   *A:* Training datasets are offline modeling artifacts governed by reproducibility and split boundaries, whereas the SQLite `accounts` table holds multi-user or single-tenant runtime predictions. Separating them guarantees training rows never leak into user KPIs and makes batch CSV analytics cleanly multi-tenant.

2. **Q: How did you handle missing or mismatched columns when mapping IBM Telco to Kairon's 12 canonical features?**
   *A:* Seven features mapped directly or via deterministic category/bundle proxies (`tenure_months`, `monthly_charges`, `contract_type`, `payment_method`, `has_tech_support`, `customer_id`, `feature_adoption_rate` from 7 real add-on columns). For the 4 B2B signals with zero equivalent (`support_tickets_90d`, `late_payments_count`, `usage_trend_pct`, `nps_score`), I preserved them as explicit nulls (`NaN`) in `ml/data/processed/ibm_telco_mapped.csv` and documented the domain gap in `docs/DATA_CARD.md` rather than fabricating synthetic proxies.

3. **Q: What subtle data-quality issue exists in `TotalCharges` in IBM Telco Customer Churn, and how should a pipeline handle it?**
   *A:* `df.isna().sum()` reports zero nulls, yet 11 rows contain whitespace `' '` in `TotalCharges`, forcing the column to `object` dtype. Every one of those 11 rows has `tenure == 0` and `Churn == 'No'` (new subscribers pre-first invoice). Dropping or imputing (`0.0` or median inside a CV `SimpleImputer`) must be done explicitly *inside* the scikit-learn Pipeline fit step rather than globally before train/test splitting.

4. **Q: Why add Pydantic validation in `predict_batch_df` if FastAPI already validates HTTP JSON payloads via `CustomerProfile`?**
   *A:* FastAPI validates JSON endpoints via `CustomerProfile`, but CSV file uploads bypass Pydantic JSON parsing and go straight through `pandas.read_csv()`. Adding `BatchScoredInputRow` (`validate_dataframe_with_model`) ensures batch DataFrames enforce the exact same bounds (`monthly_charges >= 0`, `feature_adoption_rate` in `[0, 100]`, allowed contract/payment enums) before touching the ML model.

5. **Q: With 26.54% positive churn in IBM Telco, why is raw Accuracy a misleading baseline metric?**
   *A:* A trivial `DummyClassifier(strategy="most_frequent")` predicts `0` for every customer and scores `73.46%` accuracy while catching `0%` of churners (`Recall = 0`). For churn, ROC-AUC, PR-AUC, Recall on the minority class, and probability calibration (Brier score) matter far more than raw accuracy.
