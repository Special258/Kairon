<div align="center">

<img src="https://img.shields.io/badge/KAIRON-Customer_Relationship_Intelligence_%26_Retention_Platform-1F6B4A?style=for-the-badge&labelColor=06130e&labelColor=06130e" alt="Kairon — Customer Relationship Intelligence &amp; Retention Platform" />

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
| 🧠<br/>**ML & Analytics** | ![Python_3.14](https://img.shields.io/badge/Python_3.14-3776AB?style=for-the-badge&logo=python&logoColor=white) ![Scikit--learn](https://img.shields.io/badge/Scikit--learn-F7931E?style=for-the-badge&logo=scikitlearn&logoColor=white) ![XGBoost](https://img.shields.io/badge/XGBoost-EC6B23?style=for-the-badge) ![TreeSHAP](https://img.shields.io/badge/TreeSHAP-7C3AED?style=for-the-badge) ![lifelines](https://img.shields.io/badge/lifelines-1F6B4A?style=for-the-badge) ![Pandas](https://img.shields.io/badge/Pandas-150458?style=for-the-badge&logo=pandas&logoColor=white) ![NumPy](https://img.shields.io/badge/NumPy-013243?style=for-the-badge&logo=numpy&logoColor=white) ![Matplotlib](https://img.shields.io/badge/Matplotlib-11557C?style=for-the-badge) ![Seaborn](https://img.shields.io/badge/Seaborn-4C8CBF?style=for-the-badge) ![SQLite_WAL_%2B_JSON1](https://img.shields.io/badge/SQLite_WAL_%2B_JSON1-003B57?style=for-the-badge&logo=sqlite&logoColor=white) |
| ⚡<br/>**Backend API** | ![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white) ![Uvicorn](https://img.shields.io/badge/Uvicorn-2F2F2F?style=for-the-badge) ![Pydantic_v2](https://img.shields.io/badge/Pydantic_v2-E92063?style=for-the-badge&logo=pydantic&logoColor=white) ![PyJWT](https://img.shields.io/badge/PyJWT-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white) ![HTTPX](https://img.shields.io/badge/HTTPX-0B7285?style=for-the-badge) ![Rate_Limiting](https://img.shields.io/badge/Rate_Limiting-B91C1C?style=for-the-badge) ![OWASP_Headers](https://img.shields.io/badge/OWASP_Headers-000000?style=for-the-badge&logo=owasp&logoColor=white) |
| 🎨<br/>**Frontend UI** | ![React_19](https://img.shields.io/badge/React_19-61DAFB?style=for-the-badge&logo=react&logoColor=black) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white) ![Tailwind_CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white) ![TanStack_Query](https://img.shields.io/badge/TanStack_Query-FF4154?style=for-the-badge&logo=reactquery&logoColor=white) ![Lucide](https://img.shields.io/badge/Lucide-F56565?style=for-the-badge&logo=lucide&logoColor=white) ![WebCrypto_AES--256--GCM](https://img.shields.io/badge/WebCrypto_AES--256--GCM-1F6B4A?style=for-the-badge&logo=letsencrypt&logoColor=white) |
| 🚀<br/>**DevOps & Quality** | ![Dockerfile](https://img.shields.io/badge/Dockerfile-2496ED?style=for-the-badge&logo=docker&logoColor=white) ![docker--compose](https://img.shields.io/badge/docker--compose-2496ED?style=for-the-badge&logo=docker&logoColor=white) ![render.yaml](https://img.shields.io/badge/render.yaml-46E3B7?style=for-the-badge&logo=render&logoColor=black) ![CI_%2B_ML_Regression_Guard](https://img.shields.io/badge/CI_%2B_ML_Regression_Guard-2088FF?style=for-the-badge&logo=githubactions&logoColor=white) ![Analytical_SQL](https://img.shields.io/badge/Analytical_SQL-4479A1?style=for-the-badge&logo=postgresql&logoColor=white) ![pytest](https://img.shields.io/badge/pytest-0A9EDC?style=for-the-badge&logo=pytest&logoColor=white) |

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
