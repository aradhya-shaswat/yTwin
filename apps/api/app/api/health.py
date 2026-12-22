"""Health check endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Request
from yt_dlp import version as ytdlp_version

from app import __version__
from app.config import Settings
from app.models.youtube import HealthResponse

router = APIRouter(prefix="/api/v1", tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def get_health(request: Request) -> HealthResponse:
    settings: Settings = request.app.state.settings
    runtime_name, runtime_path = settings.resolve_js_runtime()
    return HealthResponse(
        status="ok",
        service=settings.service_name,
        version=__version__,
        deploymentMode="serverless",
        ytDlpVersion=ytdlp_version.__version__,
        jsRuntimeAvailable=bool(runtime_name and runtime_path),
        jsRuntimeName=runtime_name,
        maxDurationSeconds=settings.max_duration_seconds,
        maxMediaBytes=settings.max_media_bytes,
        functionMaxDurationSeconds=settings.function_max_duration_seconds,
        streamTimeoutSeconds=settings.stream_timeout_seconds,
    )
