import io
import json
import os
from contextlib import asynccontextmanager

import pandas as pd
from dotenv import load_dotenv
from urllib.parse import quote_plus
from fastapi import Depends, FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.ai_gateway import (
    get_provider_status,
    save_tenant_provider_key,
    stream_copilot_response,
)
from app.anomaly_detector import get_portfolio_anomalies, reset_anomaly_cache
from app.connectors import connect_plugin, disconnect_plugin, list_user_connectors
from app.mcp_server import MCP_TOOLS, call_scoped_mcp_tool, issue_pkce_challenge_token
from app.assistant import AIAssistantRequest, AIAssistantResolution, resolve_customer_issue
from app.auth_service import (
    authenticate_with_password,
    authorize_github_workspace,
    authorize_google_workspace,
    build_github_oauth_url,
    build_google_oauth_url,
    change_user_credentials,
    delete_user_account,
    exchange_github_oauth_code,
    exchange_google_oauth_code,
    generate_otp_code,
    get_oauth_provider_config,
    get_onboarding_status,
    list_user_sessions,
    mark_onboarding_completed,
    request_otp_challenge,
    reset_password_with_otp,
    revoke_other_user_sessions,
    signup_with_password,
    update_user_profile,
    verify_oauth_state,
    verify_otp_challenge,
)
from app.csv_guard import sanitize_dataframe_for_export, validate_uploaded_csv_bytes
from app.database import (
    clear_all_accounts,
    delete_account,
    get_all_accounts,
    get_all_workflows,
    get_notes_for_account,
    get_prediction_history,
    get_workspace_setting,
    init_db,
    save_account,
    save_accounts_batch,
    save_note,
    set_workspace_setting,
    upsert_workflow,
)
from app.model_trainer import get_dataset_summary, train_and_save_pipeline
from app.mailer import EmailDeliveryError, get_mailer_delivery_status, send_otp_email
from app.model_transparency import get_model_transparency_report, reset_transparency_cache
from app.predictor import get_artifacts, predict_batch_df, predict_single, reset_artifact_cache, simulate_what_if
from app.retention_copilot import answer_copilot_query
from app.roi_simulator import reset_eval_cache, simulate_threshold_roi
from app.schemas import (
    CustomerProfile,
    ModelMetrics,
    ModelTransparencyResponse,
    PortfolioSegmentationResponse,
    PredictionResponse,
    RetentionCopilotRequest,
    RetentionCopilotResponse,
    ThresholdRoiRequest,
    ThresholdRoiResponse,
    WhatIfSimulationRequest,
    WhatIfSimulationResponse,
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
from app.segmentation import get_portfolio_segmentation, reset_segmentation_cache
from app.survival_forecast import get_survival_curves_report, reset_survival_cache

env_backend_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))
if os.path.exists(env_backend_path):
    load_dotenv(env_backend_path, override=False)
load_dotenv(override=False)

@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Initialize SQLite database schema
    try:
        init_db()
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
    # Rate limiting protection (honors reverse-proxy client IP)
    client_ip = _get_client_ip(request)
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
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=(), payment=()"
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
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://accounts.google.com; "
            "font-src 'self' https://fonts.gstatic.com data:; "
            "img-src 'self' data: https: blob:; "
            "connect-src 'self' http://localhost:3000 http://127.0.0.1:3000 http://localhost:8000 http://127.0.0.1:8000 https: wss: ws:; "
            "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://accounts.google.com; "
            "frame-src 'self' https://accounts.google.com; "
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

NO_CACHE_HEADERS = {
    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    "Pragma": "no-cache",
    "Expires": "0",
}

@app.get("/", include_in_schema=False)
def root(request: Request):
    index_path = os.path.join(dist_dir, "index.html")
    if os.path.isfile(index_path) and "application/json" not in request.headers.get("accept", ""):
        return FileResponse(index_path, headers=NO_CACHE_HEADERS)
    if "application/json" in request.headers.get("accept", ""):
        return {
            "status": "online",
            "service": "Kairon ML Analytics API",
            "docs_url": "/docs"
        }
    if os.path.isfile(index_path):
        return FileResponse(index_path, headers=NO_CACHE_HEADERS)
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


