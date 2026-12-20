from fastapi.testclient import TestClient

from app.main import app
from app.model_transparency import get_model_transparency_report

client = TestClient(app)


def test_transparency_report_fairness_slices_and_provenance() -> None:
    report = get_model_transparency_report()
    assert "IBM Telco" in report["data_source"]["name"]
    assert report["data_source"]["training_rows"] == 5634
    assert report["data_source"]["held_out_test_rows"] == 1409
    assert len(report["limitations"]) >= 2

    dims = {d["dimension_key"]: d for d in report["fairness_dimensions"]}
    assert {"contract_type", "spend_tier", "payment_method", "has_tech_support"} <= set(dims.keys())

    # Held-out test counts across each fairness dimension must sum strictly to 1,409
    for dim in dims.values():
        assert sum(int(s["count"]) for s in dim["slices"]) == 1409
        for sl in dim["slices"]:
            assert 0.0 <= sl["brier_score"] <= 0.35
            assert sl["calibration_gap_pts"] >= 0.0


def test_transparency_endpoint_http_200() -> None:
    resp = client.get("/api/model/transparency")
    assert resp.status_code == 200
    body = resp.json()
    assert body["data_source"]["held_out_test_rows"] == 1409
    assert "roc_auc" in body["metrics_with_ci"]["confidence_intervals_95"]
    assert len(body["fairness_dimensions"]) == 4
