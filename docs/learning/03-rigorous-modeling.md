# Phase 3 Learning Notes — Rigorous Modeling, Calibration & Cost-Optimal Thresholds

## 1. Plain-Language Explanation
Building a serious ML model is NOT "fit 3 algorithms on a train/test split and pick the highest accuracy." That beginner loop fails in production for four reasons:
1. **Leakage:** Fitting `StandardScaler` before cross-validation leaks validation mean/variance into training folds. Putting `ColumnTransformer` inside an `sklearn.pipeline.Pipeline` guarantees zero leakage.
2. **Threshold blindness:** Churn datasets are imbalanced (`26.54%` churn). A default cutoff of `0.50` misses half of your churners! In retention, losing an account (`$1,200`) costs 8× more than offering a discount/CSM touchpoint (`$150`). So you separate **probability estimation** (well-calibrated probabilities) from **decision making** (choosing the threshold that minimizes expected dollar loss).
3. **Oversampling myth (SMOTE):** Resampling tricks like SMOTE boost recall at `0.50` ONLY by distorting the predicted probabilities upward (base-rate shift), ruining Brier score without actually improving ranking (`ROC-AUC`/`PR-AUC`).
4. **Uncertainty:** A single metric like `0.8404` on `1,409` test rows hides sampling noise. Bootstrap confidence intervals quantify stability honestly (`95% CI: 0.8182 – 0.8609`).

---

## 2. What I Built
- Created [`backend/app/ml_config.py`](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/ml_config.py) to centralize the business cost matrix (`$1,200` FN, `$150` FP), cost computation, threshold search, and the 6 strictly real IBM Telco training features.
- Created [`ml/src/train_rigorous.py`](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/ml/src/train_rigorous.py):
  - Single 80/20 stratified hold-out (`X_train=5,634`, `X_test=1,409`), keeping `X_test` untouched until final evaluation.
  - Benchmarked `DummyClassifier` (`0.5000` AUC), `LogisticRegression` (`0.8353`), `RandomForest` (`0.8413`), `GradientBoosting` (`0.8430`), and `XGBoost` (`0.8431 ± 0.0115`) inside 5-fold Stratified CV with `RandomizedSearchCV`.
  - Benchmarked `class_weight` / `scale_pos_weight` vs `imblearn` `SMOTE` strictly inside CV folds (`ImbPipeline`).
  - Compared native log-loss (`Brier=0.1366`), Platt sigmoid (`0.1382`), and Isotonic regression (`0.1371`) by CV Brier score — selecting `XGBoost Classifier (Native Logloss)` honestly without forcing unnecessary wrapping.
  - Optimized threshold on CV out-of-fold probabilities (`threshold = 0.09`), achieving **`$130,050` cost reduction** on the held-out test set (`$106,050` vs `$236,100` at `0.50`) and catching **`94.65%`** of churning customers (`354/374`).
  - Computed 1,000-resample bootstrap 95% CIs (`roc_auc`, `pr_auc`, `f1_score`, `brier_score`) and generated diagnostic charts in `docs/figures/phase3_*.png`.
- Updated [`backend/app/predictor.py`](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/predictor.py), [`backend/app/schemas.py`](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/schemas.py), [`backend/app/model_trainer.py`](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/model_trainer.py), and [`backend/app/main.py`](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/main.py) cleanly with zero changes to frontend design/copy.

---

## 3. Alternatives Considered & Why Rejected
- **Forcing SMOTE before XGBoost:** Tested inside CV (`XGBoost + SMOTE`); `ROC-AUC` dropped (`0.8420 -> 0.8405`), `PR-AUC` dropped (`0.6483 -> 0.6418`), and calibration deteriorated sharply (`Brier 0.1367 -> 0.1608`). Rejected in favor of threshold optimization on calibrated native probabilities.
- **Unconditionally wrapping with Platt Sigmoid (`CalibratedClassifierCV`):** Our first run accidentally forced sigmoid even though native XGBoost log-loss beat both sigmoid and isotonic on CV Brier (`0.1366` vs `0.1382` vs `0.1371`). Fixed selection logic so calibration is earned empirically.
- **Tuning decision threshold on `X_test`:** Would leak the test set into an operational hyperparameter! Optimized `0.09` strictly on `X_train` OOF probabilities.