@app.post("/api/model/threshold-roi", response_model=ThresholdRoiResponse)
def compute_threshold_roi(payload: ThresholdRoiRequest, _: dict = Depends(require_user)):
    return simulate_threshold_roi(
        customer_value_usd=payload.customer_value_usd,
        retention_offer_cost_usd=payload.retention_offer_cost_usd,
    )


@app.get("/api/model/transparency", response_model=ModelTransparencyResponse)
def get_transparency():
    return get_model_transparency_report()


@app.get("/api/portfolio/segmentation", response_model=PortfolioSegmentationResponse)
def get_segmentation(user: dict = Depends(require_user)):
    return get_portfolio_segmentation(owner_email=user.get("email"))


@app.get("/api/portfolio/survival")
def get_survival_curves(_: dict = Depends(require_user)):
    return get_survival_curves_report()


@app.get("/api/portfolio/anomalies")
def get_anomalies(user: dict = Depends(require_user)):
    return get_portfolio_anomalies(owner_email=user.get("email"))


@app.get("/api/portfolio/export-pack")
def export_portfolio_bi_pack(user: dict = Depends(require_user)):
    """Exports a clean Power BI star-schema fact table CSV strictly scoped to the signed-in user."""
    accounts = get_all_accounts(owner_email=user.get("email"))
    anomalies = {a["customer_id"]: a for a in get_portfolio_anomalies(owner_email=user.get("email"))["flagged_accounts"]}
    rows = []
    for acc in accounts:
        prof = acc.get("profile") or {}
        mrr = float(acc.get("monthly_charges") or 0.0)
        cid = str(acc.get("customer_id") or "")
        anom = anomalies.get(cid)
        rows.append({
            "customer_id": cid,
            "company_name": str(acc.get("company_name") or ""),
            "segment": "Enterprise" if mrr >= 2000 else ("Mid-Market" if mrr >= 500 else "SMB"),
            "contract_type": str(prof.get("contract_type") or "Month-to-Month"),
            "payment_method": str(prof.get("payment_method") or "Electronic Check"),
            "tenure_months": int(prof.get("tenure_months") if prof.get("tenure_months") is not None else 12),
            "monthly_charges_usd": round(mrr, 2),
            "annual_arr_usd": round(mrr * 12.0, 2),
            "feature_adoption_pct": float(prof.get("feature_adoption_rate") if prof.get("feature_adoption_rate") is not None else 45.0),
            "has_tech_support": bool(prof.get("has_tech_support", False)),
            "churn_probability_pct": round(float(acc.get("churn_probability") or 0.0), 1),
            "risk_tier": str(acc.get("risk_tier") or "Low"),
            "revenue_at_risk_usd": round(float(acc.get("revenue_at_risk") or 0.0), 2),
            "estimated_clv_usd": round(float(acc.get("estimated_clv") or 0.0), 2),
            "early_warning_flag": bool(anom is not None),
            "anomaly_score": float(anom["anomaly_score"]) if anom else 0.0,
        })
    df_out = pd.DataFrame(rows) if rows else pd.DataFrame(columns=[
        "customer_id", "company_name", "segment", "contract_type", "payment_method",
        "tenure_months", "monthly_charges_usd", "annual_arr_usd", "feature_adoption_pct",
        "has_tech_support", "churn_probability_pct", "risk_tier", "revenue_at_risk_usd",
        "estimated_clv_usd", "early_warning_flag", "anomaly_score",
    ])
    df_out = sanitize_dataframe_for_export(df_out)
    csv_buf = io.StringIO()
    df_out.to_csv(csv_buf, index=False)
    if user.get("sub"):
        from app.tenant_vault import append_audit_log

        append_audit_log(str(user["sub"]), "export_bi_pack", f"Exported {len(rows)} accounts to Power BI CSV")
    return Response(
        content=csv_buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=kairon_powerbi_export_pack.csv"},
    )


@app.get("/api/customers")
def get_customers(user: dict = Depends(require_user)):
    return get_all_accounts(owner_email=user.get("email"))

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


