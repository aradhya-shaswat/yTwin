"""Stream selection, upstream host validation, and yt-dlp error mapping."""

from __future__ import annotations

import ipaddress
from collections.abc import Mapping
from typing import Any
from urllib.parse import urlsplit

from app.errors import ApiError

SUPPORTED_AUDIO_CONTAINERS = frozenset({"webm", "m4a", "mp4", "ogg", "opus", "wav", "mp3", "flac"})

CONTAINER_MIME_TYPES: dict[str, str] = {
    "webm": "audio/webm",
    "m4a": "audio/mp4",
    "mp4": "audio/mp4",
    "ogg": "audio/ogg",
    "opus": "audio/ogg",
    "wav": "audio/wav",
    "mp3": "audio/mpeg",
    "flac": "audio/flac",
}

ALLOWED_MEDIA_HOST_SUFFIXES = (".googlevideo.com", ".youtube.com", ".ytimg.com")
ALLOWED_MEDIA_HEADERS = frozenset(
    {
        "user-agent",
        "accept",
        "accept-language",
        "accept-encoding",
        "referer",
        "origin",
        "sec-fetch-mode",
    }
)
SUPPORTED_AUDIO_CODEC_PREFIXES = ("mp4a", "aac", "opus", "vorbis", "mp3", "flac", "pcm", "alac")


def mime_type_for_container(container: str | None) -> str:
    if not container:
        return "application/octet-stream"
    return CONTAINER_MIME_TYPES.get(container.lower(), "application/octet-stream")


def validate_upstream_media_url(raw_url: str) -> str:
    """Validate an upstream audio stream URL returned by yt-dlp against SSRF."""
    parsed = urlsplit(raw_url.strip())
    if parsed.scheme.lower() != "https":
        raise ApiError(
            code="ACQUISITION_FAILED",
            message="Resolved upstream audio stream did not use HTTPS.",
            status_code=502,
        )
    if parsed.username is not None or parsed.password is not None:
        raise ApiError(
            code="ACQUISITION_FAILED",
            message="Resolved upstream audio stream contained unexpected credentials.",
            status_code=502,
        )
    if parsed.port not in (None, 443):
        raise ApiError(
            code="ACQUISITION_FAILED",
            message="Resolved upstream audio stream used a non-standard port.",
            status_code=502,
        )

    host = (parsed.hostname or "").lower().rstrip(".")
    if not host:
        raise ApiError(
            code="ACQUISITION_FAILED",
            message="Resolved upstream audio stream had an empty host.",
            status_code=502,
        )
    try:
        ipaddress.ip_address(host.strip("[]"))
        raise ApiError(
            code="ACQUISITION_FAILED",
            message="Resolved upstream audio stream used an IP address literal.",
            status_code=502,
        )
    except ValueError:
        pass

    if not any(host.endswith(suffix) for suffix in ALLOWED_MEDIA_HOST_SUFFIXES):
        raise ApiError(
            code="ACQUISITION_FAILED",
            message="Resolved upstream audio host is not in the YouTube media allowlist.",
            status_code=502,
        )
    return raw_url.strip()


def sanitize_upstream_headers(raw_headers: Mapping[str, Any] | None) -> dict[str, str]:
    """Forward only safe HTTP headers provided by yt-dlp for upstream streaming."""
    headers: dict[str, str] = {"Accept-Encoding": "identity"}
    if not raw_headers:
        return headers
    for key, value in raw_headers.items():
        lower = key.lower()
        if lower in ALLOWED_MEDIA_HEADERS and lower != "accept-encoding" and isinstance(value, str):
            clean = value.replace("\r", "").replace("\n", "").strip()
            if clean:
                headers[key] = clean
    return headers


