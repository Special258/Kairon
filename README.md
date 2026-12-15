<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0F172A,50:2563EB,100:06B6D4&height=200&section=header&text=KAIRON&fontSize=70&fontColor=ffffff&fontAlignY=38&desc=Customer%20Relationship%20Intelligence&descSize=18&descAlignY=60&animation=fadeIn" width="100%" alt="Kairon header"/>

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=18&pause=1000&color=06B6D4&center=true&vCenter=true&width=650&lines=Predict+churn+before+it+happens;Understand+the+risk+drivers;Quantify+revenue+at+risk;Act+with+retention+playbooks;See+the+Signal.+Keep+the+Relationship." alt="Typing animation"/>

<br/><br/>

[![Release](https://img.shields.io/badge/Release-v1.0.0-2563EB?style=for-the-badge)](https://github.com/Special258/Kairon)
[![License](https://img.shields.io/badge/License-MIT-22C55E?style=for-the-badge)](LICENSE)
[![Tests](https://img.shields.io/badge/Tests-20%20passing-22C55E?style=for-the-badge&logo=pytest&logoColor=white)](#-testing)

</div>

<img src="https://capsule-render.vercel.app/api?type=rect&color=0:0F172A,50:2563EB,100:06B6D4&height=3&section=header" width="100%" alt="divider"/>

## 🧠 About

**Kairon** is a customer retention decision platform. It predicts churn risk, explains the drivers, estimates the revenue at stake, and recommends retention actions, so customer success and revenue teams can act early.

```text
Customer Signals → Churn Prediction → Risk Drivers → Risk Tier
                → Revenue at Risk & CLV → Retention Playbooks → E2EE Team Reviews
```

## ✨ Features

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

## 🛠️ Tech Stack

<div align="center">

**Frontend**<br/>
<img src="https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React"/>
<img src="https://img.shields.io/badge/TypeScript_5.5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript"/>
<img src="https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite"/>
<img src="https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS"/>

**Backend**<br/>
<img src="https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python"/>
<img src="https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI"/>
<img src="https://img.shields.io/badge/Pydantic-E92063?style=for-the-badge&logo=pydantic&logoColor=white" alt="Pydantic"/>
<img src="https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite"/>

**Machine Learning**<br/>
<img src="https://img.shields.io/badge/scikit--learn-F7931E?style=for-the-badge&logo=scikitlearn&logoColor=white" alt="scikit-learn"/>
<img src="https://img.shields.io/badge/Pandas-150458?style=for-the-badge&logo=pandas&logoColor=white" alt="Pandas"/>
<img src="https://img.shields.io/badge/Joblib-2E7D32?style=for-the-badge" alt="Joblib"/>

**Security**<br/>
<img src="https://img.shields.io/badge/Web_Crypto_API_%C2%B7_AES--256--GCM-7C3AED?style=for-the-badge&logo=w3c&logoColor=white" alt="Web Crypto API AES-256-GCM"/>

**DevOps**<br/>
<img src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker"/>
<img src="https://img.shields.io/badge/Git-F05032?style=for-the-badge&logo=git&logoColor=white" alt="Git"/>
<img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub"/>

</div>

## 🏗️ Architecture

```text
 Browser ── React 19 + TypeScript SPA (Vite, Tailwind, WebCrypto)
    │
    │  REST / Bearer Token
    ▼
 FastAPI Backend (Uvicorn, Pydantic, OWASP headers)
    ├── ML Pipeline: scikit-learn models
    └── SQLite: encrypted persistence
```

## ⚡ Quick Start

**Requirements:** Node.js 18+, Python 3.10+

```bash
# Production: single server on http://127.0.0.1:8000
npm run build
npm run prod

# Development: Vite hot reload on :5173, API on :8000
npm run dev
```

Swagger docs: **http://127.0.0.1:8000/docs**

## 🔌 API

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/status` | Service and model health |
| `GET` | `/api/model/metrics` | Benchmarks, confusion matrix, ROC-AUC |
| `GET` | `/api/dataset/summary` | Dataset distribution and feature stats |
| `POST` | `/api/predict` | Single-account risk score and feature impact |
| `POST` | `/api/simulate` | What-if intervention analysis |
| `POST` | `/api/predict/batch` | Batch CSV scoring and portfolio metrics |
| `POST` | `/api/assistant/resolve` | AI copilot guidance |
| `GET` `POST` | `/api/accounts` | Account storage and retrieval |
| `GET` `POST` | `/api/reviews/{id}/notes` | E2EE review notes |
| `GET` `POST` | `/api/workspace` | Workspace settings and team metadata |

## 📊 Customer Signals

`Monthly Charges (MRR)` · `Tenure` · `Contract Type` · `Payment Method` · `Feature Adoption Index` · `Usage Velocity Trend` · `Support Tickets (90d)` · `NPS` · `Late Payment Frequency` · `Tech Support Tier`

## 🧪 Testing

```bash
npm test
```

20 pytest tests cover the API, prediction pipeline, simulations, rate limiting, and input sanitization.

## 📄 License

Released under the [MIT License](LICENSE). Issues and contributions are welcome.

<div align="center">

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=16&pause=1200&color=2563EB&center=true&vCenter=true&width=500&lines=%F0%9F%9A%A6+See+the+Signal.;%F0%9F%94%8D+Understand+the+Risk.;%F0%9F%8E%AF+Take+Action." alt="Footer typing animation"/>

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0F172A,50:2563EB,100:06B6D4&height=120&section=footer&animation=twinkling" width="100%" alt="Kairon footer"/>

</div>