class PasswordResetPayload(BaseModel):
    email: str
    code: str
    new_password: str
    new_pin: str | None = None


class SignupPayload(BaseModel):
    email: str
    password: str
    pin: str
    name: str
    workspace_name: str | None = None


class GoogleAuthorizePayload(BaseModel):
    email: str
    name: str | None = None
    workspace_name: str | None = None
    id_token: str | None = None


class GithubAuthorizePayload(BaseModel):
    email: str | None = None
    username: str | None = None
    name: str | None = None
    workspace_name: str | None = None


class CredentialsChangePayload(BaseModel):
    current_password: str | None = None
    new_password: str
    new_pin: str | None = None


class WorkspacePreferencesPayload(BaseModel):
    fn_cost_usd: float | None = None
    fp_cost_usd: float | None = None
    alert_risk_threshold_pct: int | None = None
    table_density: str | None = None
    sidebar_pinned: bool | None = None


class ProfileUpdatePayload(BaseModel):
    name: str | None = None
    workspace_name: str | None = None


class WorkflowUpdatePayload(BaseModel):
    status: str | None = None
    owner: str | None = None
    actionTitle: str | None = None
    outcome: str | None = None


def _get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if forwarded:
        return forwarded
    client = request.client
    return client.host if client is not None else "unknown"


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
        client_ip=_get_client_ip(request),
    )
    token, _ = create_session_token(user)
    _attach_session_cookie(response, request, token)
    return {
        "authenticated": True,
        "user": user,
    }


@app.post("/api/auth/password/reset")
def password_reset_endpoint(req: PasswordResetPayload, request: Request):
    user = reset_password_with_otp(
        email=req.email,
        code=req.code,
        new_password=req.new_password,
        client_ip=_get_client_ip(request),
        new_pin=req.new_pin,
    )
    return {
        "success": True,
        "message": "Credentials updated successfully. Please sign in with your new password.",
        "user": user,
    }


@app.post("/api/auth/signup")
def signup_endpoint(req: SignupPayload, request: Request, response: Response):
    user = signup_with_password(
        email=req.email,
        password=req.password,
        pin=req.pin,
        name=req.name,
        workspace_name=req.workspace_name,
        client_ip=_get_client_ip(request),
    )
    token, _ = create_session_token(user)
    _attach_session_cookie(response, request, token)
    return {
        "authenticated": True,
        "user": user,
    }


@app.get("/api/auth/delivery-status")
def auth_delivery_status():
    """Returns non-secret live configuration status for Gmail SMTP / transactional OTP & Google OAuth."""
    return get_mailer_delivery_status()


@app.post("/api/auth/mailer/test")
async def test_auth_mailer_endpoint(request: Request, user: dict = Depends(require_user)):
    """Dispatches a diagnostic verification test email to the signed-in user's address."""
    user_email = str(user.get("email") or "").strip().lower()
    if not user_email or "@" not in user_email:
        raise HTTPException(status_code=400, detail="Valid signed-in account email required.")
    if not rate_limiter.is_allowed(f"mailer_test:{user_email}:{_get_client_ip(request)}"):
        raise HTTPException(status_code=429, detail="Please wait before sending another diagnostic email.")
    code = generate_otp_code()
    try:
        res = await send_otp_email(to_email=user_email, code=code, expires_minutes=10)
    except EmailDeliveryError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {
        "delivered": bool(res.get("delivered")),
        "mode": res.get("mode", "dev_console"),
        "provider": res.get("provider", "smtp"),
        "recipient": user_email,
        "message": res.get("message", "Diagnostic check complete."),
    }


@app.get("/api/auth/sessions")
def get_active_sessions_endpoint(user: dict = Depends(require_user)):
    sessions = list_user_sessions(
        user_id=user.get("sub", ""),
        email=user.get("email", ""),
        current_jti=user.get("jti"),
    )
    return {"sessions": sessions, "total_active": len(sessions)}


