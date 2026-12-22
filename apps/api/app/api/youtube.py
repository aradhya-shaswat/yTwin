"""Request-scoped YouTube inspection and direct binary streaming endpoints."""

from __future__ import annotations

import asyncio
import logging
import re
import time
from collections.abc import AsyncIterator
from typing import Protocol
from urllib.parse import quote, urljoin

import httpx
from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from app.config import Settings
from app.errors import ApiError
from app.logging_setup import log_event
from app.models.youtube import (
    YouTubeInspectRequest,
    YouTubeInspectResponse,
    YouTubeStreamRequest,
)
from app.security.rate_limit import SlidingWindowRateLimiter, extract_client_ip
from app.security.url_validator import ValidatedYouTubeUrl, validate_youtube_url
from app.services.extraction import validate_upstream_media_url
from app.services.youtube import ResolvedAudioStream

router = APIRouter(prefix="/api/v1/youtube", tags=["youtube"])
logger = logging.getLogger(__name__)

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")
_MAX_REDIRECTS = 3


class YouTubeBackend(Protocol):
    def inspect(self, validated: ValidatedYouTubeUrl) -> YouTubeInspectResponse: ...

    def resolve_audio_stream(self, validated: ValidatedYouTubeUrl) -> ResolvedAudioStream: ...


def _safe_header_filename(video_id: str, container: str) -> str:
    ext = _SAFE_FILENAME_RE.sub("", container.lower()) or "webm"
    return f"ytwin-{video_id}.{ext}"


def _encode_header_value(raw: str | None, max_len: int = 300) -> str:
    if not raw:
        return ""
    return quote(raw[:max_len], safe="")


async def _open_validated_upstream_stream(
    client: httpx.AsyncClient,
    initial_url: str,
    headers: dict[str, str],
) -> httpx.Response:
    """Open upstream HTTPS stream while validating every redirect hop against SSRF."""
    current_url = validate_upstream_media_url(initial_url)
    for _ in range(_MAX_REDIRECTS + 1):
        req = client.build_request("GET", current_url, headers=headers)
        resp = await client.send(req, stream=True)
        if resp.status_code in {301, 302, 303, 307, 308}:
            location = resp.headers.get("location")
            await resp.aclose()
            if not location:
                raise ApiError(
                    code="ACQUISITION_FAILED",
                    message="Upstream audio redirect lacked a target location.",
                    status_code=502,
                )
            current_url = validate_upstream_media_url(urljoin(current_url, location))
            continue
        return resp
    raise ApiError(
        code="ACQUISITION_FAILED",
        message="Upstream audio source redirected too many times.",
        status_code=502,
    )


@router.post("/inspect", response_model=YouTubeInspectResponse)
async def inspect_youtube_video(
    body: YouTubeInspectRequest,
    request: Request,
) -> YouTubeInspectResponse:
    settings: Settings = request.app.state.settings
    limiter: SlidingWindowRateLimiter = request.app.state.inspect_limiter
    client_ip = extract_client_ip(request, settings.trust_proxy_headers)
    limiter.check(client_ip)

    validated = validate_youtube_url(body.url)
    service: YouTubeBackend = request.app.state.youtube_service
    return await asyncio.to_thread(service.inspect, validated)


