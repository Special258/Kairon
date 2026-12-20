from fastapi.testclient import TestClient

from app.main import app
from app.segmentation import KMEANS_BUNDLE_PATH, get_portfolio_segmentation
from tests.test_api import DEMO_HEADERS

client = TestClient(app)


def test_kmeans_sweep_and_unique_personas() -> None:
    res = get_portfolio_segmentation()
    assert KMEANS_BUNDLE_PATH.exists()
    assert res["chosen_k"] == 4
    assert 0.35 <= res["selected_silhouette_score"] <= 0.60
    assert [pt["k"] for pt in res["k_selection_sweep"]] == [2, 3, 4, 5, 6]
    names = [p["persona_name"] for p in res["personas"]]
    assert len(names) == 4
    assert len(set(names)) == 4


def test_segmentation_endpoint_assigns_portfolio_accounts() -> None:
    unauth = client.get("/api/portfolio/segmentation")
    assert unauth.status_code == 401

    acc1 = {
        "id": "seg_test_1",
        "customer_id": "SEG-001",
        "company_name": "Fragile Startup Inc",
        "monthly_charges": 95.0,
        "churn_probability": 62.0,
        "risk_tier": "High",
        "risk_color": "#E4572E",
        "revenue_at_risk": 706.8,
        "estimated_clv": 1140.0,
        "profile": {
            "tenure_months": 3,
            "monthly_charges": 95.0,
            "contract_type": "Month-to-Month",
            "feature_adoption_rate": 20.0,
        },
    }
    acc2 = {
        "id": "seg_test_2",
        "customer_id": "SEG-002",
        "company_name": "Loyal Enterprise Co",
        "monthly_charges": 88.0,
        "churn_probability": 8.0,
        "risk_tier": "Low",
        "risk_color": "#135c47",
        "revenue_at_risk": 84.5,
        "estimated_clv": 2904.0,
        "profile": {
            "tenure_months": 60,
            "monthly_charges": 88.0,
            "contract_type": "Two-Year",
            "feature_adoption_rate": 75.0,
        },
    }
    assert client.post("/api/accounts", json=acc1, headers=DEMO_HEADERS).status_code == 200
    assert client.post("/api/accounts", json=acc2, headers=DEMO_HEADERS).status_code == 200

    try:
        resp = client.get("/api/portfolio/segmentation", headers=DEMO_HEADERS)
        assert resp.status_code == 200
        data = resp.json()
        assert data["total_portfolio_accounts"] >= 2
        assigned_sum = sum(p["portfolio_count"] for p in data["personas"])
        assert assigned_sum == data["total_portfolio_accounts"]
    finally:
        client.delete("/api/accounts/seg_test_1", headers=DEMO_HEADERS)
        client.delete("/api/accounts/seg_test_2", headers=DEMO_HEADERS)
