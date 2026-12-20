# Kairon — Production Deployment Guide & Readiness Playbook

This document covers deploying **Kairon – Customer Relationship Intelligence & Retention Platform** cleanly across single-container cloud hosts, Docker Compose, or Render Blueprints.

---

## 1. Pre-Deployment Verification Checklist

- **Backend Automated Tests:** `64 passed` via `pytest -c backend/pyproject.toml backend/tests`
- **Frontend Production Bundle:** `npx tsc --noEmit && npm run build` (`0` TypeScript errors, synced to `backend/app/static_build`)
- **Held-Out Model Performance:** `XGBoost Classifier (Native Logloss)` — `ROC-AUC 0.8404` on IBM Telco holdout (`ml/data/`)
- **CI/CD & Regression Guard:** `.github/workflows/ci.yml` enforces pytest, `tsc`, Vite build, and `ROC-AUC >= 0.82`
- **Workspace Hygiene:** `SEED_DEMO_USER=false`, strict per-user SQLite `owner_email` isolation, empty default portfolio until user uploads CSV

---

## 2. Deployment Option A: Unified Single Container (Recommended — Render / Railway / AWS App Runner / Fly.io)

Serving FastAPI + the built React SPA (`backend/app/static_build`) from the root [`Dockerfile`](./Dockerfile) keeps API cookies strictly **same-origin** and removes CORS/third-party cookie issues.

```bash
# Build unified multi-stage image (Node 20 SPA build + Python 3.14 FastAPI ML runtime)
docker build -t kairon-app:latest .

# Run locally with persistent SQLite volume
docker run -d \
  -p 8000:8000 \
  -v kairon_data:/app/data \
  -e ENV=production \
  -e COOKIE_SECURE=false \
  -e JWT_SECRET=$(openssl rand -hex 32) \
  -e OTP_HMAC_SECRET=$(openssl rand -hex 32) \
  -e ALLOWED_ORIGINS=http://localhost:8000,http://127.0.0.1:8000 \
  --name kairon \
  kairon-app:latest
```

Then verify: `curl -f http://127.0.0.1:8000/api/health`

> A turnkey Blueprint with persistent `/var/data/kairon.db` disk storage and auto-generated secrets is configured in [`render.yaml`](./render.yaml).

---

## 3. Deployment Option B: Multi-Container Docker Compose (VPS / AWS EC2)

[`docker-compose.yml`](./docker-compose.yml) runs `backend` (building from root context with `ml/` artifacts included + `kairon_sqlite` persistent volume) and `frontend` (`nginx:alpine` reverse-proxying `/api/` -> `backend:8000`):

```bash
cp .env.example .env
# Edit .env: set JWT_SECRET, OTP_HMAC_SECRET, EMAIL_API_KEY, and domain origins
docker compose up -d --build
docker compose ps
```

---

## 4. Required Production Environment Variables

| Variable | Description |
|---|---|
| `ENV` | Set `production` |
| `DB_PATH` | Persistent SQLite path (e.g. `/app/data/kairon.db` or `/var/data/kairon.db`) |
| `COOKIE_SECURE` | `true` behind HTTPS (Render/Cloudflare/Nginx TLS); `false` only on plain `http://localhost` |
| `JWT_SECRET` | 64-char cryptographically random hex string |
| `OTP_HMAC_SECRET` | 64-char cryptographically random hex string |
| `ALLOWED_ORIGINS` | Exact comma-separated frontend origins (e.g. `https://app.kairon.ai`) |
| `EMAIL_PROVIDER` | `resend` or `smtp_gmail` for live 6-digit OTP email delivery |
| `EMAIL_API_KEY` | Transactional mailer key or Gmail App Password |
| `EMAIL_FROM_ADDRESS` | Verified sender identity (e.g. `no-reply@yourdomain.com`) |
| `SEED_DEMO_USER` | Must stay `false` (no demo accounts) |
| `OPENAI_API_KEY` | Optional; enhances AI Retention Copilot wording while SQL/TreeSHAP grounding stays server-enforced |
