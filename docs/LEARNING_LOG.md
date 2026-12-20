# Kairon Learning Log

## Phase 1 — Data Foundation (`2026-12-08`)
- Built strict physical separation between offline ML training data (`ml/data/`) and runtime user portfolio storage (`backend/kairon.db`).
- Ingested the real public IBM Telco Customer Churn dataset (`7,043` rows, `21` columns, `26.54%` churn positive rate) and created `ml/feature_mapping.json` + `ml/src/prepare_telco_data.py` to produce `ml/data/processed/ibm_telco_mapped.csv` without fabricating the 4 unmapped B2B telemetry columns.
- Discovered `11` silent whitespace `' '` entries in raw `TotalCharges` (all corresponding to `tenure == 0` new customers), proving `.isna().sum()` alone misses string-encoded missingness in CSVs.
- Implemented Pydantic v2 contracts (`RawTelcoRow`, `CanonicalTrainingRow`, `BatchScoredInputRow`) in `backend/app/data_contracts.py` and wired batch contract validation directly into `backend/app/predictor.py` while keeping all user-facing UI and HTTP error structures intact.
- Documented provenance, class balance, honest mapping rules, and domain shift limitations in `docs/DATA_CARD.md` and interview Q&A in `docs/learning/01-data-foundation.md`.

## Phase 2 — EDA & Leakage Audit (`2026-12-08`)
- Audited the legacy `0.9840 ROC-AUC` model (`backend/app/data_generator.py` + `model_trainer.py`) and uncovered 5 root causes: (1) deterministic `probabilities > 0.50` linear-logit label generation (`100.0%` hyperplane separability yielding `0.9880 ± 0.0016` 5-fold CV AUC), (2) `churn_probability_latent` oracle column (`AUC = 1.0`) stored inside `dataset.csv`, (3) held-out test set reused for model selection across Logistic Regression/RF/GBDT, (4) unbounded log-odds multipliers labeled as `%` (`377.5%`), and (5) `3,180` colliding `company_name` strings across `3,500` rows.
- Ran leak-free 5-fold Stratified CV on real IBM Telco (`7,043` rows, `26.54%` churn): `DummyClassifier` scored `0.5000 ROC-AUC` (`73.46%` accuracy), whereas `LogisticRegression` scored **`0.8354 ± 0.0111 ROC-AUC`** (`79.13%` accuracy)—a realistic benchmark for real customer churn.
- Measured real segment risk drivers: Month-to-Month (`42.71%`) vs Two-Year (`2.83%`), Electronic Check (`45.29%`) vs Credit Card (`15.24%`), `0–6m` tenure (`52.94%`) vs `49m+` (`9.51%`), and No Tech Support (`31.19%`) vs Active (`15.17%`), plus severe multicollinearity `corr(total_charges, tenure * mrr) = 0.9996`.
- Built reproducible Seaborn/Matplotlib visualizations (`docs/figures/eda_01..05.png`), notebook `ml/notebooks/01_eda.ipynb`, `docs/leakage_audit.md`, and `docs/learning/02-eda-and-leakage-audit.md`.

## Phase 3 — Rigorous Modeling & Cost-Matrix Calibration (`2026-12-08`)
- Built leak-safe `Pipeline` (`ColumnTransformer` strictly inside 5-fold Stratified CV on `X_train = 5,634` rows; locked `X_test = 1,409` rows touched once) via `ml/src/train_rigorous.py` and `backend/app/ml_config.py`.
- Benchmarked 5 candidates with `RandomizedSearchCV`: `DummyClassifier` (`0.5000` CV AUC), `Logistic Regression` (`0.8353`), `Random Forest` (`0.8413`), `Gradient Boosting` (`0.8430`), and winning **`XGBoost Classifier`** (`0.8431 ± 0.0115` CV ROC-AUC, `0.6506` CV PR-AUC, `0.1366` CV Brier).
- Tested `class_weight` / `scale_pos_weight` vs `SMOTE` strictly inside CV (`ImbPipeline`): proved both degrade probability calibration (`Brier 0.1367 -> 0.1608/0.1650`) without improving ranking (`ROC-AUC`), so kept true prior probabilities and shifted decision thresholding instead.
- Compared Native Logloss vs Platt Sigmoid vs Isotonic calibration on CV Brier (`0.1366` vs `0.1382` vs `0.1371`), fixing an initial calibration fallback bug so the pipeline honestly selects `XGBoost Classifier (Native Logloss)` (`Test ROC-AUC = 0.8404 [95% CI: 0.8182–0.8609]`, `PR-AUC = 0.6509 [0.6105–0.6935]`, `Brier = 0.1375 [0.1294–0.1459]`).
- Derived cost-optimal threshold `0.09` strictly from OOF probabilities (`$1,200` FN vs `$150` FP), reducing held-out test cost from `$236,100` (`0.50`) to `$106,050` (`$130,050` net savings, `94.65%` recall) and wrote `docs/MODEL_CARD.md` + `docs/learning/03-rigorous-modeling.md`.

