# Feature 3 Learning Notes — Data Quality & Covariate Drift Report on Batch Upload

## 1. Plain-Language Explanation
A churn model trained on `2024` consumer Telco contracts (`$18.25–$118.75/mo`) will silently produce miscalibrated predictions if an operator uploads B2B enterprise contracts (`$2,500/mo`) or a broken CRM export missing 40% of fields. Without drift detection, silent data bugs look like valid predictions.

Feature 3 runs an automated pre-flight audit on every uploaded CSV and attaches a **Data Quality & Covariate Drift Report**:
- **Raw Data Quality:** Missing cell percentage before normalization, duplicate rows / customer IDs, IQR/range outliers, and which model columns fell back to defaults when headers weren't matched.
- **Population Stability Index (`PSI`) & Two-Sample Kolmogorov-Smirnov (`KS`) Test:** Compares the uploaded cohort against non-PII decile bins and empirical distributions extracted strictly from `X_train` (`5,634` rows).
- **Clear Verdict Badge:** `Safe to trust` vs. `Review first`, naming the exact drivers (e.g., `out-of-range MRR`, `max PSI >= 0.25`, duplicates, or `>15%` missingness) plus a small-sample variance caveat when `n < 20`.

---

## 2. What I Built
- **Drift & Quality Engine ([drift_detector.py](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/drift_detector.py)):** Persists `backend/models/training_drift_baseline.json` from `X_train` (`5,634` rows), calculates raw CSV quality metrics before default imputation, computes decile PSI + `scipy.stats.ks_2samp` per numeric column and categorical PSI per discrete feature, and derives a deterministic verdict.
- **Batch Pipeline Hook ([predictor.py](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/predictor.py), [train_rigorous.py](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/ml/src/train_rigorous.py)):** Appends optional `data_quality_and_drift` to `POST /api/predict/batch` responses cleanly without changing any required fields, and refreshes `training_drift_baseline.json` on retrain.
- **Additive UI Card ([BatchDriftReportSection.tsx](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/frontend/src/components/dashboard/BatchDriftReportSection.tsx), mounted inside [BatchUploadView.tsx](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/frontend/src/components/dashboard/BatchUploadView.tsx)):** Displays 4 data-quality tiles, alias-default warnings, and the per-feature PSI/KS diagnostics table above the scored table.

---

## 3. Alternatives Considered & Why Rejected
- **Measuring missingness AFTER `normalize_and_clean_batch_df()`:** Once defaults/imputation run, missingness looks like `0%`! Measuring raw missingness and blank strings *before* cleanup catches silent broken exports accurately.
- **Storing full `X_train` CSV in `backend/models/`:** Violates data separation and wastes disk/RAM. Storing lightweight decile edges, categorical proportions, and a `500`-row anonymous value sample keeps `training_drift_baseline.json` under ~25 KB.

---

## 4. Pitfalls & Bugs Avoided
- **Zero-Count Division in PSI (`log(a / e)`):** When an uploaded batch lacks a bin or category, naive `a * log(a / e)` divides by zero or produces `NaN`/`inf`. Applying Laplace clipping `eps = 1e-4` and re-normalizing guarantees finite, symmetric PSI calculations.
- **Small-Batch Variance (`n < 20`):** Running PSI or KS on a 3-row quick test upload naturally spikes `PSI >= 0.25` due to discrete binning (`1/3 = 33%` in one decile vs `10%`). Suppressing false `max_psi >= 0.25` review alerts when `n < 20` and surfacing `small_sample_warning` keeps small uploads from falsely alarming users while still catching duplicates, missingness, and out-of-range MRR!

---

## 5. Five Interview Questions & Strong Answers

**Q1: How is Population Stability Index (PSI) calculated, and what cutoffs trigger action?**  
**A:** Split continuous reference features into $B=10$ decile bins on `X_train` ($E_b \approx 0.10$) and bucket incoming batch records into the same fixed edges ($A_b$). $\text{PSI} = \sum_{b=1}^B (A_b - E_b)\ln(A_b / E_b)$ (smoothed with `1e-4`). Standard industry thresholds: `< 0.10` stable, `0.10–0.25` moderate shift (monitor), and `>= 0.25` high covariate shift (review/recalibrate).

**Q2: Why compute BOTH PSI and Kolmogorov-Smirnov (`ks_2samp`) on numeric features?**  
**A:** PSI summarizes multi-bin density shifts into a single additive divergence magnitude aligned with monitoring SLAs, whereas KS measures the maximum vertical gap between two empirical CDFs ($\sup_x |F_{\text{batch}}(x) - F_{\text{train}}(x)|$) without any bin-edge choice—making KS sensitive to narrow spike shifts inside a bin. Note that KS $p$-values over-reject when $N_{\text{ref}}$ is large (`500`) and under-power when $N_{\text{batch}}$ is tiny (`<20`), so magnitude (`ks_statistic` + `PSI`) matters more than raw $p$-value alone.

**Q3: Why flag B2B `$2,400 MRR` cohorts as "Review first" even with clean `0%` missingness?**  
**A:** Tree ensembles (`XGBoost`) cannot extrapolate beyond leaf split boundaries learned in training. Since IBM Telco `monthly_charges` stops at `$118.75`, every `$2,400` B2B invoice falls into the highest leaf bucket identically—causing **covariate domain shift**. Alerting the operator (`Review first`) builds organizational trust rather than hiding out-of-distribution scoring.

**Q4: How do you prevent empty categories or blank strings from crashing drift checks?**  
**A:** Before running statistics, raw strings `"nan"`, `""`, `"null"` are counted cleanly as raw missingness; numeric coercion fills failures safely when scoring; and Laplace clipping (`1e-4`) protects PSI logarithms against zero-frequency bins.

**Q5: Where should the training reference baseline come from—full dataset or `X_train`?**  
**A:** Strictly `X_train` (`5,634` rows) so even monitoring boundaries remain clean of test-set statistics and match the fitted model's exact training support.
