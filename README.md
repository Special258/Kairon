<!-- ===================== ANIMATED HEADER ===================== -->
<div align="center">
 
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:06130e,50:1f6b4a,100:7c3aed&height=230&section=header&text=Kairon&fontSize=76&fontColor=f5ebdd&fontAlignY=36&animation=fadeIn&desc=Customer%20Relationship%20Intelligence%20%26%20Retention%20Platform&descSize=20&descAlignY=58&descAlign=50" alt="Kairon banner" width="100%" />
 
<a href="https://github.com/vadimdemedes/ink">
  <img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=22&duration=3000&pause=900&color=7C3AED&center=true&vCenter=true&width=760&height=50&lines=Predict+churn+inflection+points+90+days+ahead;Isolate+revenue+exposure+per+account;Explain+every+score+with+TreeSHAP;Automate+retention+playbooks;Simulate+interventions+in+the+What-If+Sandbox" alt="Typing animation of Kairon capabilities" />
</a>
 
<br/>
 
[![Live Demo](https://img.shields.io/badge/%F0%9F%9A%80%20Live%20Demo-kairon--sigma.vercel.app-1f6b4a?style=for-the-badge&logo=vercel&logoColor=white)](https://kairon-sigma.vercel.app)
[![ROC-AUC](https://img.shields.io/badge/ROC--AUC-0.8404-7c3aed?style=for-the-badge)](docs/leakage_audit.md)
[![Tests](https://img.shields.io/badge/tests-64%20passing-2ea44f?style=for-the-badge&logo=pytest&logoColor=white)](#-quick-start-local-development)
[![Security](https://img.shields.io/badge/E2EE-AES--256--GCM-06130e?style=for-the-badge&logo=letsencrypt&logoColor=white)](#-core-ml--product-capabilities)
 
<p>
  <img src="https://img.shields.io/badge/Python-3.14-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/XGBoost-EC6B23?style=flat-square" alt="XGBoost" />
  <img src="https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker" />
</p>
 
**[🌐 Open the Live App](https://kairon-sigma.vercel.app)** &nbsp;·&nbsp; **[📖 API Docs](#-quick-start-local-development)** &nbsp;·&nbsp; **[🏗️ Architecture](#-architecture)** &nbsp;·&nbsp; **[🔬 Leakage Audit](docs/leakage_audit.md)**
 
</div>
 
<!-- Optional: record a 10–15s screen capture of the dashboard, save it as docs/figures/demo.gif, then uncomment: -->
<!--
<p align="center">
  <img src="docs/figures/demo.gif" alt="Kairon dashboard demo" width="90%" />
</p>
-->
 
---
 
**Predict customer churn inflection points 90 days ahead, isolate revenue exposure, and automate retention playbooks.**
 
- **Headline Model Performance (Held-Out Test Set):** Calibrated `XGBoost Classifier (Native Logloss)` — **0.8404 ROC-AUC** trained strictly on the public IBM Telco Customer Churn benchmark mapped to Kairon's 12 canonical signals (`ml/data/processed/ibm_telco_mapped.csv`). *(Includes full [Leakage Audit](docs/leakage_audit.md) documenting why the legacy synthetic `0.984` AUC was retired.)*
- **Design & Security:** Glassmorphic Sand Beige, Forest Green, and Electric Purple interface across Page 1 & Page 2; revocable HTTP-only JWT cookies, CSPRNG email OTP, 4-digit PIN, E2EE browser notes (`AES-256-GCM`), and strict per-user SQLite tenant scoping.
 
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
 
- **ML & Analytics:** Python 3.14, Scikit-learn, XGBoost, TreeSHAP (`shap`), `lifelines` (Kaplan-Meier), Pandas, NumPy, Matplotlib, Seaborn, SQLite (WAL + JSON1)
- **Backend API:** FastAPI, Uvicorn, Pydantic v2, PyJWT, HTTPX, Slow/Sliding Rate Limiting & OWASP Headers
- **Frontend UI:** React 19, TypeScript, Vite, Tailwind CSS, TanStack Query, Lucide Icons, WebCrypto AES-256-GCM
- **DevOps & Quality:** Multi-stage `Dockerfile`, `docker-compose.yml`, `render.yaml`, GitHub Actions CI + ML Regression Guard (`.github/workflows/ci.yml`), Analytical SQL ([`sql/`](sql/)), `pytest`
 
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
 
- **Live Deployment:** [`https://kairon-sigma.vercel.app`](https://kairon-sigma.vercel.app)
- **Dashboard (Unified Single Localhost):** `http://localhost:8000/dashboard`
- **Sign-In Portal (Page 1):** `http://localhost:8000/`
- **Interactive API Docs:** `http://localhost:8000/docs`
 
The pytest suite covers the API, prediction pipeline, simulations, rate limiting, and input sanitization.
 
## 🚀 Production Deployment
 
The frontend is live at **[kairon-sigma.vercel.app](https://kairon-sigma.vercel.app)**.
 
See [`docs/guides/DEPLOYMENT.md`](docs/guides/DEPLOYMENT.md) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for single-container Docker builds (`./Dockerfile`), multi-container `docker-compose.yml` with persistent SQLite volumes, and Render Blueprint deployment (`./render.yaml`).
 
---
 
<div align="center">
 
⭐ **If Kairon helped you, consider starring the repo!** ⭐
 
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:7c3aed,50:1f6b4a,100:06130e&height=120&section=footer" alt="footer wave" width="100%" />
 
</div>
 
