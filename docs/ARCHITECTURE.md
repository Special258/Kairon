# Kairon — System Architecture & Machine Learning Pipeline

## High-Level Topology

```
                        +-----------------------------+
                        |   Browser (React 19 + TS)   |
                        |  Page 1 Auth / Page 2 Studio|
                        |   WebCrypto AES-256 Notes   |
                        +--------------+--------------+
                                       | HTTP-Only JWT + CSRF
                                       v
+-------------------------------------------------------------------------+
|                       FastAPI Application (Uvicorn)                     |
|  Security Middleware: HSTS, CSP, X-Frame-Options: DENY, Sliding Rate    |
+----+--------------+---------------+----------------+---------------+----+
     |              |               |                |               |
     v              v               v                v               v
+---------+  +------------+  +--------------+  +-----------+  +-----------+
| Auth &  |  | XGBoost +  |  | Survival &   |  |  Drift &  |  |    AI     |
|   OTP   |  | TreeSHAP   |  | Anomaly ML   |  | Segmentn  |  | Retention |
| Service |  | Predictor  |  |              |  |           |  |  Copilot  |
+----+----+  +-----+------+  +------+-------+  +-----+-----+  +-----+-----+
     |             |                |                |              |
     |        +----+----------------+----------------+--------------+
     |        |
     v        v
+-----------------------------------+    +--------------------------------+
|     SQLite Database (WAL Mode)    |    |     ML Artifacts (joblib)      |
| - users (onboarding_completed)    |    | - best_model.joblib (XGBoost)  |
| - accounts (owner_email scoped)   |    | - preprocessor.joblib          |
| - workflows, review_notes, otp    |    | - kaplan_meier_survival.joblib |
+-----------------------------------+    | - isolation_forest_anomaly     |
                                         | - kmeans_segments.joblib       |
                                         | - shap_background.joblib       |
                                         +--------------------------------+
```

## Multi-Tenant Data Isolation & Security Model

1. **Authentication:** Password + 4-digit security PIN (`PBKDF2-HMAC-SHA256`), CSPRNG 6-digit email OTP (`HMAC-SHA256`), revocable `HS256` JWT stored in `HttpOnly`, `SameSite=Lax` cookies (`COOKIE_SECURE=true` in HTTPS production).
2. **Per-User Portfolio Scoping:** Every `accounts` row in SQLite carries `owner_email` with composite tenant IDs (`f"{owner_email}:{customer_id}"`). All portfolio reads, batch uploads, deletions, Power BI exports, K-Means assignments, Isolation Forest anomaly checks, and AI Copilot SQL queries filter strictly by `lower(owner_email) = lower(?)`.
3. **AI Copilot Safety:** Read-only parameterized SQL tools, untrusted CSV cell sanitization, prompt-injection rule guards (`_INJECTION_RE`), and deterministic missing-data refusal (`refused: true`).

## ML Lifecycle & Separation of Training vs Portfolio Data

- **Training Data (`ml/data/processed/ibm_telco_mapped.csv`):** Strictly isolated from runtime `accounts` tables (`SEED_DEMO_USER=false`, zero sample rows pre-loaded).
- **Modeling (`ml/src/train_rigorous.py`):** Leak-safe `ColumnTransformer` fitted exclusively inside Stratified 5-Fold CV (`XGBoost Classifier`, held-out `ROC-AUC: 0.8404`, Brier-calibrated probabilities, cost-matrix threshold tuning).
- **Explainability & Survival (`backend/app/predictor.py`, `survival_forecast.py`, `anomaly_detector.py`):** Exact probability-space TreeSHAP drivers, `lifelines` Kaplan-Meier curves with Greenwood 95% confidence bounds, and `IsolationForest` early-warning behavioral flags.
