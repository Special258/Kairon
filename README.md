<div align="center">

<img src="docs/figures/banner.svg" alt="Kairon — Customer Relationship Intelligence & Retention Platform" width="100%" />

</div>

---

**Predict customer churn inflection points 90 days ahead, isolate revenue exposure, and automate retention playbooks.**

- **Headline Model Performance (Held-Out Test Set):** Calibrated `XGBoost Classifier (Native Logloss)` — **0.8404 ROC-AUC** trained strictly on the public IBM Telco Customer Churn benchmark mapped to Kairon's 12 canonical signals (`ml/data/processed/ibm_telco_mapped.csv`). *(Includes full [Leakage Audit](docs/leakage_audit.md) documenting why the legacy synthetic `0.984` AUC was retired.)*
- **Design & Security:** Glassmorphic Sand Beige, Forest Green, and Electric Purple interface across Page 1 & Page 2; revocable HTTP-only JWT cookies, CSPRNG email OTP, 4-digit PIN, E2EE browser notes (`AES-256-GCM`), and strict per-user SQLite tenant scoping.
- **Live Deployment:** [kairon-sigma.vercel.app](https://kairon-sigma.vercel.app)

## ✨ Feature Overview

| | Feature | What it does |
| :-: | :--- | :--- |
| 🤖 | **Churn Prediction** | Real-time churn probability from a scikit-learn model |
| 🚦 | **Risk Tiers** | Low, Moderate, High, Critical |
| 🔍 | **Explainable Drivers** | Per-account feature impact (top positive and negative) |
| 💰 | **Financial Exposure** | Annual revenue at risk and estimated CLV |
| 🎯 | **Retention Playbooks** | Prescribed actions with estimated risk reduction |
| 🧪 | **What-If Sandbox** | Simulate contract lock-in, tech support, feature adoption |
| 📊 | **Batch CSV Scoring** | Drag-and-drop cohort scoring with exportable reports |
| 🔒 | **E2EE Reviews** | Notes encrypted in-browser with AES-256-GCM before storage |
| 🛡️ | **Security** | Rate limiting, input sanitization, OWASP headers, CSRF protection |

## 🧠 Core ML & Product Capabilities

<details open>
<summary><b>1. Leak-Safe Calibrated Churn Scoring & TreeSHAP Explainability</b></summary>

- Real-time single scoring (`/api/predict`), What-If intervention sandbox (`/api/simulate`), and CSV batch cohort scoring (`/api/predict/batch`) with exact probability-space TreeSHAP driver reconciliation.
</details>

<details>
<summary><b>2. Data Quality & Covariate Drift Verdict (<code>/api/predict/batch</code>)</b></summary>

- Evaluates missingness, duplicate IDs, out-of-range outliers, and Population Stability Index (PSI) / KS tests against training baselines to issue a `"Safe to trust"` or `"Review first"` verdict.
</details>

<details>
<summary><b>3. Cost-Based Threshold & ROI Simulator (<code>/api/model/threshold-roi</code>)</b></summary>

- Optimizes the decision threshold dynamically from retention offer cost and customer value using Bayesian cost curves.
</details>

<details>
<summary><b>4. Kaplan-Meier Survival Curves & Isolation Forest Early Warnings</b></summary>

- Non-parametric survival horizons with Greenwood 95% confidence bounds (`lifelines`, `/api/portfolio/survival`) paired with multivariate `IsolationForest` early-warning anomaly detection (`/api/portfolio/anomalies`).
</details>

<details>
<summary><b>5. K-Means Customer Personas & Power BI Export Pack</b></summary>

- Silhouette/elbow-validated customer segments (`/api/portfolio/segmentation`) and star-schema CSV export (`/api/portfolio/export-pack`).
</details>

<details>
<summary><b>6. Per-User AI Retention Copilot (<code>/api/ai/copilot</code>)</b></summary>

- Natural-language Q&A + grounded outreach email drafts powered strictly by parameterized read-only SQL scoped to the signed-in user's workspace, TreeSHAP attribution, and prompt-injection filtering.
</details>

<details>
<summary><b>7. New-User-Only Onboarding Tour</b></summary>

- First-time 4-step walkthrough modal persisted via `/api/auth/onboarding/complete` (`onboarding_completed` flag in SQLite).
</details>

---

## 📈 Diagnostic Visualizations

| Held-Out PR & ROC Curves | Cost-Based Threshold Curve | TreeSHAP Feature Beeswarm |
| :---: | :---: | :---: |
| ![PR & ROC Curves](docs/figures/phase3_pr_and_roc_curves.png) | ![Threshold Cost Curve](docs/figures/phase3_threshold_cost_curve.png) | ![SHAP Beeswarm](docs/figures/phase4_shap_beeswarm.png) |

---

## 🧰 Tech Stack

| Layer | Technologies |
| :-: | :--- |
| 🧠<br/>**ML & Analytics** | <img src="docs/figures/stack/python.svg" width="46" height="46" alt="Python 3.14" /> <img src="docs/figures/stack/scikit-learn.svg" width="46" height="46" alt="Scikit-learn" /> <img src="docs/figures/stack/xgboost.svg" width="46" height="46" alt="XGBoost" /> <img src="docs/figures/stack/treeshap.svg" width="46" height="46" alt="TreeSHAP (shap)" /> <img src="docs/figures/stack/lifelines.svg" width="46" height="46" alt="lifelines (Kaplan-Meier)" /> <img src="docs/figures/stack/pandas.svg" width="46" height="46" alt="Pandas" /> <img src="docs/figures/stack/numpy.svg" width="46" height="46" alt="NumPy" /> <img src="docs/figures/stack/matplotlib.svg" width="46" height="46" alt="Matplotlib" /> <img src="docs/figures/stack/seaborn.svg" width="46" height="46" alt="Seaborn" /> <img src="docs/figures/stack/sqlite.svg" width="46" height="46" alt="SQLite (WAL + JSON1)" /> |
| ⚡<br/>**Backend API** | <img src="docs/figures/stack/fastapi.svg" width="46" height="46" alt="FastAPI" /> <img src="docs/figures/stack/uvicorn.svg" width="46" height="46" alt="Uvicorn" /> <img src="docs/figures/stack/pydantic.svg" width="46" height="46" alt="Pydantic v2" /> <img src="docs/figures/stack/pyjwt.svg" width="46" height="46" alt="PyJWT" /> <img src="docs/figures/stack/httpx.svg" width="46" height="46" alt="HTTPX" /> <img src="docs/figures/stack/rate-limiting.svg" width="46" height="46" alt="Slow/Sliding Rate Limiting" /> <img src="docs/figures/stack/owasp.svg" width="46" height="46" alt="OWASP Headers" /> |
| 🎨<br/>**Frontend UI** | <img src="docs/figures/stack/react.svg" width="46" height="46" alt="React 19" /> <img src="docs/figures/stack/typescript.svg" width="46" height="46" alt="TypeScript" /> <img src="docs/figures/stack/vite.svg" width="46" height="46" alt="Vite" /> <img src="docs/figures/stack/tailwindcss.svg" width="46" height="46" alt="Tailwind CSS" /> <img src="docs/figures/stack/tanstack-query.svg" width="46" height="46" alt="TanStack Query" /> <img src="docs/figures/stack/lucide.svg" width="46" height="46" alt="Lucide Icons" /> <img src="docs/figures/stack/webcrypto.svg" width="46" height="46" alt="WebCrypto AES-256-GCM" /> |
| 🚀<br/>**DevOps & Quality** | <img src="docs/figures/stack/docker.svg" width="46" height="46" alt="Multi-stage Dockerfile" /> <img src="docs/figures/stack/docker-compose.svg" width="46" height="46" alt="docker-compose.yml" /> <img src="docs/figures/stack/render.svg" width="46" height="46" alt="render.yaml" /> <img src="docs/figures/stack/github-actions.svg" width="46" height="46" alt="GitHub Actions CI + ML Regression Guard" /> <img src="docs/figures/stack/analytical-sql.svg" width="46" height="46" alt="Analytical SQL" /> <img src="docs/figures/stack/pytest.svg" width="46" height="46" alt="pytest" /> |

## 🏗️ Architecture

```mermaid
flowchart LR
    U([👤 User Browser]) -->|HTTPS + HTTP-only JWT cookie| FE[⚛️ React 19 + Vite UI]
    FE -->|AES-256-GCM encrypted notes| FE
    FE -->|REST /api/*| API[⚡ FastAPI + Uvicorn]

    subgraph Backend [Backend Services]
        API --> SEC[🛡️ Rate Limit · CSRF · OWASP Headers]
        API --> ML[🤖 Calibrated XGBoost + TreeSHAP]
        API --> AN[📊 Survival · IsolationForest · K-Means]
        API --> CP[💬 AI Retention Copilot]
        ML --> DB[(🗄️ SQLite WAL + JSON1)]
        AN --> DB
        CP -->|read-only parameterized SQL| DB
    end

    classDef ui fill:#f5ebdd,stroke:#1f6b4a,color:#06130e;
    classDef api fill:#1f6b4a,stroke:#06130e,color:#ffffff;
    classDef ml fill:#7c3aed,stroke:#4c1d95,color:#ffffff;
    class U,FE ui;
    class API,SEC api;
    class ML,AN,CP,DB ml;
```

For the full design write-up, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## ⚡ Quick Start (Local Development)

```bash
# 1. Start both FastAPI (port 8000) and Vite React HMR (port 5173)
npm run dev

# 2. Build frontend production bundle and sync static build
npm run build

# 3. Run full automated test suite (64 tests)
npm test
```

- **Dashboard (Unified Single Localhost):** `http://localhost:8000/dashboard`
- **Sign-In Portal (Page 1):** `http://localhost:8000/`
- **Interactive API Docs:** `http://localhost:8000/docs`

The pytest suite covers the API, prediction pipeline, simulations, rate limiting, and input sanitization.

## 🚀 Production Deployment

The app is live at **[kairon-sigma.vercel.app](https://kairon-sigma.vercel.app)**.

See [`docs/guides/DEPLOYMENT.md`](docs/guides/DEPLOYMENT.md) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for single-container Docker builds (`./Dockerfile`), multi-container `docker-compose.yml` with persistent SQLite volumes, and Render Blueprint deployment (`./render.yaml`).
