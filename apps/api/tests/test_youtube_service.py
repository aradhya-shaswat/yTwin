"""Tests for stream selection, upstream SSRF validation, and yt-dlp error mapping."""

from __future__ import annotations

import pytest

from app.errors import ApiError
from app.services.extraction import (
    map_yt_dlp_error,
    normalize_codec_name,
    sanitize_upstream_headers,
    select_best_audio_format,
    validate_upstream_media_url,
)


def test_select_best_audio_prefers_non_drc_progressive_webm_or_m4a() -> None:
    info = {
        "formats": [
            {
                "format_id": "234",
                "ext": "mp4",
                "vcodec": "none",
                "acodec": "aac",
                "abr": 128,
                "protocol": "m3u8_native",
                "url": "https://rr1.googlevideo.com/hls",
            },
            {
                "format_id": "140-drc",
                "ext": "m4a",
                "vcodec": "none",
                "acodec": "mp4a.40.2",
                "abr": 130,
                "protocol": "https",
                "url": "https://rr1.googlevideo.com/140drc",
            },
            {
                "format_id": "251-drc",
                "ext": "webm",
                "vcodec": "none",
                "acodec": "opus",
                "abr": 135,
                "protocol": "https",
                "url": "https://rr1.googlevideo.com/251drc",
            },
            {
                "format_id": "251",
                "ext": "webm",
                "vcodec": "none",
                "acodec": "opus",
                "abr": 128,
                "protocol": "https",
                "url": "https://rr1.googlevideo.com/251",
            },
            {
                "format_id": "22",
                "ext": "mp4",
                "vcodec": "avc1",
                "acodec": "mp4a.40.2",
                "abr": 192,
                "protocol": "https",
                "url": "https://rr1.googlevideo.com/22",
            },
        ]
    }
    selected = select_best_audio_format(info)
    assert selected is not None
    assert selected["format_id"] == "251"


def test_select_best_audio_skips_unsupported_codecs() -> None:
    info = {
        "formats": [
            {
                "format_id": "774",
                "ext": "mp4",
                "vcodec": "none",
                "acodec": "iamf.001.001.Opus",
                "abr": 256,
                "protocol": "https",
                "url": "https://rr1.googlevideo.com/774",
            },
            {
                "format_id": "140",
                "ext": "m4a",
                "vcodec": "none",
                "acodec": "mp4a.40.2",
                "abr": 128,
                "protocol": "https",
                "url": "https://rr1.googlevideo.com/140",
            },
        ]
    }
    selected = select_best_audio_format(info)
    assert selected is not None
    assert selected["format_id"] == "140"


def test_select_best_audio_returns_none_when_no_supported_progressive_audio() -> None:
    video_only = {
        "formats": [
            {
                "format_id": "137",
                "vcodec": "avc1",
                "acodec": "none",
                "ext": "mp4",
                "protocol": "https",
                "url": "https://rr1.googlevideo.com/v",
            }
        ]
    }
    assert select_best_audio_format(video_only) is None
    assert select_best_audio_format({}) is None


@pytest.mark.parametrize(
    "valid_url",
    [
        "https://rr2---sn-4g5ednsd.googlevideo.com/videoplayback?id=abc",
        "https://manifest.googlevideo.com/api/manifest/test",
    ],
)
def test_validate_upstream_media_url_accepts_youtube_media_hosts(valid_url: str) -> None:
    assert validate_upstream_media_url(valid_url) == valid_url


@pytest.mark.parametrize(
    "bad_url",
    [
        "http://rr1.googlevideo.com/videoplayback",
        "https://127.0.0.1/videoplayback",
        "https://169.254.169.254/latest/meta-data",
        "https://evil.example.com/audio.webm",
        "https://googlevideo.com.evil.com/audio.webm",
        "https://user:pass@rr1.googlevideo.com/audio.webm",
        "https://rr1.googlevideo.com:8443/audio.webm",
    ],
)
def test_validate_upstream_media_url_rejects_ssrf_targets(bad_url: str) -> None:
    with pytest.raises(ApiError) as exc_info:
        validate_upstream_media_url(bad_url)
    assert exc_info.value.code == "ACQUISITION_FAILED"


def test_sanitize_upstream_headers_filters_unsafe_headers() -> None:
    cleaned = sanitize_upstream_headers(
        {
            "User-Agent": "Mozilla/5.0\r\nX-Evil: 1",
            "Sec-Fetch-Mode": "navigate",
            "Cookie": "secret=1",
            "Host": "internal",
            "Referer": "https://www.youtube.com/",
        }
    )
    assert cleaned["Accept-Encoding"] == "identity"
    assert cleaned["User-Agent"] == "Mozilla/5.0X-Evil: 1"
    assert cleaned["Sec-Fetch-Mode"] == "navigate"
    assert cleaned["Referer"] == "https://www.youtube.com/"
    assert "Cookie" not in cleaned
    assert "Host" not in cleaned


def test_normalize_codec_name() -> None:
    assert normalize_codec_name("mp4a.40.2") == "aac"
    assert normalize_codec_name("opus") == "opus"
    assert normalize_codec_name("none") is None
    assert normalize_codec_name(None) is None


@pytest.mark.parametrize(
    ("raw_error", "expected_code", "expected_status"),
    [
        ("ERROR: Private video. Sign in if you've been granted access", "UNSUPPORTED_SOURCE", 422),
        ("ERROR: Sign in to confirm you're not a bot", "UNSUPPORTED_SOURCE", 422),
        ("ERROR: This video is DRM protected", "UNSUPPORTED_SOURCE", 422),
        ("ERROR: This live event will begin in 2 hours", "UNSUPPORTED_SOURCE", 422),
        ("ERROR: Video unavailable", "VIDEO_UNAVAILABLE", 404),
        ("ERROR: HTTP Error 429: Too Many Requests", "RATE_LIMITED", 429),
        ("ERROR: HTTP Error 403: Forbidden", "UNSUPPORTED_SOURCE", 422),
        ("ERROR: Read timed out", "STREAM_TIMEOUT", 504),
        ("ERROR: Unexpected failure", "ACQUISITION_FAILED", 502),
    ],
)
def test_map_yt_dlp_error_never_exposes_raw_internals(
    raw_error: str,
    expected_code: str,
    expected_status: int,
) -> None:
    err = map_yt_dlp_error(RuntimeError(raw_error))
    assert err.code == expected_code
    assert err.status_code == expected_status
    assert "ERROR:" not in err.message
