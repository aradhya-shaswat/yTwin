"""Tests for strict YouTube URL validation and canonicalization."""

from __future__ import annotations

import pytest

from app.errors import ApiError
from app.security.url_validator import validate_youtube_url


@pytest.mark.parametrize(
    ("raw_url", "expected_id"),
    [
        ("https://www.youtube.com/watch?v=jNQXAC9IVRw", "jNQXAC9IVRw"),
        ("http://youtube.com/watch?v=jNQXAC9IVRw&t=12s", "jNQXAC9IVRw"),
        ("https://m.youtube.com/watch?v=jNQXAC9IVRw&feature=share", "jNQXAC9IVRw"),
        ("https://music.youtube.com/watch?v=jNQXAC9IVRw", "jNQXAC9IVRw"),
        ("https://youtu.be/jNQXAC9IVRw", "jNQXAC9IVRw"),
        ("https://youtu.be/jNQXAC9IVRw?si=abc123", "jNQXAC9IVRw"),
        ("https://www.youtube.com/shorts/jNQXAC9IVRw", "jNQXAC9IVRw"),
        ("https://www.youtube.com/embed/jNQXAC9IVRw", "jNQXAC9IVRw"),
        ("https://www.youtube-nocookie.com/embed/jNQXAC9IVRw", "jNQXAC9IVRw"),
        ("https://www.youtube.com/v/jNQXAC9IVRw", "jNQXAC9IVRw"),
    ],
)
def test_accepts_and_canonicalizes_valid_youtube_urls(raw_url: str, expected_id: str) -> None:
    result = validate_youtube_url(raw_url)
    assert result.video_id == expected_id
    assert result.canonical_url == f"https://www.youtube.com/watch?v={expected_id}"


@pytest.mark.parametrize(
    ("bad_url", "expected_code"),
    [
        ("", "INVALID_URL"),
        ("   ", "INVALID_URL"),
        ("not-a-url", "INVALID_URL"),
        ("/etc/passwd", "INVALID_URL"),
        ("C:\\Windows\\System32\\cmd.exe", "INVALID_URL"),
        ("file:///etc/passwd", "INVALID_URL"),
        ("ftp://www.youtube.com/watch?v=jNQXAC9IVRw", "INVALID_URL"),
        ("javascript:alert(1)", "INVALID_URL"),
        ("https://user:pass@www.youtube.com/watch?v=jNQXAC9IVRw", "INVALID_URL"),
        ("https://www.youtube.com:8080/watch?v=jNQXAC9IVRw", "INVALID_URL"),
        ("https://localhost/watch?v=jNQXAC9IVRw", "UNSUPPORTED_HOST"),
        ("https://127.0.0.1/watch?v=jNQXAC9IVRw", "UNSUPPORTED_HOST"),
        ("https://169.254.169.254/latest/meta-data", "UNSUPPORTED_HOST"),
        ("https://[::1]/watch?v=jNQXAC9IVRw", "UNSUPPORTED_HOST"),
        ("https://evil.example.com/watch?v=jNQXAC9IVRw", "UNSUPPORTED_HOST"),
        ("https://youtube.com.evil.com/watch?v=jNQXAC9IVRw", "UNSUPPORTED_HOST"),
        ("https://vimeo.com/123456789", "UNSUPPORTED_HOST"),
        ("https://www.youtube.com/watch", "INVALID_URL"),
        ("https://www.youtube.com/watch?v=", "INVALID_URL"),
        ("https://www.youtube.com/watch?v=short", "INVALID_URL"),
        ("https://www.youtube.com/watch?v=invalid!char", "INVALID_URL"),
        ("https://youtu.be/", "INVALID_URL"),
        ("https://youtu.be/jNQXAC9IVRw/extra", "INVALID_URL"),
        ("https://www.youtube.com/playlist?list=PL12345", "UNSUPPORTED_SOURCE"),
        ("https://www.youtube.com/watch?v=jNQXAC9IVRw\r\nX-Injected: 1", "INVALID_URL"),
    ],
)
def test_rejects_unsafe_or_invalid_urls(bad_url: str, expected_code: str) -> None:
    with pytest.raises(ApiError) as exc_info:
        validate_youtube_url(bad_url)
    assert exc_info.value.code == expected_code
