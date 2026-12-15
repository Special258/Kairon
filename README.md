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

<table>
<tr>
<th align="center">Frontend</th>
<th align="center">Backend</th>
<th align="center">Machine Learning</th>
<th align="center">Security</th>
<th align="center">DevOps</th>
</tr>
<tr>
<td align="center">
<img src="https://skillicons.dev/icons?i=react,ts,vite,tailwind&perline=4" height="48" alt="React, TypeScript, Vite, Tailwind CSS"/>
</td>
<td align="center">
<img src="https://skillicons.dev/icons?i=py,fastapi,sqlite&perline=3" height="48" alt="Python, FastAPI, SQLite"/>
<img src="https://cdn.simpleicons.org/pydantic/E92063" height="40" alt="Pydantic"/>
</td>
<td align="center">
<img src="https://cdn.simpleicons.org/scikitlearn/F7931E" height="40" alt="scikit-learn"/>
&nbsp;
<img src="https://cdn.simpleicons.org/pandas/E70488" height="40" alt="Pandas"/>
</td>
<td align="center">
<img src="https://github.githubassets.com/images/icons/emoji/unicode/1f510.png" height="44" alt="🔐"/>
</td>
<td align="center">
<img src="https://skillicons.dev/icons?i=docker,git,github&perline=3" height="48" alt="Docker, Git, GitHub"/>
</td>
</tr>
</table>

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