def select_best_audio_format(info: Mapping[str, Any]) -> dict[str, Any] | None:
    """Pick the highest-bitrate supported progressive audio-only stream without DRC."""
    raw_formats = info.get("formats")
    if not isinstance(raw_formats, list):
        return None

    candidates: list[dict[str, Any]] = []
    for fmt in raw_formats:
        if not isinstance(fmt, dict):
            continue
        vcodec = fmt.get("vcodec")
        acodec = fmt.get("acodec")
        if vcodec not in (None, "none"):
            continue
        if not acodec or acodec == "none":
            continue
        if not str(acodec).lower().startswith(SUPPORTED_AUDIO_CODEC_PREFIXES):
            continue
        ext = str(fmt.get("ext") or "").lower()
        if ext not in SUPPORTED_AUDIO_CONTAINERS:
            continue
        protocol = str(fmt.get("protocol") or "").lower()
        if protocol not in {"https", "http"}:
            continue
        if not isinstance(fmt.get("url"), str):
            continue
        candidates.append(fmt)

    if not candidates:
        return None

    def score(fmt: dict[str, Any]) -> tuple[int, int, float]:
        format_id = str(fmt.get("format_id") or "").lower()
        is_non_drc = 1 if "drc" not in format_id else 0
        ext = str(fmt.get("ext") or "").lower()
        prefers_webm_or_m4a = 1 if ext in {"webm", "m4a"} else 0
        abr = float(fmt.get("abr") or fmt.get("tbr") or 0.0)
        return (is_non_drc, prefers_webm_or_m4a, abr)

    return max(candidates, key=score)


def normalize_codec_name(acodec: str | None) -> str | None:
    if not acodec or acodec == "none":
        return None
    lower = acodec.lower()
    if lower.startswith("mp4a"):
        return "aac"
    return lower


def map_yt_dlp_error(exc: Exception) -> ApiError:
    """Convert raw yt-dlp exceptions into safe, user-readable ApiErrors."""
    raw = str(exc).lower()

    if any(
        token in raw
        for token in (
            "sign in to confirm you're not a bot",
            "sign in to confirm you’re not a bot",
            "sign in to confirm",
            "not a bot",
            "use --cookies-from-browser",
            "use --cookies",
            "captcha",
        )
    ):
        return ApiError(
            code="UNSUPPORTED_SOURCE",
            message=(
                "YouTube blocked this request from the server's network with a bot-verification "
                "check. Try again later or run the acquisition API from a non-datacenter IP."
            ),
            status_code=422,
        )

    if any(
        token in raw
        for token in (
            "private video",
            "members-only",
            "join this channel",
            "age-restricted",
            "confirm your age",
            "login required",
            "cookies",
        )
    ):
        return ApiError(
            code="UNSUPPORTED_SOURCE",
            message=(
                "This video requires sign-in, membership, or age verification "
                "and cannot be acquired by yTwin."
            ),
            status_code=422,
        )

    if any(token in raw for token in ("drm", "protected content", "widevine", "encrypted")):
        return ApiError(
            code="UNSUPPORTED_SOURCE",
            message="This video is DRM-protected and cannot be acquired by yTwin.",
            status_code=422,
        )

    if any(
        token in raw
        for token in (
            "live event will begin",
            "is live",
            "premieres in",
            "this live stream",
        )
    ):
        return ApiError(
            code="UNSUPPORTED_SOURCE",
            message="Live streams and upcoming premieres are not supported.",
            status_code=422,
        )

    if any(
        token in raw
        for token in (
            "video unavailable",
            "has been removed",
            "does not exist",
            "account associated with this video has been terminated",
            "not available in your country",
            "uploader has not made this video available",
        )
    ):
        return ApiError(
            code="VIDEO_UNAVAILABLE",
            message="This YouTube video is unavailable or restricted in the server's region.",
            status_code=404,
        )

    if any(token in raw for token in ("timed out", "timeout")):
        return ApiError(
            code="STREAM_TIMEOUT",
            message="Timed out while contacting YouTube. Try again shortly.",
            status_code=504,
            retryable=True,
        )

    if any(token in raw for token in ("http error 429", "too many requests")):
        return ApiError(
            code="RATE_LIMITED",
            message="YouTube temporarily rate-limited the acquisition service. Try again shortly.",
            status_code=429,
            retryable=True,
        )

    if any(token in raw for token in ("http error 403", "forbidden")):
        return ApiError(
            code="UNSUPPORTED_SOURCE",
            message=(
                "YouTube rejected this request with HTTP 403. The video may restrict direct "
                "access or YouTube may be blocking this network or datacenter IP."
            ),
            status_code=422,
        )

    return ApiError(
        code="ACQUISITION_FAILED",
        message="Unable to acquire metadata or audio for this YouTube video.",
        status_code=502,
        retryable=True,
    )
