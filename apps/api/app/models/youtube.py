"""Pydantic v2 request and response schemas aligned with @ytwin/shared-types."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class CamelModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True, serialize_by_alias=True)


class ApiErrorPayloadModel(CamelModel):
    code: str
    message: str
    retryable: bool = False


class ApiErrorResponse(CamelModel):
    error: ApiErrorPayloadModel


class HealthResponse(CamelModel):
    status: Literal["ok", "degraded"]
    service: str
    version: str
    deployment_mode: Literal["serverless"] = Field(default="serverless", alias="deploymentMode")
    yt_dlp_version: str = Field(alias="ytDlpVersion")
    js_runtime_available: bool = Field(alias="jsRuntimeAvailable")
    js_runtime_name: str | None = Field(alias="jsRuntimeName")
    max_duration_seconds: int = Field(alias="maxDurationSeconds")
    max_media_bytes: int = Field(alias="maxMediaBytes")
    function_max_duration_seconds: int = Field(alias="functionMaxDurationSeconds")
    stream_timeout_seconds: int = Field(alias="streamTimeoutSeconds")


class AudioStreamSummary(CamelModel):
    container: str
    codec: str | None = None
    bitrate_kbps: float | None = Field(default=None, alias="bitrateKbps")
    sample_rate_hz: int | None = Field(default=None, alias="sampleRateHz")
    channels: int | None = None
    estimated_bytes: int | None = Field(default=None, alias="estimatedBytes")


class YouTubeInspectRequest(CamelModel):
    url: str = Field(min_length=1, max_length=2048)


class YouTubeInspectResponse(CamelModel):
    video_id: str = Field(alias="videoId")
    canonical_url: str = Field(alias="canonicalUrl")
    title: str
    uploader: str | None = None
    duration_seconds: float | None = Field(default=None, alias="durationSeconds")
    thumbnail_url: str | None = Field(default=None, alias="thumbnailUrl")
    source_status: Literal["available", "live", "unavailable"] = Field(alias="sourceStatus")
    audio: AudioStreamSummary | None = None
    within_limits: bool = Field(alias="withinLimits")
    limit_warning: str | None = Field(default=None, alias="limitWarning")


class YouTubeStreamRequest(CamelModel):
    url: str = Field(min_length=1, max_length=2048)
