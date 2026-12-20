# Phase 4 Learning Notes — Global & Local Explainability (`TreeSHAP` + Permutation Importance)

## 1. Plain-Language Explanation
Previously, Kairon calculated "Key Impact Drivers" (`top_drivers`) using hand-written `if/else` heuristics (for example, always adding `+24.5` for Month-to-Month regardless of tenure or MRR). That meant the explanation **did not come from the trained ML model**.

In Phase 4, I replaced those heuristic attribution scores with **exact interventional `TreeSHAP`** computed directly from our trained XGBoost `Pipeline`:
- Every prediction starts from the population expected churn probability (`E[f(X)] = 28.07%`).
- For each customer, Shapley game theory distributes the exact difference `predicted_prob - 28.07%` fairly across the 6 canonical features (`contract_type`, `monthly_charges`, `tenure_months`, `payment_method`, `has_tech_support`, `feature_adoption_rate`) in **percentage points (`pts`)**.
- Because our `ColumnTransformer` turns categorical variables (`contract_type`, `payment_method`, `has_tech_support`) into multiple one-hot dummy columns, **Shapley additivity** guarantees that summing the SHAP values of a feature's one-hot columns yields the exact net contribution of that single canonical feature.

---

## 2. What I Built
- Created [`backend/app/explainability.py`](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/explainability.py):
  - `unwrap_pipeline_components` & `compute_feature_group_slices`: deterministically maps `num__` and `cat__` (nested inside `Pipeline -> OneHotEncoder`) indices back to canonical raw features.
  - `aggregate_shap_by_canonical_feature`: sums one-hot dummy SHAP values and scales by `100.0` into percentage-point impacts (`pts`).
  - `compute_single_shap_impacts`: returns sorted `FeatureImpact` objects for `POST /api/predict` and `POST /api/simulate` (existing UI displays them automatically via `top_drivers`, ZERO layout or copy edits).
  - `compute_batch_shap_top_drivers`: computes local TreeSHAP drivers for an entire uploaded CSV in **one vectorized matrix pass**.
- Created [`ml/src/generate_shap_artifacts.py`](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/ml/src/generate_shap_artifacts.py):
  - Persists a stratified 100-row transformed training background (`backend/models/shap_background.joblib`) for interventional `TreeExplainer(model_output="probability")`.
  - Verified Shapley additivity mathematically across all `1,409` held-out test records (`max error = 0.000018 pts`).
  - Saved 4 diagnostic plots into `docs/figures/`:
    - `phase4_shap_global_bar.png` (Global TreeSHAP vs Permutation Importance)
    - `phase4_shap_beeswarm.png` (Beeswarm summary across transformed features)
    - `phase4_shap_waterfall_high_risk.png` (High-risk test account explanation)
    - `phase4_shap_waterfall_retained.png` (Low-risk retained account explanation)
  - Updated `backend/models/metadata.json` and `ModelMetrics` schema (`global_shap_importances`, `shap_base_value_pct`).

---

## 3. Global Results: TreeSHAP vs Permutation Importance
| Feature | TreeSHAP Mean `\|SHAP\|` (pts) | TreeSHAP Share | Permutation ROC-AUC Share |
| :--- | :---: | :---: | :---: |
| **Contract Term** (`contract_type`) | `10.224 pts` | `29.97%` | `42.13%` |
| **Monthly Charges** (`monthly_charges`) | `9.162 pts` | `26.86%` | `25.76%` |
| **Contract Tenure** (`tenure_months`) | `8.579 pts` | `25.15%` | `27.72%` |
| **Payment Method** (`payment_method`) | `3.755 pts` | `11.01%` | `2.19%` |
| **Dedicated Tech Support** (`has_tech_support`) | `1.825 pts` | `5.35%` | `1.64%` |
| **Feature Adoption** (`feature_adoption_rate`) | `0.569 pts` | `1.67%` | `0.56%` |

Notice how both methods agree on the top 3 (`contract_type`, `monthly_charges`, `tenure_months`) and bottom 3 (`payment_method`, `has_tech_support`, `feature_adoption_rate`), while TreeSHAP captures meaningful individual probability shifts from `payment_method` (`11.01%`) and `has_tech_support` (`5.35%`) that permutation ROC-AUC downweights when features correlate.