## Phase 4 — Global & Local Explainability (`TreeSHAP`) (`2026-12-08`)
- Built `backend/app/explainability.py` and `ml/src/generate_shap_artifacts.py` using interventional probability-space `TreeExplainer(model_output="probability")` backed by `100` stratified training rows (`backend/models/shap_background.joblib`), with `base_value = 28.07%` and verified Shapley additivity (`max error = 0.000018 pts` across `1,409` test records).
- Recombined `OneHotEncoder` dummy SHAP slices mathematically back into Kairon's 6 canonical features and wired real local SHAP attributions directly into `predict_single`, `simulate_what_if`, and vectorized `predict_batch_df` (`top_drivers`) with fallback safety and zero UI/copy changes.
- Computed global `mean(|SHAP|)` shares (`Contract Term 29.97%`, `Monthly Charges 26.86%`, `Tenure 25.15%`, `Payment Method 11.01%`, `Tech Support 5.35%`, `Adoption 1.67%`), surfaced them optionally on `/api/model/metrics` & `/api/model/diagnostics`, saved 4 SHAP figures to `docs/figures/phase4_shap_*.png`, and documented findings in `docs/learning/04-explainability-shap.md`.

## Feature 1 (Tier 1) — "Explain This Prediction" Per-Account SHAP Panel (`2026-12-08`)
- Added `shap_base_value_pct` to `PredictionResponse` (`backend/app/schemas.py`, `backend/app/predictor.py`, `frontend/src/types/index.ts`).
- Built additive React component `frontend/src/components/dashboard/ShapExplainabilitySection.tsx` using existing semantic tokens and mounted it cleanly inside `AccountDetailDrawer.tsx` without altering any existing copy, layout, CSS, or styles.
- Verified Shapley reconciliation (`Portfolio baseline + Net SHAP shift -> Predicted churn`) and bilateral raises/lowers risk badges cleanly with TypeScript and pytest.

## Feature 2 (Tier 1) — Cost-Based Threshold & ROI Simulator (`2026-12-08`)
- Added empirical held-out evaluation cache (`backend/models/test_eval_cache.npz`), `backend/app/roi_simulator.py`, and authenticated endpoint `POST /api/model/threshold-roi` returning Bayes cutoff (`fp/(fn+fp)`), empirical optimal threshold, recall/precision, savings vs `0.50`, and full cost curve.
- At `$1,200` FN / `$150` FP across `1,409` held-out test records, Bayes theoretical cutoff is `0.111` and empirical minimum is `0.11` (`$103,500` total cost vs `$236,100` at `0.50` -> `56.2%` / `$132,600` savings).
- Built additive `ThresholdRoiSimulatorSection.tsx` with SMB/Mid-Market/Enterprise presets and interactive SVG cost curve mounted below `ScorerSandboxView.tsx`'s What-If view without altering existing copy/design.

## Feature 3 (Tier 1) — Data Quality & Covariate Drift Report on Batch Upload (`2026-12-08`)
- Built `backend/app/drift_detector.py` comparing every uploaded CSV against non-PII `X_train` (`5,634` rows) baseline (`backend/models/training_drift_baseline.json`): raw missingness %, duplicate rows/IDs, IQR & out-of-range outliers, decile PSI, two-sample KS tests, and a plain-language verdict (`Safe to trust` vs `Review first`) with small-sample caveats.
- Attached `data_quality_and_drift` to `POST /api/predict/batch` responses cleanly (`backend/app/predictor.py`) and built additive UI card `BatchDriftReportSection.tsx` inside `BatchUploadView.tsx` above the prediction table without changing any existing design or copy.

## Feature 4 (Tier 1) — Model Transparency & Held-Out Segment Fairness Audit (`2026-12-08`)
- Built `backend/app/model_transparency.py` + `GET /api/model/transparency` exposing verified IBM Telco provenance, excluded telemetry disclosure, 1,000-resample bootstrap 95% CIs, intended/out-of-scope boundaries, and live subgroup fairness metrics across Contract Plan Tier, Spend/Size Proxy, Billing Method, and Tech Support across all `1,409` held-out test records.
- Built additive UI component `ModelTransparencySection.tsx` mounted below `ModelDiagnosticsView.tsx` without modifying any existing UI design, copy, or styling.

## Feature 5 (Tier 2) — Unsupervised Customer Segmentation (K-Means Personas) (`2026-12-08`)
- Built `backend/app/segmentation.py` + `GET /api/portfolio/segmentation` fitting `StandardScaler` + `KMeans(k=4)` strictly on `X_train` (`5,634` rows) with `k=2..6` Silhouette/Elbow benchmark (`k=4`: Silhouette `0.4250`, Inertia `5,963.6`).
- Derived 4 data-driven personas (`High-Spend Uncommitted` `46.4%` ref churn, `Early-Stage Low-Adoption` `39.2%`, `Power Multi-Year Anchors` `9.5%`, `Loyal Low-Spend Core` `2.7%`) with RFM posture and tailored retention playbooks, projected onto signed-in portfolio accounts.
- Built additive UI component `CustomerSegmentationSection.tsx` mounted below the Overview Portfolio Risk Table (`DashboardWorkspace.tsx`, rendered only when accounts exist) without touching existing UI copy or styling.
