"""These tests must stay green after the stub is replaced. Add engine tests in separate files."""
import json

from fastapi.testclient import TestClient

from app.contracts import CONTRACTS_DIR, schema_errors
from app.main import app

client = TestClient(app)


def example() -> dict:
    return json.loads((CONTRACTS_DIR / "fixtures" / "underwriting-request.example.json").read_text())


def test_health():
    assert schema_errors("HealthResponse", client.get("/health").json()) == []


def test_example_request_yields_valid_result():
    response = client.post("/v1/underwrite", json=example())
    assert response.status_code == 200, response.text
    body = response.json()
    assert schema_errors("UnderwritingResult", body) == []
    assert body["requestId"] == example()["requestId"]
    expected = sum(len(c["offers"]) for c in example()["candidates"])
    assert len(body["evaluations"]) == expected


def test_rejects_invalid_request():
    response = client.post("/v1/underwrite", json={"schemaVersion": "1.0"})
    assert response.status_code == 400
    assert schema_errors("ApiError", response.json()) == []


def test_rejects_unordered_estimate():
    request = example()
    request["processes"][0]["monthlyDemandUnits"]["low"] = 10**9
    assert client.post("/v1/underwrite", json=request).status_code == 400


def test_rejects_other_major_version():
    response = client.post("/v1/underwrite", json={**example(), "schemaVersion": "2.0"})
    assert response.json()["error"]["code"] == "unsupported_schema_version"
