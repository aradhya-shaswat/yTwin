"""FastAPI application factory for the serverless yTwin YouTube acquisition API."""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import __version__
from app.api.health import router as health_router
from app.api.youtube import YouTubeBackend
from app.api.youtube import router as youtube_router
from app.config import Settings, get_settings
from app.errors import ApiError
from app.logging_setup import configure_logging, log_event
from app.security.rate_limit import SlidingWindowRateLimiter
from app.services.youtube import YouTubeService

logger = logging.getLogger(__name__)


def create_app(
    settings: Settings | None = None,
    youtube_service: YouTubeBackend | None = None,
) -> FastAPI:
    cfg = settings or get_settings()
    configure_logging(cfg.log_level)

    service: YouTubeBackend = youtube_service or YouTubeService(cfg)
    inspect_limiter = SlidingWindowRateLimiter(cfg.rate_limit_inspect_per_minute)
    stream_limiter = SlidingWindowRateLimiter(cfg.rate_limit_stream_per_minute)

    app = FastAPI(
        title="yTwin Acquisition API",
        version=__version__,
        docs_url="/api/docs" if cfg.environment != "production" else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if cfg.environment != "production" else None,
    )

    app.state.settings = cfg
    app.state.youtube_service = service
    app.state.inspect_limiter = inspect_limiter
    app.state.stream_limiter = stream_limiter

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_origin_regex=cfg.cors_origin_regex,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
        expose_headers=[
            "Content-Length",
            "Content-Disposition",
            "X-yTwin-Video-Id",
            "X-yTwin-Title",
            "X-yTwin-Uploader",
            "X-yTwin-Container",
            "X-yTwin-Codec",
            "X-yTwin-Duration",
            "X-yTwin-Sample-Rate",
            "X-yTwin-Channels",
        ],
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next: object) -> JSONResponse:
        response = await call_next(request)  # type: ignore[operator]
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        return response

    @app.exception_handler(ApiError)
    async def handle_api_error(_request: Request, exc: ApiError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": exc.to_payload()},
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request,
        _exc: RequestValidationError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=400,
            content={
                "error": {
                    "code": "INVALID_URL",
                    "message": "The request payload is missing required fields or is invalid.",
                    "retryable": False,
                }
            },
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, exc: Exception) -> JSONResponse:
        log_event(
            logger,
            logging.ERROR,
            "unhandled_api_error",
            error_type=type(exc).__name__,
        )
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "code": "INTERNAL_ERROR",
                    "message": "An unexpected error occurred in the acquisition service.",
                    "retryable": True,
                }
            },
        )

    app.include_router(health_router)
    app.include_router(youtube_router)
    return app


app = create_app()
