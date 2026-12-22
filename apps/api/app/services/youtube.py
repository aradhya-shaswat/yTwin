"""Stateless yt-dlp Python API wrapper for serverless metadata inspection & stream resolution."""

from __future__ import annotations

import logging
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

import yt_dlp
from yt_dlp.utils import DownloadError

from app.config import Settings
from app.errors import ApiError
from app.logging_setup import log_event
from app.models.youtube import AudioStreamSummary, YouTubeInspectResponse
from app.security.url_validator import ValidatedYouTubeUrl
from app.services.extraction import (
    map_yt_dlp_error,
    mime_type_for_container,
    normalize_codec_name,
    sanitize_upstream_headers,
    select_best_audio_format,
    validate_upstream_media_url,
)

logger = logging.getLogger(__name__)


class _SilentLogger:
    """Prevents yt-dlp from emitting raw console output or stack traces."""

    def debug(self, _msg: str) -> None:
        return

    def info(self, _msg: str) -> None:
        return

    def warning(self, msg: str) -> None:
        log_event(logger, logging.WARNING, "yt_dlp_warning", detail=msg[:300])

    def error(self, msg: str) -> None:
        log_event(logger, logging.ERROR, "yt_dlp_error", detail=msg[:300])


@dataclass(frozen=True)
class ResolvedAudioStream:
    video_id: str
    title: str
    uploader: str | None
    duration_seconds: float | None
    container: str
    codec: str | None
    mime_type: str
    sample_rate_hz: int | None
    channels: int | None
    estimated_bytes: int | None
    upstream_url: str
    upstream_headers: dict[str, str]
    format_id: str | None = None


