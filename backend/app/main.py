import io
import os
import pandas as pd
from dotenv import load_dotenv
from pydantic import BaseModel
from fastapi import Depends, FastAPI, UploadFile, File, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.schemas import (
    CustomerProfile, PredictionResponse, WhatIfSimulationRequest, 
    WhatIfSimulationResponse, ModelMetrics, DatasetSummary
)
from app.predictor import (
    predict_single, simulate_what_if, predict_batch_df, 
    get_artifacts
)
from app.model_trainer import (
    train_and_save_pipeline, get_dataset_summary
)
from app.assistant import (
    AIAssistantRequest, AIAssistantResolution, resolve_customer_issue
)
from app.security import (
    SESSION_COOKIE_NAME,
    create_session_token,
    extract_token_from_request,
    get_security_posture,
    is_cookie_secure,
    rate_limiter,
    require_user,
    revoke_session_token,
    sanitize_string,
)
from app.database import (
    init_db, get_all_accounts, save_account, save_accounts_batch, delete_account, clear_all_accounts,
    get_notes_for_account, save_note, get_workspace_setting, set_workspace_setting
)
from app.auth_service import (
    authenticate_with_password,
    delete_user_account,
    ensure_demo_account_seeded,
    request_otp_challenge,
    verify_otp_challenge,
)
from contextlib import asynccontextmanager
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

env_backend_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))
if os.path.exists(env_backend_path):
    load_dotenv(env_backend_path, override=False)
load_dotenv(override=False)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize SQLite database schema
    try:
        init_db()
        ensure_demo_account_seeded()
    except Exception as e:
        print(f"Database initialization warning: {e}")

    # Ensure models and datasets are generated and initialized
    try:
        get_artifacts()
    except Exception as e:
        print(f"Initializing model pipeline on startup: {e}")
        train_and_save_pipeline()
    yield

app = FastAPI(
    title="Kairon ML - Enterprise Predictive Analytics Engine",
    description="Production-grade Machine Learning API for Customer Churn Prediction, Explainability, and Retention Strategies",
    version="1.0.0",
    lifespan=lifespan
)

allowed_origins = [origin.strip() for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173").split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    # Rate limiting protection
    client_ip = request.client.host if request.client else "unknown"
    if request.url.path.startswith("/api/") and not request.url.path.startswith("/api/health"):
        if not rate_limiter.is_allowed(client_ip):
            return Response(
                content='{"detail":"Rate limit exceeded. Maximum 120 requests per minute."}',
                status_code=429,
                media_type="application/json"
            )

    response = await call_next(request)

    # Security headers (OWASP Top 10 compliance)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if request.url.path.startswith("/docs") or request.url.path.startswith("/redoc") or request.url.path.startswith("/openapi.json"):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self' https://cdn.jsdelivr.net https://fastapi.tiangolo.com; "
            "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com; "
            "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
            "img-src 'self' data: https: blob: https://fastapi.tiangolo.com;"
        )
    else:
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net; "
            "font-src 'self' https://fonts.gstatic.com data:; "
            "img-src 'self' data: https: blob:; "
            "connect-src 'self' http://localhost:3000 http://127.0.0.1:3000 http://localhost:8000 http://127.0.0.1:8000 https: wss: ws:; "
            "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
            "frame-ancestors 'none';"
        )

    return response

static_build_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "static_build"))
frontend_dist_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist"))
dist_dir = static_build_dir if os.path.isdir(static_build_dir) else frontend_dist_dir

# Mount assets directory if dist exists
assets_dir = os.path.join(dist_dir, "assets")
if os.path.isdir(assets_dir):
    app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

@app.get("/api/status")
def api_status():
    return {
        "status": "online",
        "service": "Kairon ML Analytics API",
        "docs_url": "/docs"
    }

@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    icon_path = os.path.join(dist_dir, "icon-192.svg")
    if os.path.isfile(icon_path):
        return FileResponse(icon_path, media_type="image/svg+xml")
    return Response(status_code=204)

@app.get("/manifest.webmanifest", include_in_schema=False)
def manifest():
    manifest_path = os.path.join(dist_dir, "manifest.webmanifest")
    if os.path.isfile(manifest_path):
        return FileResponse(manifest_path, media_type="application/manifest+json")
    raise HTTPException(status_code=404)

