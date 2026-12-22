"""Shared pytest fixtures for yTwin serverless API tests."""

from __future__ import annotations

from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient

from app.config import Settings
from app.main import create_app
from app.models.youtube import AudioStreamSummary, YouTubeInspectResponse
from app.security.url_validator import ValidatedYouTubeUrl
from app.services.youtube import ResolvedAudioStream


class FakeYouTubeService:
    """Deterministic fake inspector and stream resolver for unit/API tests."""

    def __init__(
        self, upstream_url: str = "https://rr1---sn-test.googlevideo.com/videoplayback"
    ) -> None:
        self.upstream_url = upstream_url
        self.inspect_error: Exception | None = None
        self.resolve_error: Exception | None = None
        self.inspect_calls: list[ValidatedYouTubeUrl] = []
        self.resolve_calls: list[ValidatedYouTubeUrl] = []

    def inspect(self, validated: ValidatedYouTubeUrl) -> YouTubeInspectResponse:
        self.inspect_calls.append(validated)
        if self.inspect_error:
            raise self.inspect_error
        return YouTubeInspectResponse(
            videoId=validated.video_id,
            canonicalUrl=validated.canonical_url,
            title="Test Audio Track",
            uploader="yTwin Fixture",
            durationSeconds=19.0,
            thumbnailUrl="https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg",
            sourceStatus="available",
            audio=AudioStreamSummary(
                container="webm",
                codec="opus",
                bitrateKbps=128.0,
                sampleRateHz=48000,
                channels=2,
                estimatedBytes=252182,
            ),
            withinLimits=True,
            limitWarning=None,
        )

    def resolve_audio_stream(self, validated: ValidatedYouTubeUrl) -> ResolvedAudioStream:
        self.resolve_calls.append(validated)
        if self.resolve_error:
            raise self.resolve_error
        inspected = self.inspect(validated)
        return ResolvedAudioStream(
            video_id=inspected.video_id,
            title=inspected.title,
            uploader=inspected.uploader,
            duration_seconds=inspected.duration_seconds,
            container="webm",
            codec="opus",
            mime_type="audio/webm",
            sample_rate_hz=48000,
            channels=2,
            estimated_bytes=252182,
            upstream_url=self.upstream_url,
            upstream_headers={"User-Agent": "yTwin-Test"},
        )


@pytest.fixture
def test_settings() -> Settings:
    return Settings(
        environment="test",
        cors_origins=["https://yt.axshy.xyz", "http://localhost:5173"],
        trust_proxy_headers=False,
        max_duration_seconds=600,
        max_media_bytes=5 * 1024 * 1024,
        function_max_duration_seconds=300,
        stream_timeout_seconds=60,
        stream_chunk_bytes=16 * 1024,
        rate_limit_inspect_per_minute=20,
        rate_limit_stream_per_minute=10,
    )


@pytest.fixture
def fake_service() -> FakeYouTubeService:
    return FakeYouTubeService()


@pytest.fixture
async def api_client(
    test_settings: Settings,
    fake_service: FakeYouTubeService,
) -> AsyncIterator[AsyncClient]:
    app = create_app(settings=test_settings, youtube_service=fake_service)
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client
