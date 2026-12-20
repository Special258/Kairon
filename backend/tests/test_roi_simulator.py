from fastapi.testclient import TestClient

from app.main import app
from app.roi_simulator import EVAL_CACHE_PATH, simulate_threshold_roi
from tests.test_api import DEMO_HEADERS

client = TestClient(app)


def test_threshold_roi_cache_and_bayes_consistency() -> None:
    res = simulate_threshold_roi(customer_value_usd=1200.0, retention_offer_cost_usd=150.0)
    assert EVAL_CACHE_PATH.exists()
    assert res["evaluated_sample_count"] == 1409
    assert 0.05 <= res["optimal_threshold"] <= 0.25
    assert abs(res["bayes_theoretical_threshold"] - 0.111) <= 0.002
    assert res["min_total_cost_usd"] < res["naive_050_cost_usd"]
    assert res["expected_savings_vs_050_usd"] > 50_000.0
    assert len(res["cost_curve"]) >= 18


def test_threshold_roi_monotonic_cost_shift() -> None:
    low_offer = simulate_threshold_roi(customer_value_usd=5000.0, retention_offer_cost_usd=100.0)
    high_offer = simulate_threshold_roi(customer_value_usd=1200.0, retention_offer_cost_usd=500.0)
    # Much higher offer cost vs customer value should push the optimal threshold upward
    assert high_offer["optimal_threshold"] > low_offer["optimal_threshold"]


def test_threshold_roi_endpoint_auth_and_response() -> None:
    unauth = client.post("/api/model/threshold-roi", json={"customer_value_usd": 1200, "retention_offer_cost_usd": 150})
    assert unauth.status_code == 401

    resp = client.post(
        "/api/model/threshold-roi",
        json={"customer_value_usd": 5000.0, "retention_offer_cost_usd": 350.0},
        headers=DEMO_HEADERS,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["evaluated_sample_count"] == 1409
    assert data["expected_savings_vs_050_usd"] >= 0.0
    assert len(data["cost_curve"]) >= 18