@app.get("/", include_in_schema=False)
def root(request: Request):
    index_path = os.path.join(dist_dir, "index.html")
    if os.path.isfile(index_path) and "application/json" not in request.headers.get("accept", ""):
        return FileResponse(index_path)
    if "application/json" in request.headers.get("accept", ""):
        return {
            "status": "online",
            "service": "Kairon ML Analytics API",
            "docs_url": "/docs"
        }
    if os.path.isfile(index_path):
        return FileResponse(index_path)
    return {
        "status": "online",
        "service": "Kairon ML Analytics API",
        "docs_url": "/docs"
    }

@app.head("/", include_in_schema=False)
def root_head():
    return Response(status_code=200)

@app.get("/api/health")
def health_check():
    _, _, metadata = get_artifacts()
    return {
        "status": "healthy",
        "model_loaded": True,
        "model_name": metadata.get("model_name"),
        "roc_auc": metadata.get("roc_auc"),
        "accuracy": metadata.get("accuracy"),
        "version": metadata.get("version")
    }

@app.head("/api/health", include_in_schema=False)
def health_check_head():
    return Response(status_code=200)

@app.get("/api/model/metrics", response_model=ModelMetrics)
def get_metrics():
    _, _, metadata = get_artifacts()
    return metadata

@app.get("/api/model/diagnostics", response_model=ModelMetrics)
def get_diagnostics():
    _, _, metadata = get_artifacts()
    return metadata

@app.get("/api/customers")
def get_customers(_: dict = Depends(require_user)):
    return get_all_accounts()

@app.get("/api/reviews")
def get_reviews(_: dict = Depends(require_user)):
    return []

@app.get("/api/dataset/summary")
def get_summary(_: dict = Depends(require_user)):
    return get_dataset_summary()


# ==========================================
# Authentication, OTP Verification & Session Endpoints
# ==========================================

class OTPRequestPayload(BaseModel):
    email: str
    purpose: str = "login"


class OTPVerifyPayload(BaseModel):
    email: str
    code: str
    name: str | None = None
    workspace_name: str | None = None
    password: str | None = None
    pin: str | None = None


class PasswordLoginPayload(BaseModel):
    email: str
    password: str
    pin: str | None = None


def _get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if forwarded:
        return forwarded
    return request.client.host if request.client else "unknown"


def _attach_session_cookie(response: Response, request: Request, token: str) -> None:
    max_age = int(os.getenv("JWT_EXPIRY_MINUTES", "60") or 60) * 60
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=is_cookie_secure(request),
        samesite="lax",
        max_age=max_age,
        path="/",
    )


@app.post("/api/auth/otp/request")
async def otp_request_endpoint(req: OTPRequestPayload, request: Request):
    return await request_otp_challenge(
        email=req.email,
        client_ip=_get_client_ip(request),
        purpose=req.purpose,
    )


@app.post("/api/auth/otp/verify")
def otp_verify_endpoint(req: OTPVerifyPayload, request: Request, response: Response):
    user = verify_otp_challenge(
        email=req.email,
        code=req.code,
        client_ip=_get_client_ip(request),
        name=req.name,
        workspace_name=req.workspace_name,
        password=req.password,
        pin=req.pin,
    )
    token, _ = create_session_token(user)
    _attach_session_cookie(response, request, token)
    return {
        "authenticated": True,
        "user": user,
    }


@app.post("/api/auth/login")
def password_login_endpoint(req: PasswordLoginPayload, request: Request, response: Response):
    user = authenticate_with_password(
        email=req.email,
        password=req.password,
        pin=req.pin,
    )
    token, _ = create_session_token(user)
    _attach_session_cookie(response, request, token)
    return {
        "authenticated": True,
        "user": user,
    }


@app.get("/api/auth/me")
def auth_me_endpoint(user: dict = Depends(require_user)):
    return {
        "authenticated": True,
        "user": {
            "id": user.get("sub", ""),
            "email": user.get("email", ""),
            "name": user.get("name", "Workspace Member"),
            "workspace_name": user.get("workspace_name", "Kairon Workspace"),
            "role": user.get("role", "Customer Success Lead"),
        },
    }


