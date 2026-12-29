from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app


def test_auth_before_parsing(monkeypatch):
    with TestClient(app) as public:
        assert public.get("/healthz").status_code == 200
        for route in ["reports/weekly/send", "ai/insights", "rules/translate", "trades/parse-csv", "trades/ready"]:
            assert public.post("/api/v1/" + route, content="invalid").status_code == 401
        monkeypatch.setattr(settings, "analytics_service_key", "")
        assert public.post("/api/v1/reports/weekly/send").status_code == 401


def test_size_and_private_errors(client):
    url = "/api/v1/reports/weekly/send"
    assert client.post(url, content=b"a" * (4 * 1024**2 + 1)).status_code == 413
    response = client.post(url, json={"to_email": "private@example.org"})
    assert response.status_code == 422
    assert "private@example.org" not in response.text