@app.post("/api/auth/sessions/revoke-others")
def revoke_other_sessions_endpoint(user: dict = Depends(require_user)):
    revoked_count = revoke_other_user_sessions(
        user_id=user.get("sub", ""),
        email=user.get("email", ""),
        current_jti=user.get("jti"),
    )
    return {
        "success": True,
        "revoked_count": revoked_count,
        "message": f"Revoked {revoked_count} other active session(s).",
    }


@app.post("/api/auth/credentials/change")
def change_credentials_endpoint(req: CredentialsChangePayload, user: dict = Depends(require_user)):
    return change_user_credentials(
        user_id=user.get("sub", ""),
        email=user.get("email", ""),
        current_password=req.current_password,
        new_password=req.new_password,
        new_pin=req.new_pin,
        current_jti=user.get("jti"),
    )


OAUTH_STATE_COOKIE = "kairon_oauth_state"


def _request_base_url(request: Request) -> str:
    proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip() or request.url.scheme
    host = request.headers.get("x-forwarded-host", "").split(",")[0].strip() or request.headers.get("host", "localhost:8000")
    return f"{proto}://{host}".rstrip("/")


@app.get("/api/auth/oauth/config")
def get_oauth_config_endpoint(request: Request):
    """Returns non-secret Google & GitHub OAuth 2.0 readiness and callback URLs."""
    return get_oauth_provider_config(_request_base_url(request))


@app.get("/api/auth/google/start")
def google_oauth_start(request: Request, mode: str = "signin"):
    try:
        auth_url, state = build_google_oauth_url(_request_base_url(request), mode=mode)
    except HTTPException as exc:
        return RedirectResponse(url=f"/?oauth_error={quote_plus(str(exc.detail))}", status_code=302)
    resp = RedirectResponse(url=auth_url, status_code=302)
    resp.set_cookie(
        key=OAUTH_STATE_COOKIE,
        value=state,
        httponly=True,
        secure=is_cookie_secure(request),
        samesite="lax",
        max_age=600,
        path="/",
    )
    return resp


@app.get("/api/auth/google/callback")
async def google_oauth_callback(
    request: Request,
    code: str = "",
    state: str = "",
    error: str = "",
):
    if error:
        return RedirectResponse(url=f"/?oauth_error={quote_plus(error)}", status_code=302)
    cookie_state = request.cookies.get(OAUTH_STATE_COOKIE, "")
    try:
        verify_oauth_state(state, cookie_state, "google")
        user = await exchange_google_oauth_code(code, _request_base_url(request))
    except HTTPException as exc:
        return RedirectResponse(url=f"/?oauth_error={quote_plus(str(exc.detail))}", status_code=302)
    token, _ = create_session_token(user)
    resp = RedirectResponse(url="/dashboard", status_code=302)
    resp.delete_cookie(key=OAUTH_STATE_COOKIE, path="/")
    _attach_session_cookie(resp, request, token)
    return resp


@app.get("/api/auth/github/start")
def github_oauth_start(request: Request, mode: str = "signin"):
    try:
        auth_url, state = build_github_oauth_url(_request_base_url(request), mode=mode)
    except HTTPException as exc:
        return RedirectResponse(url=f"/?oauth_error={quote_plus(str(exc.detail))}", status_code=302)
    resp = RedirectResponse(url=auth_url, status_code=302)
    resp.set_cookie(
        key=OAUTH_STATE_COOKIE,
        value=state,
        httponly=True,
        secure=is_cookie_secure(request),
        samesite="lax",
        max_age=600,
        path="/",
    )
    return resp


@app.get("/api/auth/github/callback")
async def github_oauth_callback(
    request: Request,
    code: str = "",
    state: str = "",
    error: str = "",
):
    if error:
        return RedirectResponse(url=f"/?oauth_error={quote_plus(error)}", status_code=302)
    cookie_state = request.cookies.get(OAUTH_STATE_COOKIE, "")
    try:
        verify_oauth_state(state, cookie_state, "github")
        user = await exchange_github_oauth_code(code, _request_base_url(request))
    except HTTPException as exc:
        return RedirectResponse(url=f"/?oauth_error={quote_plus(str(exc.detail))}", status_code=302)
    token, _ = create_session_token(user)
    resp = RedirectResponse(url="/dashboard", status_code=302)
    resp.delete_cookie(key=OAUTH_STATE_COOKIE, path="/")
    _attach_session_cookie(resp, request, token)
    return resp