---

## 4. Alternatives Considered & Pitfalls
- **Tree-path-dependent SHAP in log-odds (`model_output="raw"`):** Raw margin/log-odds units (`+1.42 logits`) are unintuitive for Customer Success users and do NOT match Kairon's existing `+X.X pts` UI badge. Choosing **interventional `TreeExplainer(..., model_output="probability")`** outputs additive probability percentage points directly!
- **Computing SHAP against `OneHotEncoder` without grouping:** Would fragment `Contract Term` across 3 separate driver rows (`Month-to-Month`, `One-Year`, `Two-Year`), cluttering the 4–5 card driver slot and failing to reconcile per-column responsibility cleanly. Aggregating across OHE slices solves this cleanly.
- **Inspecting nested `ColumnTransformer` pipelines:** In scikit-learn, `'cat'` inside `ColumnTransformer` was a `Pipeline([SimpleImputer, OneHotEncoder])`, so `ohe.categories_` sits on `cat_step.named_steps["ohe"]`, not directly on `cat_step`.

---

## 5. Five Interview Questions & Strong Answers

**Q1: Why is `interventional` TreeSHAP (`model_output="probability"`) preferred over `tree_path_dependent` for business dashboards?**  
**A:** XGBoost defaults to outputting raw log-odds (margins), where Shapley values do not map linearly to probability changes—a `+0.5` log-odds shift changes a `50%` risk customer by `+12.2 pts` but changes a `5%` customer by only `+3.0 pts`. With a stratified 100-row background dataset (`feature_perturbation="interventional"`, `model_output="probability"`), `TreeExplainer` integrates expectations directly in probability space so `28.07% + sum(SHAP_i) = predicted_probability` to `1.8e-5 pts` across `1,409` test accounts.

**Q2: How do you recombine One-Hot Encoded SHAP values back into original categorical features?**  
**A:** Because Shapley values satisfy exact **efficiency/additivity** ($\sum_k \phi_k = f(x) - E[f(X)]$), the grouped Shapley impact of categorical feature $C$ (e.g. `contract_type` across `Month-to-Month`, `One-Year`, `Two-Year`) is simply the sum $\sum_{k \in \text{OHE}(C)} \phi_k$. Even for categories *not* active (`One-Year=0, Two-Year=0`), comparing against background distributions gives credit/blame for **missing** retention protections too, and the grouped sum still adds up identically to the model prediction!

**Q3: Why did Permutation Importance rank `payment_method` at `2.19%` while TreeSHAP gave it `11.01%`?**  
**A:** Permutation importance breaks covariance by shuffling one column at a time and measures **global ROC-AUC drop** on `X_test`. When `Electronic Check` correlates with `Month-to-Month` and short `tenure_months`, the tree already partially infers high risk from tenure/contract, so rank ordering (`ROC-AUC`) drops modestly (`2.19%`). TreeSHAP evaluates subsets *without* those other features in coalition averages, revealing `payment_method` moves predicted probability by `±3.76 pts` on average. Using both together differentiates *predictive unique rank lift* from *average coalition probability shift*.

**Q4: What is a limitation of `interventional` SHAP when features are strongly correlated?**  
**A:** Interventional SHAP breaks correlations when sampling marginals from background rows (potentially forming unlikely combinations like `tenure=2m` + `Two-Year` + `$20/mo`), whereas conditional/path-dependent SHAP stays strictly on the data manifold but spreads attribution onto proxy features. That is why documenting background sampling (`100` stratified training rows) and cross-checking against permutation importance is essential.

**Q5: How did you keep batch CSV scoring fast when running SHAP on every row?**  
**A:** Instead of calling `explainer.shap_values()` in a Python `for` loop per customer (which repeatedly enters C++ / Python overhead), `compute_batch_shap_top_drivers()` transforms the entire batch once and executes a single vectorized `explainer.shap_values(X_batch_trans)` call over a `100`-row background sample, computing exact local SHAP drivers for an entire CSV cohort in milliseconds.