class YouTubeService:
    """Request-scoped YouTube metadata inspector and upstream audio stream resolver.

    Never writes media files to disk and never runs FFmpeg server-side.
    """

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def _base_options(self) -> dict[str, Any]:
        runtime_name, runtime_path = self.settings.resolve_js_runtime()
        js_runtimes: dict[str, dict[str, str]] = {}
        if runtime_name:
            js_runtimes[runtime_name] = {"path": runtime_path} if runtime_path else {}

        options: dict[str, Any] = {
            "quiet": True,
            "no_warnings": True,
            "noprogress": True,
            "color": "no_color",
            "noplaylist": True,
            "skip_download": True,
            "logger": _SilentLogger(),
            "socket_timeout": self.settings.yt_dlp_socket_timeout,
            "extractor_retries": 1,
            "allowed_extractors": ["youtube", "Youtube"],
            "cachedir": False,
            "no_cache_dir": True,
            "postprocessors": [],
        }
        if js_runtimes:
            options["js_runtimes"] = js_runtimes
        if self.settings.allow_remote_ejs:
            options["remote_components"] = ["ejs:github"]
        return options

    def _extract_info(self, validated: ValidatedYouTubeUrl) -> Mapping[str, Any]:
        opts = self._base_options()
        try:
            with yt_dlp.YoutubeDL(opts) as ydl:  # type: ignore[arg-type]
                info = ydl.extract_info(validated.canonical_url, download=False)
        except DownloadError as exc:
            mapped = map_yt_dlp_error(exc)
            log_event(
                logger,
                logging.WARNING,
                "youtube_extract_failed",
                video_id=validated.video_id,
                error_code=mapped.code,
                status_code=mapped.status_code,
            )
            raise mapped from exc
        except ApiError:
            raise
        except Exception as exc:
            log_event(
                logger,
                logging.ERROR,
                "youtube_extract_unexpected_error",
                video_id=validated.video_id,
                error_type=type(exc).__name__,
            )
            raise ApiError(
                code="ACQUISITION_FAILED",
                message="Unable to inspect this YouTube video.",
                status_code=502,
                retryable=True,
            ) from exc

        if not isinstance(info, Mapping):
            raise ApiError(
                code="VIDEO_UNAVAILABLE",
                message="Video metadata could not be retrieved.",
                status_code=404,
            )
        return info

    def _build_inspect_response(
        self,
        validated: ValidatedYouTubeUrl,
        info: Mapping[str, Any],
    ) -> tuple[YouTubeInspectResponse, dict[str, Any] | None]:
        is_live = bool(info.get("is_live"))
        live_status = str(info.get("live_status") or "").lower()
        duration_raw = info.get("duration")
        duration = float(duration_raw) if isinstance(duration_raw, (int, float)) else None
        selected = select_best_audio_format(info)

        audio_summary: AudioStreamSummary | None = None
        estimated_bytes: int | None = None
        if selected:
            raw_size = selected.get("filesize") or selected.get("filesize_approx")
            if isinstance(raw_size, (int, float)) and raw_size > 0:
                estimated_bytes = int(raw_size)
            abr_raw = selected.get("abr") or selected.get("tbr")
            asr_raw = selected.get("asr")
            ch_raw = selected.get("audio_channels")
            audio_summary = AudioStreamSummary(
                container=str(selected.get("ext") or "unknown").lower(),
                codec=normalize_codec_name(selected.get("acodec")),
                bitrateKbps=round(float(abr_raw), 1) if isinstance(abr_raw, (int, float)) else None,
                sampleRateHz=int(asr_raw) if isinstance(asr_raw, (int, float)) else None,
                channels=int(ch_raw) if isinstance(ch_raw, (int, float)) else None,
                estimatedBytes=estimated_bytes,
            )

        within_limits = True
        limit_warning: str | None = None
        source_status: str = "available"

        if is_live or live_status in {"is_live", "is_upcoming"}:
            source_status = "live"
            within_limits = False
            limit_warning = "Live streams and upcoming premieres are not supported."
        elif duration is not None and duration > self.settings.max_duration_seconds:
            within_limits = False
            limit_mins = self.settings.max_duration_seconds // 60
            limit_warning = f"Video exceeds the {limit_mins}-minute maximum duration."
        elif estimated_bytes is not None and estimated_bytes > self.settings.max_media_bytes:
            within_limits = False
            limit_mb = self.settings.max_media_bytes // (1024 * 1024)
            limit_warning = f"Audio stream exceeds the {limit_mb} MB maximum size."
        elif audio_summary is None:
            source_status = "unavailable"
            within_limits = False
            limit_warning = "No compatible progressive audio stream was found for this video."

        thumbnail = info.get("thumbnail")
        thumbnail_url = (
            str(thumbnail)
            if isinstance(thumbnail, str) and thumbnail.startswith(("https://", "http://"))
            else None
        )

        title = str(info.get("title") or "Untitled video").strip()
        uploader_raw = info.get("uploader") or info.get("channel")
        uploader = str(uploader_raw).strip() if uploader_raw else None

        response = YouTubeInspectResponse(
            videoId=validated.video_id,
            canonicalUrl=validated.canonical_url,
            title=title,
            uploader=uploader,
            durationSeconds=duration,
            thumbnailUrl=thumbnail_url,
            sourceStatus="live"
            if source_status == "live"
            else ("unavailable" if source_status == "unavailable" else "available"),
            audio=audio_summary,
            withinLimits=within_limits,
            limitWarning=limit_warning,
        )
        return (response, selected)

    def inspect(self, validated: ValidatedYouTubeUrl) -> YouTubeInspectResponse:
        info = self._extract_info(validated)
        response, _ = self._build_inspect_response(validated, info)
        return response

    def resolve_audio_stream(self, validated: ValidatedYouTubeUrl) -> ResolvedAudioStream:
        info = self._extract_info(validated)
        inspected, selected = self._build_inspect_response(validated, info)

        if inspected.source_status == "live":
            raise ApiError(
                code="UNSUPPORTED_SOURCE",
                message="Live streams and upcoming premieres are not supported.",
                status_code=422,
            )

        if (
            inspected.duration_seconds is not None
            and inspected.duration_seconds > self.settings.max_duration_seconds
        ):
            limit_mins = self.settings.max_duration_seconds // 60
            raise ApiError(
                code="DURATION_LIMIT_EXCEEDED",
                message=f"Video exceeds the {limit_mins}-minute maximum duration.",
                status_code=422,
            )

        if selected is None or not isinstance(selected.get("url"), str):
            raise ApiError(
                code="UNSUPPORTED_SOURCE",
                message="No compatible progressive audio stream was found for this video.",
                status_code=422,
            )

        est_bytes = inspected.audio.estimated_bytes if inspected.audio else None
        if est_bytes is not None and est_bytes > self.settings.max_media_bytes:
            limit_mb = self.settings.max_media_bytes // (1024 * 1024)
            raise ApiError(
                code="SIZE_LIMIT_EXCEEDED",
                message=f"Audio stream exceeds the {limit_mb} MB maximum size.",
                status_code=413,
            )

        upstream_url = validate_upstream_media_url(str(selected["url"]))
        raw_headers = selected.get("http_headers") or info.get("http_headers")
        upstream_headers = sanitize_upstream_headers(
            raw_headers if isinstance(raw_headers, Mapping) else None
        )
        container = inspected.audio.container if inspected.audio else "webm"

        return ResolvedAudioStream(
            video_id=inspected.video_id,
            title=inspected.title,
            uploader=inspected.uploader,
            duration_seconds=inspected.duration_seconds,
            container=container,
            codec=inspected.audio.codec if inspected.audio else None,
            mime_type=mime_type_for_container(container),
            sample_rate_hz=inspected.audio.sample_rate_hz if inspected.audio else None,
            channels=inspected.audio.channels if inspected.audio else None,
            estimated_bytes=est_bytes,
            upstream_url=upstream_url,
            upstream_headers=upstream_headers,
            format_id=str(selected.get("format_id")) if selected.get("format_id") else None,
        )