@app.post("/api/auth/google/authorize")
def google_authorize_endpoint(req: GoogleAuthorizePayload, request: Request, response: Response):
    user = authorize_google_workspace(
        email=req.email,
        name=req.name,
        workspace_name=req.workspace_name,
        client_ip=_get_client_ip(request),
        id_token=req.id_token,
    )
    token, _ = create_session_token(user)
    _attach_session_cookie(response, request, token)
    return {
        "authenticated": True,
        "user": user,
    }


@app.post("/api/auth/github/authorize")
def github_authorize_endpoint(req: GithubAuthorizePayload, request: Request, response: Response):
    user = authorize_github_workspace(
        email=req.email,
        username=req.username,
        name=req.name,
        workspace_name=req.workspace_name,
        client_ip=_get_client_ip(request),
    )
    token, _ = create_session_token(user)
    _attach_session_cookie(response, request, token)
    return {
        "authenticated": True,
        "user": user,
    }


@app.get("/api/auth/me")
def auth_me_endpoint(user: dict = Depends(require_user)):
    uid = user.get("sub", "")
    uemail = user.get("email", "")
    return {
        "authenticated": True,
        "user": {
            "id": uid,
            "email": uemail,
            "name": user.get("name", "Workspace Member"),
            "workspace_name": user.get("workspace_name", "Kairon Workspace"),
            "role": user.get("role", "Customer Success Lead"),
            "onboarding_completed": get_onboarding_status(uid, uemail),
        },
    }


@app.post("/api/auth/onboarding/complete")
def complete_onboarding_endpoint(user: dict = Depends(require_user)):
    uid = user.get("sub", "")
    uemail = user.get("email", "")
    mark_onboarding_completed(uid, uemail)
    return {"success": True, "onboarding_completed": True}


@app.patch("/api/auth/profile")
def update_own_profile_endpoint(
    req: ProfileUpdatePayload,
    request: Request,
    response: Response,
    user: dict = Depends(require_user),
):
    updated_user = update_user_profile(
        user_id=user.get("sub", ""),
        email=user.get("email", ""),
        name=req.name,
        workspace_name=req.workspace_name,
    )
    clean_email = (user.get("email") or "").strip().lower()
    if req.workspace_name and req.workspace_name.strip():
        scoped_ws_key = f"workspace_name:{clean_email}" if clean_email else "workspace_name"
        set_workspace_setting(scoped_ws_key, updated_user["workspace_name"])
    old_token = extract_token_from_request(request)
    revoke_session_token(old_token)
    new_token, _ = create_session_token(updated_user)
    _attach_session_cookie(response, request, new_token)
    return {"authenticated": True, "user": updated_user}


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


@app.get("/api/security/audit-log")
def security_audit_log(limit: int = 40, user: dict = Depends(require_user)):
    from app.tenant_vault import get_audit_logs

    uid = str(user.get("sub") or "")
    return {"entries": get_audit_logs(uid, limit=limit)}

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
        raise HTTPException(status_code=500, detail=str(e)) from e

@app.post("/api/simulate", response_model=WhatIfSimulationResponse)
def simulate(request: WhatIfSimulationRequest, _: dict = Depends(require_user)):
    try:
        return simulate_what_if(request.baseline, request.simulated)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e