@router.post("/stream")
async def stream_youtube_audio(
    body: YouTubeStreamRequest,
    request: Request,
) -> StreamingResponse:
    """Resolve and stream native YouTube audio directly without buffering to disk or RAM."""
    settings: Settings = request.app.state.settings
    limiter: SlidingWindowRateLimiter = request.app.state.stream_limiter
    client_ip = extract_client_ip(request, settings.trust_proxy_headers)
    limiter.check(client_ip)

    validated = validate_youtube_url(body.url)
    service: YouTubeBackend = request.app.state.youtube_service
    resolved = await asyncio.to_thread(service.resolve_audio_stream, validated)

    deadline = time.monotonic() + settings.stream_timeout_seconds
    timeout = httpx.Timeout(
        connect=15.0,
        read=float(settings.yt_dlp_socket_timeout),
        write=30.0,
        pool=15.0,
    )
    client = httpx.AsyncClient(timeout=timeout, follow_redirects=False)

    try:
        upstream = await _open_validated_upstream_stream(
            client,
            resolved.upstream_url,
            resolved.upstream_headers,
        )
    except ApiError:
        await client.aclose()
        raise
    except httpx.TimeoutException as exc:
        await client.aclose()
        raise ApiError(
            code="STREAM_TIMEOUT",
            message="Timed out while connecting to YouTube audio stream.",
            status_code=504,
            retryable=True,
        ) from exc
    except Exception as exc:
        await client.aclose()
        log_event(
            logger,
            logging.ERROR,
            "upstream_stream_open_failed",
            video_id=resolved.video_id,
            error_type=type(exc).__name__,
        )
        raise ApiError(
            code="ACQUISITION_FAILED",
            message="Unable to open YouTube audio stream.",
            status_code=502,
            retryable=True,
        ) from exc

    if upstream.status_code not in {200, 206}:
        status = upstream.status_code
        await upstream.aclose()
        await client.aclose()
        log_event(
            logger,
            logging.WARNING,
            "upstream_stream_rejected",
            video_id=resolved.video_id,
            format_id=resolved.format_id,
            container=resolved.container,
            status_code=status,
        )
        if status == 429:
            raise ApiError(
                code="RATE_LIMITED",
                message="YouTube temporarily rate-limited audio delivery. Try again shortly.",
                status_code=429,
                retryable=True,
            )
        if status == 403:
            raise ApiError(
                code="UNSUPPORTED_SOURCE",
                message=(
                    "YouTube denied access to the requested audio stream from this region or IP."
                ),
                status_code=422,
            )
        raise ApiError(
            code="ACQUISITION_FAILED",
            message="Upstream audio stream returned an unexpected response.",
            status_code=502,
            retryable=True,
        )

    content_length_header = upstream.headers.get("content-length")
    content_length: int | None = None
    if content_length_header and content_length_header.isdigit():
        parsed_len = int(content_length_header)
        if parsed_len > settings.max_media_bytes:
            await upstream.aclose()
            await client.aclose()
            limit_mb = settings.max_media_bytes // (1024 * 1024)
            raise ApiError(
                code="SIZE_LIMIT_EXCEEDED",
                message=f"Audio stream exceeds the {limit_mb} MB maximum size.",
                status_code=413,
            )
        if parsed_len > 0:
            content_length = parsed_len

    max_bytes = settings.max_media_bytes
    chunk_size = settings.stream_chunk_bytes

    async def body_stream() -> AsyncIterator[bytes]:
        sent = 0
        try:
            async for chunk in upstream.aiter_bytes(chunk_size=chunk_size):
                if await request.is_disconnected():
                    log_event(
                        logger,
                        logging.INFO,
                        "stream_client_disconnected",
                        video_id=resolved.video_id,
                        sent_bytes=sent,
                    )
                    break
                if time.monotonic() > deadline:
                    log_event(
                        logger,
                        logging.WARNING,
                        "stream_deadline_reached",
                        video_id=resolved.video_id,
                        sent_bytes=sent,
                    )
                    break
                sent += len(chunk)
                if sent > max_bytes:
                    log_event(
                        logger,
                        logging.WARNING,
                        "stream_size_limit_reached",
                        video_id=resolved.video_id,
                        sent_bytes=sent,
                    )
                    break
                yield chunk
            else:
                log_event(
                    logger,
                    logging.INFO,
                    "stream_completed",
                    video_id=resolved.video_id,
                    container=resolved.container,
                    sent_bytes=sent,
                )
        finally:
            await upstream.aclose()
            await client.aclose()

    safe_name = _safe_header_filename(resolved.video_id, resolved.container)
    response_headers = {
        "Content-Disposition": f'attachment; filename="{safe_name}"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Accel-Buffering": "no",
        "X-yTwin-Video-Id": resolved.video_id,
        "X-yTwin-Title": _encode_header_value(resolved.title),
        "X-yTwin-Uploader": _encode_header_value(resolved.uploader),
        "X-yTwin-Container": resolved.container,
        "X-yTwin-Codec": resolved.codec or "unknown",
    }
    if content_length is not None:
        response_headers["Content-Length"] = str(content_length)
    if resolved.duration_seconds is not None:
        response_headers["X-yTwin-Duration"] = str(resolved.duration_seconds)
    if resolved.sample_rate_hz is not None:
        response_headers["X-yTwin-Sample-Rate"] = str(resolved.sample_rate_hz)
    if resolved.channels is not None:
        response_headers["X-yTwin-Channels"] = str(resolved.channels)

    return StreamingResponse(
        body_stream(),
        media_type=resolved.mime_type,
        headers=response_headers,
    )
