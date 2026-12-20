# Kairon Training Dataset Card — IBM Telco Customer Churn

## 1. Overview & Provenance
- **Dataset Name:** IBM Telco Customer Churn
- **Source URL:** `https://raw.githubusercontent.com/IBM/telco-customer-churn-on-icp4d/master/data/Telco-Customer-Churn.csv`
- **License / Terms:** IBM Sample Data / Public Benchmark Dataset (non-proprietary, standard ML portfolio and educational usage)
- **Raw Snapshot Location:** `ml/data/raw/ibm_telco_customer_churn.csv` (`970,457` bytes, `7,043` rows × `21` columns)
- **Canonical Mapped Output:** `ml/data/processed/ibm_telco_mapped.csv` (`7,043` rows × `14` columns)
- **Machine-Readable Mapping Spec:** `ml/feature_mapping.json`

## 2. Separation of Training vs. Portfolio Data
- **Training Data (`/ml/data/`):** Used strictly offline for EDA, leakage auditing, cross-validation, calibration, and offline model evaluation. Never inserted into `backend/kairon.db` and never shown in Page 2 user dashboards.
- **Portfolio Data (`backend/kairon.db`):** Strictly belongs to the signed-in user's uploaded business CSVs and single-account predictions.

## 3. Target Class Balance & Data Hygiene
| Metric | Count / Value | Share / Detail |
| :--- | :--- | :--- |
| **Total Rows** | `7,043` | `0` duplicate `customerID` values |
| **Churned (`Churn = Yes` / `1`)** | `1,869` | `26.54%` (moderate class imbalance ~1:2.77) |
| **Retained (`Churn = No` / `0`)** | `5,174` | `73.46%` |
| **Raw Missing (`NaN`)** | `0` across all 21 columns | True missingness is disguised as whitespace strings |
| **Whitespace Blanks (`TotalCharges == ' '`)** | `11` rows (`0.16%`) | All `11` occur at `tenure == 0` and `Churn == 'No'` (month-0 signups before first cumulative invoice) |

## 4. Feature Dictionary & Honest Canonical Mapping
Every IBM column was mapped via `ml/src/prepare_telco_data.py` under `ml/feature_mapping.json`. Where IBM Telco has **no behavioral equivalent**, Kairon explicitly leaves the mapped column as `NaN` rather than fabricating synthetic signals.

| Kairon Target Column | Status | Raw IBM Source(s) | Exact Rule / Range |
| :--- | :--- | :--- | :--- |
| `customer_id` | Exact | `customerID` | Direct string copy (unique per row) |
| `company_name` | Identifier Placeholder | `customerID` | `'Telco Account {customerID}'` (no B2B company names exist in IBM Telco) |
| `tenure_months` | Exact | `tenure` | Integer `0..72` months |
| `monthly_charges` | Exact | `MonthlyCharges` | Float `$18.25..$118.75` USD |
| `contract_type` | Categorical Map | `Contract` | `'Month-to-month'` → `'Month-to-Month'`, `'One year'` → `'One-Year'`, `'Two year'` → `'Two-Year'` |
| `payment_method` | Categorical Map | `PaymentMethod` | `'Electronic check'` → `'Electronic Check'`, `'Credit card (automatic)'` → `'Credit Card'`, `'Bank transfer (automatic)'` → `'Bank Transfer'`, `'Mailed check'` → `'Manual Invoice'` |
| `has_tech_support` | Categorical Map | `TechSupport` | `'Yes'` → `True`; `'No'` / `'No internet service'` → `False` |
| `feature_adoption_rate` | Derived Proxy | 7 add-on columns (`MultipleLines`, `OnlineSecurity`, `OnlineBackup`, `DeviceProtection`, `TechSupport`, `StreamingTV`, `StreamingMovies`) | `round((count('Yes') / 7) * 100, 1)` (`0.0%..100.0%`) |
| `support_tickets_90d` | **Unmapped (Null)** | *None* | Left `NaN`; IBM Telco does not track support ticket volume |
| `late_payments_count` | **Unmapped (Null)** | *None* | Left `NaN`; IBM Telco does not track late invoice counts |
| `usage_trend_pct` | **Unmapped (Null)** | *None* | Left `NaN`; IBM Telco is cross-sectional with no time-series delta |
| `nps_score` | **Unmapped (Null)** | *None* | Left `NaN`; IBM Telco contains no CSAT/NPS survey score |
| `total_charges` | Exact w/ Coercion | `TotalCharges` | Numeric float; `11` month-0 blank strings coerced cleanly to `NaN` |
| `churn` | Target | `Churn` | `'Yes'` → `1`, `'No'` → `0` |

## 5. Known Limitations & Modeling Implications
1. **Domain Shift (B2C Telco → B2B SaaS):** IBM Telco represents consumer internet/phone subscriptions (`$18.25–$118.75/mo`), whereas enterprise SaaS accounts often carry much higher MRR (`$500–$25,000/mo`), seat-based usage trends, and ticket escalations. Dollar-sensitive thresholds cannot be blindly ported from telco MRR to enterprise SaaS MRR without calibration/scaling.
2. **4 Unmapped B2B Columns:** Any model trained solely on `ibm_telco_mapped.csv` cannot learn real weights for `support_tickets_90d`, `late_payments_count`, `usage_trend_pct`, or `nps_score`. Phase 3 modeling on Telco must either train on the verified available features (`tenure_months`, `monthly_charges`, `total_charges`, `contract_type`, `payment_method`, `has_tech_support`, `feature_adoption_rate`, plus real IBM demographic/internet attributes where appropriate) or clearly state scope boundaries rather than pretending synthetic numbers came from IBM.
3. **Cross-Sectional Bias:** `tenure` and `TotalCharges` are measured at snapshot time; `TotalCharges ≈ MonthlyCharges × tenure` introduces multicollinearity that must be inspected in Phase 2 EDA.