---

## 4. Pitfalls & Bugs Caught
- **Calibration Fallback Bug:** My first draft fell through `else` to `sigmoid` when uncalibrated beat both wrappers (`test_brier=0.1384` instead of `0.1375`). Caught via CV diagnostics inspection and fixed to select `"uncalibrated"` when native log-loss wins CV Brier.
- **Threshold vs Legacy Pipeline Separation:** `predictor.py` previously called `preprocessor.transform(10_cols)` before `model.predict_proba()`. Adding `pipeline_mode == "raw_df"` and `reset_artifact_cache()` ensured both single scoring and batch CSV uploads pass clean DataFrames directly through the serialized `Pipeline` while remaining unit-mock compatible.

---

## 5. Five Interview Questions & Strong Answers

**Q1: Why did SMOTE make your XGBoost calibration worse (`Brier 0.1367 -> 0.1608`) while raising recall at `0.50`?**  
**A:** SMOTE synthetically oversamples minority examples inside training folds so the model sees ~50% churn instead of the true `26.54%` prior. That shifts predicted log-odds upward uniformly—the exact mathematical equivalent of lowering a probability threshold—without adding new information to separate churners from loyal customers (`ROC-AUC` actually slipped `0.8420 -> 0.8405`). Because downstream financial metrics (`revenue_at_risk = ARR * P(churn)`) rely on true probabilities, distorting base rates with SMOTE introduces systematic over-prediction bias. Tuning the classification threshold directly against our cost matrix preserves calibrated probabilities while capturing `94.65%` recall.

**Q2: How did you derive a `0.09` decision threshold without tuning on the test set?**  
**A:** First, I defined the asymmetric business cost matrix (`FN = $1,200`, `FP = $150`). Mathematically, intervening is profitable whenever $P(\text{churn}) \cdot 1200 > (1 - P(\text{churn})) \cdot 150$, which implies a theoretical Bayes cutoff of $150 / 1350 \approx 0.111$. Second, I ran a grid search (`0.05` to `0.90`) strictly on 5-fold CV **out-of-fold** predictions of `X_train` (never touching `X_test`), landing on `0.09`. When finally evaluated on the untouched `1,409`-row hold-out set, that threshold lowered cost from `$236,100` (at `0.50`) to `$106,050`.

**Q3: Why keep an uncalibrated XGBoost model instead of wrapping it with `CalibratedClassifierCV`?**  
**A:** Unlike SVMs or max-margin classifiers (or Random Forests whose votes cluster away from `0` and `1`), gradient-boosted trees trained with `binary:logistic` optimize log-loss directly—a strictly proper scoring rule whose population minimizer is the true conditional probability. In 5-fold CV on `X_train`, native regularized XGBoost (`max_depth=3, reg_lambda=8.0`) scored `Brier = 0.1366`, beating Platt sigmoid (`0.1382`, whose 2-parameter logistic squashing slightly mismatched XGBoost's tails) and isotonic (`0.1371`, which slightly overfits bin steps on 5,634 rows). Calibration must be empirically validated, never blindly applied.

**Q4: Explain why Accuracy dropped to `59.76%` at threshold `0.09` and why that is STILL a better business outcome than `79%` accuracy at `0.50`.**  
**A:** Accuracy treats a missed `$1,200` churner and a `$150` outreach campaign equally. At `0.50`, predicting fewer positives keeps accuracy higher (`~79%`) while letting roughly half of all churners leave unchallenged (`FN` costs dominate). At `0.09`, catching `354 / 374` (`94.65%`) churners creates `547` false positives (`$82,050`) in exchange for preventing `~354` churn losses and suffering only `20` missed churners (`$24,000`), slashing net expected cost by **`$130,050`** on `1,409` accounts.

**Q5: How do you prevent subtle data leakage when comparing 5 models with `RandomizedSearchCV`?**  
**A:** Two boundaries protect against leakage: (1) all preprocessing (`StandardScaler` + `OneHotEncoder`) sits inside an `sklearn` `Pipeline` so fold statistics are learned exclusively from the 4 training folds of each CV split, never the held-out fold; and (2) `X_test` (`20%` stratified) was quarantined at line 1 and evaluated **once** after all hyperparameter selection, resampling checks, calibration choice, and cost-threshold selection finished on `X_train`.