@app.post("/api/predict/batch")
async def batch_predict(file: UploadFile = File(...), user: dict = Depends(require_user)):
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported.")
    try:
        contents = await file.read()
        try:
            decoded_csv, _ = validate_uploaded_csv_bytes(
                contents,
                filename=file.filename or "upload.csv",
                max_bytes=10 * 1024 * 1024,
                max_rows=500,
                max_cols=64,
            )
        except ValueError as val_err:
            raise HTTPException(status_code=400, detail=str(val_err)) from val_err
        df = pd.read_csv(io.StringIO(decoded_csv))
        results = predict_batch_df(df)

        # Directly persist parsed and scored records to database with full telemetry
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
                "risk_color": p.get("risk_color", "#7e22ce"),
                "revenue_at_risk": float(p.get("revenue_at_risk", 0)),
                "estimated_clv": float(p.get("estimated_clv", mrr * 24)),
                "profile": {
                    "customer_id": cid,
                    "company_name": cname,
                    "monthly_charges": mrr,
                    "tenure_months": int(p.get("tenure_months", 12)),
                    "contract_type": p.get("contract_type", "One-Year"),
                    "payment_method": p.get("payment_method", "Credit Card"),
                    "support_tickets_90d": int(p.get("support_tickets_90d", 1)),
                    "feature_adoption_rate": float(p.get("feature_adoption_rate", 65.0)),
                    "late_payments_count": int(p.get("late_payments_count", 0)),
                    "nps_score": int(p.get("nps_score", 8)),
                    "has_tech_support": bool(p.get("has_tech_support", True)),
                    "usage_trend_pct": float(p.get("usage_trend_pct", 5.0))
                }
            })
        if db_accounts:
            save_accounts_batch(db_accounts, owner_email=user.get("email"))
            if user.get("sub"):
                from app.tenant_vault import append_audit_log

                append_audit_log(
                    str(user["sub"]),
                    "batch_csv_scored",
                    f"Scored and persisted {len(db_accounts)} accounts from {sanitize_string(file.filename or 'upload.csv', 80)}",
                )

        return results
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to process CSV: {str(e)}") from e

@app.get("/api/cohort/template")
def get_cohort_template():
    csv_template = (
        "customer_id,company_name,tenure_months,monthly_charges,contract_type,payment_method,support_tickets_90d,feature_adoption_rate,late_payments_count,nps_score,has_tech_support,usage_trend_pct\n"
    )
    return Response(
        content=csv_template,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=kairon_cohort_template.csv"}
    )

@app.post("/api/cohort/load-enterprise-sample")
def load_enterprise_sample(user: dict = Depends(require_user)):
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
            "risk_color": p.get("risk_color", "#7e22ce"),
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
        save_accounts_batch(db_accounts, owner_email=user.get("email"))

    return results

