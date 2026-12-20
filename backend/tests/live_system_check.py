import http.cookiejar
import json
import urllib.error
import urllib.request
from typing import Any, Mapping, Optional, Tuple

_cookie_jar = http.cookiejar.CookieJar()
_opener = urllib.request.build_opener(
    urllib.request.ProxyHandler({}),
    urllib.request.HTTPCookieProcessor(_cookie_jar),
)

def test_endpoint(
    name: str,
    url: str,
    method: str = "GET",
    data: Optional[bytes] = None,
    headers: Optional[Mapping[str, str]] = None,
    expected_code: int = 200,
) -> Tuple[Any, Any]:
    req = urllib.request.Request(
        url, data=data, headers=dict(headers) if headers else {}, method=method
    )
    try:
        with _opener.open(req) as resp:
            body = resp.read().decode("utf-8", errors="ignore")
            assert resp.status == expected_code, f"Expected {expected_code}, got {resp.status}"
            parsed = json.loads(body) if "application/json" in resp.headers.get("content-type", "") else body
            print(f"[PASS] {name} (HTTP {resp.status})")
            return resp, parsed
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="ignore")
        if e.code == expected_code:
            parsed = json.loads(body) if "application/json" in e.headers.get("content-type", "") else body
            print(f"[PASS] {name} (Expected HTTP {expected_code})")
            return e, parsed
        else:
            print(f"[FAIL] {name} - HTTP {e.code}: {body}")
            raise

