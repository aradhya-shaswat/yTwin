"""Strict YouTube URL validation and canonicalization."""

from __future__ import annotations

import ipaddress
import re
from dataclasses import dataclass
from urllib.parse import parse_qs, urlsplit

from app.errors import ApiError

VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")

ALLOWED_YOUTUBE_HOSTS = frozenset(
    {
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "music.youtube.com",
        "youtube-nocookie.com",
        "www.youtube-nocookie.com",
        "youtu.be",
    }
)

SHORT_HOSTS = frozenset({"youtu.be"})
ALLOWED_SCHEMES = frozenset({"http", "https"})
ALLOWED_PORTS = frozenset({None, 80, 443})


@dataclass(frozen=True)
class ValidatedYouTubeUrl:
    video_id: str
    canonical_url: str
    original_host: str


def _looks_like_ip(host: str) -> bool:
    candidate = host.strip("[]")
    try:
        ipaddress.ip_address(candidate)
        return True
    except ValueError:
        return False


def _validate_video_id(raw_id: str | None) -> str:
    if not raw_id:
        raise ApiError(
            code="INVALID_URL",
            message="The YouTube URL does not contain a video identifier.",
            status_code=400,
        )
    candidate = raw_id.strip()
    if not VIDEO_ID_RE.match(candidate):
        raise ApiError(
            code="INVALID_URL",
            message="The YouTube video identifier is malformed.",
            status_code=400,
        )
    return candidate


def validate_youtube_url(raw_url: str) -> ValidatedYouTubeUrl:
    """Validate and normalize a YouTube video URL to canonical watch form.

    Accepts single-video URLs from allowlisted YouTube hosts only.
    Rejects local paths, non-HTTP(S) schemes, embedded credentials, IP literals,
    unsupported hosts, and malformed or missing video IDs.
    """
    value = raw_url.strip()
    if not value:
        raise ApiError(
            code="INVALID_URL",
            message="Enter a YouTube video URL.",
            status_code=400,
        )

    if any(ch in value for ch in ("\r", "\n", "\x00")):
        raise ApiError(
            code="INVALID_URL",
            message="The URL contains invalid control characters.",
            status_code=400,
        )

    # Reject local filesystem paths or backslash obfuscation.
    if value.startswith(("/", "\\", "file:")) or "\\" in value:
        raise ApiError(
            code="INVALID_URL",
            message="Only http or https YouTube video URLs are supported.",
            status_code=400,
        )

    parsed = urlsplit(value)
    scheme = parsed.scheme.lower()
    if scheme not in ALLOWED_SCHEMES:
        raise ApiError(
            code="INVALID_URL",
            message="Only http or https YouTube video URLs are supported.",
            status_code=400,
        )

    if parsed.username is not None or parsed.password is not None:
        raise ApiError(
            code="INVALID_URL",
            message="URLs containing embedded credentials are not accepted.",
            status_code=400,
        )

    try:
        port = parsed.port
    except ValueError as exc:
        raise ApiError(
            code="INVALID_URL",
            message="The URL contains an invalid port.",
            status_code=400,
        ) from exc

    if port not in ALLOWED_PORTS:
        raise ApiError(
            code="INVALID_URL",
            message="Non-standard URL ports are not supported.",
            status_code=400,
        )

    host = (parsed.hostname or "").lower().rstrip(".")
    if not host or _looks_like_ip(host) or host == "localhost":
        raise ApiError(
            code="UNSUPPORTED_HOST",
            message="Only official YouTube video URLs are supported.",
            status_code=400,
        )

    if host not in ALLOWED_YOUTUBE_HOSTS:
        raise ApiError(
            code="UNSUPPORTED_HOST",
            message="Only official YouTube video URLs are supported.",
            status_code=400,
        )

    path_segments = [seg for seg in parsed.path.split("/") if seg]
    video_id: str | None = None

    if host in SHORT_HOSTS:
        if len(path_segments) == 1:
            video_id = path_segments[0]
        else:
            raise ApiError(
                code="INVALID_URL",
                message="Short YouTube links must point to a single video.",
                status_code=400,
            )
    elif parsed.path in {"/watch", "/watch/"}:
        query = parse_qs(parsed.query, keep_blank_values=False)
        v_values = query.get("v")
        if v_values and len(v_values) >= 1:
            video_id = v_values[0]
        else:
            raise ApiError(
                code="INVALID_URL",
                message="The YouTube watch URL is missing the video parameter (v).",
                status_code=400,
            )
    elif len(path_segments) >= 2 and path_segments[0] in {"shorts", "embed", "v", "live"}:
        video_id = path_segments[1]
    elif path_segments and path_segments[0] == "playlist":
        raise ApiError(
            code="UNSUPPORTED_SOURCE",
            message="Playlists are not supported yet. Paste a single video URL.",
            status_code=400,
        )
    else:
        raise ApiError(
            code="INVALID_URL",
            message="Unrecognized YouTube video URL format.",
            status_code=400,
        )

    validated_id = _validate_video_id(video_id)
    canonical = f"https://www.youtube.com/watch?v={validated_id}"
    return ValidatedYouTubeUrl(
        video_id=validated_id,
        canonical_url=canonical,
        original_host=host,
    )