@app.post("/api/auth/logout")
def auth_logout_endpoint(request: Request, response: Response):
    token = extract_token_from_request(request)
    revoke_session_token(token)
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        samesite="lax",
    )
    return {"authenticated": False, "message": "Signed out successfully."}


@app.delete("/api/auth/account")
def delete_own_account_endpoint(
    request: Request, response: Response, user: dict = Depends(require_user)
):
    token = extract_token_from_request(request)
    delete_user_account(user.get("sub", ""), user.get("email", ""))
    revoke_session_token(token)
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        samesite="lax",
    )
    return {"deleted": True, "message": "Account permanently removed."}

@app.get("/api/security/audit")
def security_audit():
    return get_security_posture()

@app.post("/api/predict", response_model=PredictionResponse)
def predict(profile: CustomerProfile, _: dict = Depends(require_user)):
    try:
        # Sanitize text fields against injection
        if profile.company_name:
            profile.company_name = sanitize_string(profile.company_name)
        if profile.customer_id:
            profile.customer_id = sanitize_string(profile.customer_id)
        return predict_single(profile)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/simulate", response_model=WhatIfSimulationResponse)
def simulate(request: WhatIfSimulationRequest, _: dict = Depends(require_user)):
    try:
        return simulate_what_if(request.baseline, request.simulated)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/predict/batch")
async def batch_predict(file: UploadFile = File(...), _: dict = Depends(require_user)):
    if not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported.")
    try:
        contents = await file.read()
        if len(contents) > 10 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="CSV file must be 10 MB or smaller.")
        df = pd.read_csv(io.StringIO(contents.decode("utf-8")))
        results = predict_batch_df(df)

        # Directly persist parsed and scored records to database
        db_accounts = []
        for p in results.get("predictions", []):
            cid = str(p.get("customer_id", ""))
            cname = str(p.get("company_name", ""))
            mrr = float(p.get("monthly_charges", 0))
            churn_p = float(p.get("churn_probability", 0))
            db_accounts.append({
                "id": f"cohort-{cid}",
                "customer_id": cid,
                "company_name": cname,
                "monthly_charges": mrr,
                "churn_probability": churn_p,
                "risk_tier": p.get("risk_tier", "Low"),
                "risk_color": p.get("risk_color", "#238b67"),
                "revenue_at_risk": float(p.get("revenue_at_risk", 0)),
                "estimated_clv": mrr * 24,
                "profile": {
                    "customer_id": cid,
                    "company_name": cname,
                    "monthly_charges": mrr,
                    "tenure_months": 12,
                    "contract_type": p.get("contract_type", "One-Year"),
                    "payment_method": "Credit Card",
                    "support_tickets_90d": int(p.get("support_tickets_90d", 1)),
                    "feature_adoption_rate": 65,
                    "late_payments_count": 0,
                    "nps_score": int(p.get("nps_score", 8)),
                    "has_tech_support": True,
                    "usage_trend_pct": 5
                }
            })
        if db_accounts:
            save_accounts_batch(db_accounts)

        return results
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to process CSV: {str(e)}")

@app.get("/api/cohort/template")
def get_cohort_template():
    csv_template = (
        "customer_id,company_name,tenure_months,monthly_charges,contract_type,payment_method,support_tickets_90d,feature_adoption_rate,late_payments_count,nps_score,has_tech_support,usage_trend_pct\n"
        "ENT-101,Acme Enterprise Cloud,24,4200.0,One-Year,Credit Card,1,85.0,0,9,True,15.0\n"
        "ENT-102,Global Logistics Tech,8,1850.0,Month-to-Month,Electronic Check,4,42.0,1,5,False,-12.0\n"
    )
    return Response(
        content=csv_template,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=kairon_cohort_template.csv"}
    )