@app.post("/api/model/retrain")
def retrain_model(_: dict = Depends(require_user)):
    try:
        metadata = train_and_save_pipeline(force_regenerate=True)
        reset_artifact_cache()
        reset_eval_cache()
        reset_transparency_cache()
        reset_segmentation_cache()
        reset_survival_cache()
        reset_anomaly_cache()
        return {
            "status": "success",
            "message": "Model retrained and benchmarked successfully.",
            "metrics": metadata
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


@app.post("/api/ai/resolve", response_model=AIAssistantResolution)
def ai_resolve_problem(request: AIAssistantRequest, _: dict = Depends(require_user)):
    try:
        return resolve_customer_issue(request)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


@app.post("/api/ai/copilot", response_model=RetentionCopilotResponse)
def ai_retention_copilot(
    request: RetentionCopilotRequest,
    raw_request: Request,
    user: dict = Depends(require_user),
):
    client_ip = _get_client_ip(raw_request)
    if not rate_limiter.is_allowed(f"copilot:{user.get('email', client_ip)}"):
        raise HTTPException(status_code=429, detail="Copilot rate limit exceeded. Please wait briefly.")
    return answer_copilot_query(request.query, owner_email=user.get("email", ""))


class CopilotStreamBody(BaseModel):
    prompt: str
    provider: str = "auto"


class CopilotKeyBody(BaseModel):
    provider: str
    api_key: str


class CopilotApproveBody(BaseModel):
    action_id: str
    customer_id: str = ""
    payload: dict = {}


@app.get("/api/ai/copilot/status")
def ai_copilot_status(user: dict = Depends(require_user)):
    email = user.get("email", "")
    return {
        "providers": get_provider_status(email),
        "connectors": list_user_connectors(email),
    }


@app.post("/api/ai/copilot/stream")
async def ai_copilot_stream(
    body: CopilotStreamBody,
    raw_request: Request,
    user: dict = Depends(require_user),
):
    email = user.get("email", "")
    if not rate_limiter.is_allowed(f"copilot:{email or _get_client_ip(raw_request)}"):
        raise HTTPException(status_code=429, detail="Copilot rate limit exceeded.")
    return await stream_copilot_response(email, body.prompt, body.provider)


@app.post("/api/ai/copilot/provider-key")
def ai_copilot_save_key(body: CopilotKeyBody, user: dict = Depends(require_user)):
    try:
        save_tenant_provider_key(user.get("email", ""), body.provider, body.api_key)
        return {"status": "saved", "provider": body.provider.lower()}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@app.post("/api/ai/copilot/approve")
def ai_copilot_approve_action(body: CopilotApproveBody, user: dict = Depends(require_user)):
    email = user.get("email", "")
    from app.tenant_vault import append_audit_log
    append_audit_log(email, "copilot_action_approved", f"{body.action_id}:{body.customer_id}")
    return {"status": "approved", "action_id": body.action_id, "customer_id": body.customer_id}


@app.get("/api/connectors")
def api_list_connectors(user: dict = Depends(require_user)):
    return {"connectors": list_user_connectors(user.get("email", ""))}


@app.post("/api/connectors/{connector_id}/connect")
def api_connect_plugin(connector_id: str, config: dict, user: dict = Depends(require_user)):
    try:
        return connect_plugin(user.get("email", ""), connector_id, config)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@app.post("/api/connectors/{connector_id}/disconnect")
def api_disconnect_plugin(
    connector_id: str,
    delete_synced_data: bool = False,
    user: dict = Depends(require_user),
):
    return disconnect_plugin(user.get("email", ""), connector_id, delete_synced_data=delete_synced_data)


@app.get("/api/mcp/manifest")
def api_mcp_manifest(user: dict = Depends(require_user)):
    return {"server": "kairon-mcp", "version": "1.0.0", "read_only": True, "tools": MCP_TOOLS}


@app.post("/api/mcp/oauth/authorize")
def api_mcp_authorize(body: dict, user: dict = Depends(require_user)):
    challenge = str(body.get("code_challenge") or "")
    if not challenge:
        raise HTTPException(status_code=400, detail="PKCE code_challenge required.")
    return {"token": issue_pkce_challenge_token(user.get("email", ""), challenge), "scope": "kairon:read"}


@app.post("/api/mcp/tools/call")
def api_mcp_call_tool(body: dict, user: dict = Depends(require_user)):
    try:
        return call_scoped_mcp_tool(
            user.get("email", ""),
            str(body.get("name") or ""),
            dict(body.get("arguments") or {}),
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


# ==========================================
# Database & Workspace Persistence Endpoints
# ==========================================

@app.get("/api/accounts")
def list_accounts(user: dict = Depends(require_user)):
    return get_all_accounts(owner_email=user.get("email"))

@app.post("/api/accounts")
def create_account(account: dict, user: dict = Depends(require_user)):
    try:
        return save_account(account, owner_email=user.get("email"))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e

@app.delete("/api/accounts/{account_id}")
def remove_account(account_id: str, user: dict = Depends(require_user)):
    deleted = delete_account(account_id, owner_email=user.get("email"))
    return {"success": deleted}

@app.delete("/api/accounts")
def remove_all_accounts(user: dict = Depends(require_user)):
    clear_all_accounts(owner_email=user.get("email"))
    return {"success": True}

@app.get("/api/reviews/{account_id}/notes")
def get_account_notes(account_id: str, user: dict = Depends(require_user)):
    return get_notes_for_account(account_id, owner_email=user.get("email"))

@app.post("/api/reviews/{account_id}/notes")
def add_account_note(account_id: str, note_data: dict, user: dict = Depends(require_user)):
    note_data["account_id"] = account_id
    return save_note(note_data, owner_email=user.get("email"))

@app.get("/api/workspace")
def get_workspace(user: dict = Depends(require_user)):
    clean_email = (user.get("email") or "").strip().lower()
    scoped_key = f"workspace_name:{clean_email}" if clean_email else "workspace_name"
    default_ws = user.get("workspace_name") or "My Workspace"
    return {"workspace_name": get_workspace_setting(scoped_key, default_ws)}

@app.post("/api/workspace")
def update_workspace(data: dict, user: dict = Depends(require_user)):
    name = sanitize_string(str(data.get("workspace_name", "")), max_len=120)
    clean_email = (user.get("email") or "").strip().lower()
    scoped_key = f"workspace_name:{clean_email}" if clean_email else "workspace_name"
    if name:
        set_workspace_setting(scoped_key, name)
    return {"workspace_name": name}


@app.get("/api/workspace/preferences")
def get_workspace_preferences(user: dict = Depends(require_user)):
    clean_email = (user.get("email") or "").strip().lower()
    prefs_key = f"prefs:{clean_email}" if clean_email else "prefs"
    defaults = {
        "fn_cost_usd": 1200.0,
        "fp_cost_usd": 150.0,
        "alert_risk_threshold_pct": 65,
        "table_density": "comfortable",
        "sidebar_pinned": False,
    }
    raw = get_workspace_setting(prefs_key)
    if raw:
        try:
            loaded = json.loads(raw)
            if isinstance(loaded, dict):
                defaults.update(loaded)
        except Exception:
            pass
    return defaults


@app.put("/api/workspace/preferences")
def save_workspace_preferences(req: WorkspacePreferencesPayload, user: dict = Depends(require_user)):
    clean_email = (user.get("email") or "").strip().lower()
    prefs_key = f"prefs:{clean_email}" if clean_email else "prefs"
    current = get_workspace_preferences(user)
    if req.fn_cost_usd is not None:
        current["fn_cost_usd"] = round(max(10.0, min(float(req.fn_cost_usd), 500000.0)), 2)
    if req.fp_cost_usd is not None:
        current["fp_cost_usd"] = round(max(1.0, min(float(req.fp_cost_usd), 50000.0)), 2)
    if req.alert_risk_threshold_pct is not None:
        current["alert_risk_threshold_pct"] = max(20, min(int(req.alert_risk_threshold_pct), 95))
    if req.table_density in ("comfortable", "compact"):
        current["table_density"] = req.table_density
    if req.sidebar_pinned is not None:
        current["sidebar_pinned"] = bool(req.sidebar_pinned)
    set_workspace_setting(prefs_key, json.dumps(current))
    return current


@app.get("/api/workflows")
def list_workflows(user: dict = Depends(require_user)):
    return get_all_workflows(owner_email=user.get("email"))


@app.put("/api/workflows/{account_id}")
def save_workflow(account_id: str, payload: WorkflowUpdatePayload, user: dict = Depends(require_user)):
    return upsert_workflow(
        account_id,
        payload.model_dump(exclude_none=True),
        owner_email=user.get("email"),
    )


@app.get("/api/predictions/history")
def list_prediction_history(limit: int = 20, user: dict = Depends(require_user)):
    return get_prediction_history(limit=limit, owner_email=user.get("email"))


# ==========================================
# SPA Fallback for Built Frontend Pages
# ==========================================

@app.get("/{full_path:path}")
async def serve_frontend_spa(full_path: str):
    # Don't intercept API or docs routes
    if full_path.startswith("api") or full_path.startswith("docs") or full_path.startswith("openapi.json"):
        raise HTTPException(status_code=404, detail="Not Found")

    real_dist = os.path.realpath(dist_dir)
    file_path = os.path.realpath(os.path.join(real_dist, full_path))
    if file_path.startswith(real_dist + os.sep) and os.path.isfile(file_path):
        if full_path in ("sw.js", "index.html", "manifest.webmanifest"):
            return FileResponse(file_path, headers=NO_CACHE_HEADERS)
        return FileResponse(file_path)
    
    index_path = os.path.join(dist_dir, "index.html")
    if os.path.isfile(index_path):
        return FileResponse(index_path, headers=NO_CACHE_HEADERS)
    
    raise HTTPException(status_code=404, detail="Page not found")



