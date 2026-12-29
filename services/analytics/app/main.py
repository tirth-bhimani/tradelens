from secrets import compare_digest

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import settings
from app.monitoring.sentry import monitor
from app.routers import ai_insights, behavior, health, metrics, reconciliation, reports, rules, upload


class ServiceGuard:
    """Authenticate before consuming uploads and bound streaming bodies without trusting Content-Length."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request = Request(scope)
        key = settings.analytics_service_key
        supplied = request.headers.get("x-analytics-key", "")
        if not (request.method == "GET" and scope["path"] == "/healthz"):
            if len(key.strip()) < 32 or not compare_digest(key.encode(), supplied.encode()):
                await JSONResponse({"detail": "Unauthorized"}, 401)(scope, receive, send)
                return

        limit = (32 if scope["path"].startswith("/api/v1/trades/") else 4) * 1024 * 1024
        size = 0

        async def limited() -> Message:
            nonlocal size
            message = await receive()
            size += len(message.get("body", b""))
            if size > limit:
                raise HTTPException(413, "Request too large")
            return message

        await self.app(scope, limited, send)


def create_app() -> FastAPI:
    """Application factory for TradeLens Analytics Service."""
    # Initialize error telemetry & monitoring
    monitor.init(
        dsn=settings.sentry_dsn,
        environment=settings.environment,
        sample_rate=settings.sentry_traces_sample_rate,
    )

    app = FastAPI(
        title="TradeLens Analytics Service",
        description="Deterministic P&L, behavioral leak metrics, and rule replay engine",
        version=settings.version,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )

    # Only the Next.js server calls analytics. Browser CORS is unnecessary.
    app.add_middleware(ServiceGuard)

    @app.exception_handler(RequestValidationError)
    async def invalid_input(request: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse({"detail": "Invalid request data"}, 422, headers={"Cache-Control": "no-store"})

    # Register routers
    app.include_router(health.router)
    app.include_router(upload.router)
    app.include_router(reconciliation.router)
    app.include_router(metrics.router)
    app.include_router(behavior.router)
    app.include_router(ai_insights.router)
    app.include_router(rules.router)
    app.include_router(reports.router)

    return app


app = create_app()
