"""Optional live YouTube integration test (run with: pytest -m live)."""

from __future__ import annotations

import httpx
import pytest

from app.config import Settings
from app.security.url_validator import validate_youtube_url
from app.services.youtube import YouTubeService


@pytest.mark.live
def test_live_youtube_inspect_and_resolve_stream() -> None:
    settings = Settings(environment="test")
    service = YouTubeService(settings)
    runtime_name, runtime_path = settings.resolve_js_runtime()
    assert runtime_name == "deno"
    assert runtime_path is not None

    validated = validate_youtube_url("https://www.youtube.com/watch?v=jNQXAC9IVRw")

    inspected = service.inspect(validated)
    assert inspected.video_id == "jNQXAC9IVRw"
    assert inspected.title
    assert inspected.source_status == "available"
    assert inspected.audio is not None

    resolved = service.resolve_audio_stream(validated)
    assert resolved.upstream_url.startswith("https://")
    with (
        httpx.Client(timeout=20.0, follow_redirects=True) as client,
        client.stream(
            "GET",
            resolved.upstream_url,
            headers={**resolved.upstream_headers, "Range": "bytes=0-65535"},
        ) as resp,
    ):
        assert resp.status_code in {200, 206}
        chunk = next(resp.iter_bytes(chunk_size=16384))
        assert len(chunk) > 0
