import os
from typing import Generator

import pytest
from fastapi.testclient import TestClient as BaseClient

# Tests must never send trade statistics or mail using developer credentials.
TEST_KEY = "test-only-" + "a" * 32
os.environ.update(WORKER_DATABASE_URL="", SENTRY_DSN="", ANALYTICS_SERVICE_KEY=TEST_KEY, CRON_SECRET="b" * 32,
                  RESEND_API_KEY="", GEMINI_API_KEY="", ANTHROPIC_API_KEY="", GROQ_API_KEY="", AI_PROVIDER="auto")

from app.main import app  # noqa: E402


class TestClient(BaseClient):
    __test__ = False

    def __init__(self, application):
        super().__init__(application, headers={"X-Analytics-Key": TEST_KEY})


@pytest.fixture
def client() -> Generator[TestClient, None, None]:
    with TestClient(app) as test_client:
        yield test_client