@app.post("/api/cohort/load-enterprise-sample")
def load_enterprise_sample(_: dict = Depends(require_user)):
    """Loads enterprise customer sample directly from backend server and stores into database."""
    sample_file_path = os.path.join(os.path.dirname(__file__), "sample_enterprise_cohort.csv")
    if not os.path.exists(sample_file_path):
        sample_file_path = os.path.join(os.path.dirname(__file__), "dataset.csv")
    
    df = pd.read_csv(sample_file_path)
    if "company_name" not in df.columns:
        df["company_name"] = [f"Enterprise Corp {i+1}" for i in range(len(df))]
    if "customer_id" not in df.columns:
        df["customer_id"] = [f"ENT-{100+i}" for i in range(len(df))]
    
    df_sample = df.head(25)
    results = predict_batch_df(df_sample)
    
    db_accounts = []
    for p in results.get("predictions", []):
        cid = str(p.get("customer_id", ""))
        cname = str(p.get("company_name", ""))
        mrr = float(p.get("monthly_charges", 0))
        churn_p = float(p.get("churn_probability", 0))
        db_accounts.append({
            "id": f"cohort-{cid}",
            "customer_id": cid,
            "company_name": cname,
            "monthly_charges": mrr,
            "churn_probability": churn_p,
            "risk_tier": p.get("risk_tier", "Low"),
            "risk_color": p.get("risk_color", "#238b67"),
            "revenue_at_risk": float(p.get("revenue_at_risk", 0)),
            "estimated_clv": mrr * 24,
            "profile": {
                "customer_id": cid,
                "company_name": cname,
                "monthly_charges": mrr,
                "tenure_months": 12,
                "contract_type": p.get("contract_type", "One-Year"),
                "payment_method": "Credit Card",
                "support_tickets_90d": int(p.get("support_tickets_90d", 1)),
                "feature_adoption_rate": 65,
                "late_payments_count": 0,
                "nps_score": int(p.get("nps_score", 8)),
                "has_tech_support": True,
                "usage_trend_pct": 5
            }
        })
    if db_accounts:
        save_accounts_batch(db_accounts)

    return results

@app.post("/api/model/retrain")
def retrain_model(_: dict = Depends(require_user)):
    try:
        metadata = train_and_save_pipeline(force_regenerate=True)
        # Clear cache in predictor
        import app.predictor as pred
        pred._cached_model = None
        pred._cached_preprocessor = None
        pred._cached_metadata = None
        return {
            "status": "success",
            "message": "Model retrained and benchmarked successfully.",
            "metrics": metadata
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/ai/resolve", response_model=AIAssistantResolution)
def ai_resolve_problem(request: AIAssistantRequest, _: dict = Depends(require_user)):
    try:
        return resolve_customer_issue(request)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ==========================================
# Database & Workspace Persistence Endpoints
# ==========================================

@app.get("/api/accounts")
def list_accounts(_: dict = Depends(require_user)):
    return get_all_accounts()

@app.post("/api/accounts")
def create_account(account: dict, _: dict = Depends(require_user)):
    try:
        return save_account(account)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/api/accounts/{account_id}")
def remove_account(account_id: str, _: dict = Depends(require_user)):
    deleted = delete_account(account_id)
    return {"success": deleted}

@app.delete("/api/accounts")
def remove_all_accounts(_: dict = Depends(require_user)):
    clear_all_accounts()
    return {"success": True}

@app.get("/api/reviews/{account_id}/notes")
def get_account_notes(account_id: str, _: dict = Depends(require_user)):
    return get_notes_for_account(account_id)

@app.post("/api/reviews/{account_id}/notes")
def add_account_note(account_id: str, note_data: dict, _: dict = Depends(require_user)):
    note_data["account_id"] = account_id
    return save_note(note_data)

@app.get("/api/workspace")
def get_workspace(_: dict = Depends(require_user)):
    return {"workspace_name": get_workspace_setting("workspace_name", "My Workspace")}

@app.post("/api/workspace")
def update_workspace(data: dict, _: dict = Depends(require_user)):
    name = data.get("workspace_name", "").strip()
    if name:
        set_workspace_setting("workspace_name", name)
    return {"workspace_name": name}


# ==========================================
# SPA Fallback for Built Frontend Pages
# ==========================================

@app.get("/{full_path:path}")
async def serve_frontend_spa(full_path: str):
    # Don't intercept API or docs routes
    if full_path.startswith("api") or full_path.startswith("docs") or full_path.startswith("openapi.json"):
        raise HTTPException(status_code=404, detail="Not Found")
    
    file_path = os.path.join(dist_dir, full_path)
    if os.path.isfile(file_path):
        return FileResponse(file_path)
    
    index_path = os.path.join(dist_dir, "index.html")
    if os.path.isfile(index_path):
        return FileResponse(index_path)
    
    raise HTTPException(status_code=404, detail="Page not found")