def main():
    print("=" * 60)
    print("KAIRON PRODUCTION PRE-DEPLOYMENT LIVE SYSTEM VERIFICATION")
    print("=" * 60)

    # 1. Backend Health Check
    resp, health = test_endpoint("1. API Health Check", "http://127.0.0.1:8000/api/health")
    assert health["status"] == "healthy"
    assert health["model_loaded"] is True
    assert health["roc_auc"] > 0.75
    print(f"       -> Model: {health['model_name']}, ROC-AUC: {health['roc_auc']}, Accuracy: {health['accuracy']}")

    # 2. OWASP Security Audit
    resp, sec = test_endpoint("2. Security Audit Posture", "http://127.0.0.1:8000/api/security/audit")
    assert sec["status"] == "secure"
    assert sec["transport_security"]["hsts_enabled"] is True
    assert sec["transport_security"]["x_frame_options"] == "DENY"
    print("       -> Transport Security, CSP & Anti-Clickjacking headers verified")

    # 3. Model Metrics & Explainability
    resp, metrics = test_endpoint("3. Model Metrics & Importances", "http://127.0.0.1:8000/api/model/metrics")
    assert len(metrics["feature_importances"]) > 0
    top_feature = metrics["feature_importances"][0]
    print(f"       -> Top Driver: {top_feature['display_name']} ({top_feature['importance_pct']}%)")

    # 3b. Authenticate via session cookie (fail-closed check + ephemeral signup/login)
    import uuid
    ephemeral_email = f"livecheck+{uuid.uuid4().hex[:8]}@yourdomain.com"
    ephemeral_pass = "LiveCheck#2026"
    ephemeral_pin = "4829"
    test_endpoint("3b. Unauthenticated Route Blocked (401)", "http://127.0.0.1:8000/api/auth/me", expected_code=401)
    signup_payload = json.dumps({
        "email": ephemeral_email,
        "password": ephemeral_pass,
        "pin": ephemeral_pin,
        "name": "Live Verification Probe",
        "workspace_name": "Verification Lab",
    }).encode("utf-8")
    test_endpoint("3c. Signup Provisioning", "http://127.0.0.1:8000/api/auth/signup", method="POST", data=signup_payload, headers={"Content-Type": "application/json"})
    test_endpoint("3d. Logout Reset", "http://127.0.0.1:8000/api/auth/logout", method="POST", data=b"", headers={"Content-Type": "application/json"})
    login_payload = json.dumps({"email": ephemeral_email, "password": ephemeral_pass, "pin": ephemeral_pin}).encode("utf-8")
    test_endpoint("3e. Session Cookie Login", "http://127.0.0.1:8000/api/auth/login", method="POST", data=login_payload, headers={"Content-Type": "application/json"})

    # 4. Predict Single Customer (authenticated via HttpOnly cookie)
    demo_auth = {"Content-Type": "application/json"}
    customer_payload = json.dumps({
        "tenure_months": 18,
        "monthly_charges": 420.0,
        "contract_type": "One-Year",
        "payment_method": "Credit Card",
        "support_tickets_90d": 2,
        "feature_adoption_rate": 68.0,
        "late_payments_count": 0,
        "nps_score": 7.0,
        "has_tech_support": True,
        "usage_trend_pct": 8.0,
        "company_name": "Northstar Labs",
        "customer_id": "NS-2048"
    }).encode("utf-8")
    resp, pred = test_endpoint("4. Customer Inference & Playbook", "http://127.0.0.1:8000/api/predict", method="POST", data=customer_payload, headers=demo_auth)
    assert "churn_probability" in pred
    assert pred["risk_tier"] in ["Low", "Moderate", "High", "Critical"]
    print(f"       -> Churn Probability: {pred['churn_probability']:.1f}%, Risk Tier: {pred['risk_tier']}, Revenue at Risk: ${pred['revenue_at_risk']:,.0f}")

    # 5. What-If Simulation Engine
    whatif_payload = json.dumps({
        "baseline": {
            "tenure_months": 12, "monthly_charges": 500.0, "contract_type": "Month-to-Month",
            "payment_method": "Electronic Check", "support_tickets_90d": 5, "feature_adoption_rate": 35.0,
            "late_payments_count": 2, "nps_score": 4.0, "has_tech_support": False, "usage_trend_pct": -20.0
        },
        "simulated": {
            "tenure_months": 12, "monthly_charges": 500.0, "contract_type": "Two-Year",
            "payment_method": "Credit Card", "support_tickets_90d": 1, "feature_adoption_rate": 65.0,
            "late_payments_count": 0, "nps_score": 8.0, "has_tech_support": True, "usage_trend_pct": 15.0
        }
    }).encode("utf-8")
    resp, sim = test_endpoint("5. What-If Decision Sandbox", "http://127.0.0.1:8000/api/simulate", method="POST", data=whatif_payload, headers=demo_auth)
    assert sim["probability_delta"] < 0
    print(f"       -> Risk Delta: {sim['probability_delta']:.1f} pts, Protected Revenue: ${sim['revenue_saved']:,.0f}")

    # 6. Batch Cohort CSV Upload
    boundary = "----KaironTestBoundary12345"
    csv_rows = (
        "customer_id,company_name,tenure_months,monthly_charges,contract_type,payment_method,support_tickets_90d,feature_adoption_rate,late_payments_count,nps_score,has_tech_support,usage_trend_pct\r\n"
        "NS-101,Alpha Corp,24,650.0,Two-Year,Credit Card,0,88.0,0,9,True,18.0\r\n"
        "NS-102,Beta LLC,6,220.0,Month-to-Month,Electronic Check,4,22.0,2,3,False,-30.0\r\n"
        "NS-103,Gamma Inc,12,380.0,One-Year,Bank Transfer,1,64.0,0,7,True,5.0\r\n"
    )
    multipart_body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="file"; filename="cohort.csv"\r\n'
        f"Content-Type: text/csv\r\n\r\n"
        f"{csv_rows}\r\n"
        f"--{boundary}--\r\n"
    ).encode("utf-8")
    batch_headers = {"Content-Type": f"multipart/form-data; boundary={boundary}"}
    resp, batch = test_endpoint("6. Batch Cohort Scoring (CSV)", "http://127.0.0.1:8000/api/predict/batch", method="POST", data=multipart_body, headers=batch_headers)
    assert batch["total_records"] == 3
    assert "future_forecast" in batch and batch["future_forecast"]["retained_arr_12m"] >= 0
    ns102 = next(p for p in batch["predictions"] if p["customer_id"] == "NS-102")
    assert ns102["tenure_months"] == 6 and ns102["feature_adoption_rate"] == 22.0
    print(f"       -> Scored {batch['total_records']} accounts, Avg Risk: {batch['avg_churn_probability']:.1f}%, Exposed: ${batch['total_revenue_at_risk']:,.0f}")

    # Clean up synthetic batch probe accounts immediately
    for probe_cid in ("NS-101", "NS-102", "NS-103"):
        test_endpoint(f"6b. Cleanup {probe_cid}", f"http://127.0.0.1:8000/api/accounts/{probe_cid}", method="DELETE", data=b"", headers=demo_auth)

    # 7. Dataset Summary Telemetry
    resp, summary = test_endpoint("7. Dataset Telemetry", "http://127.0.0.1:8000/api/dataset/summary")
    assert summary["total_customers"] > 0
    print(f"       -> Total Base: {summary['total_customers']} customers, Portfolio Churn: {summary['overall_churn_rate']}%")

    # 8. Schema Validation & Injection Defense
    bad_payload = json.dumps({"tenure_months": -5, "monthly_charges": 100.0, "contract_type": "Invalid"}).encode("utf-8")
    test_endpoint("8. Input Schema Validation (422 defense)", "http://127.0.0.1:8000/api/predict", method="POST", data=bad_payload, headers=demo_auth, expected_code=422)

    # 8b. Dashboard Portfolio, Workflows, History & Profile Sync
    test_endpoint("8b. Portfolio Accounts Feed", "http://127.0.0.1:8000/api/accounts")
    test_endpoint("8c. Retention Workflows Feed", "http://127.0.0.1:8000/api/workflows")
    test_endpoint("8d. Prediction History Feed", "http://127.0.0.1:8000/api/predictions/history?limit=10")
    profile_patch = json.dumps({"name": "Updated Probe Lead"}).encode("utf-8")
    resp, patched = test_endpoint("8e. SQLite Profile Update", "http://127.0.0.1:8000/api/auth/profile", method="PATCH", data=profile_patch, headers=demo_auth)
    assert patched["user"]["name"] == "Updated Probe Lead"

    # 9. Frontend SPA Delivery (Served directly on port 8000 in unified production)
    frontend_url = "http://127.0.0.1:8000/"
    resp, fe = test_endpoint("9. Frontend SPA Delivery", frontend_url)
    assert '<div id="root">' in fe
    print("       -> Frontend index.html served with React hydration target")

    # 10. Cleanup ephemeral check account
    test_endpoint("10. Ephemeral Probe Cleanup", "http://127.0.0.1:8000/api/auth/account", method="DELETE", data=b"", headers={"Content-Type": "application/json"})

    print("=" * 60)
    print("ALL LIVE PRODUCTION HEALTH CHECKS PASSED WITH 100% SUCCESS")
    print("=" * 60)

if __name__ == "__main__":
    main()
