"""Tests for stateless serverless health, inspect, streaming, CORS, and limits."""

from __future__ import annotations

from collections.abc import AsyncIterator
from unittest.mock import patch

import httpx
from httpx import ASGITransport, AsyncClient

from app.config import Settings
from app.errors import ApiError
from app.main import create_app
from tests.conftest import FakeYouTubeService


class _FakeUpstreamResponse:
    def __init__(
        self,
        status_code: int,
        payload: bytes = b"",
        headers: dict[str, str] | None = None,
    ) -> None:
        self.status_code = status_code
        self._payload = payload
        self.headers = headers or {}
        self.closed = False

    async def aiter_bytes(self, chunk_size: int = 16384) -> AsyncIterator[bytes]:
        for idx in range(0, len(self._payload), chunk_size):
            yield self._payload[idx : idx + chunk_size]

    async def aclose(self) -> None:
        self.closed = True


class _FakeAsyncClient:
    def __init__(self, responses: list[_FakeUpstreamResponse]) -> None:
        self._responses = list(responses)
        self.closed = False

    def build_request(self, method: str, url: str, headers: dict[str, str] | None = None) -> dict:
        return {"method": method, "url": url, "headers": headers or {}}

    async def send(self, _req: dict, stream: bool = True) -> _FakeUpstreamResponse:
        del stream
        return self._responses.pop(0)

    async def aclose(self) -> None:
        self.closed = True


async def test_health_reports_serverless_limits(api_client: AsyncClient) -> None:
    resp = await api_client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["deploymentMode"] == "serverless"
    assert body["ytDlpVersion"]
    assert body["functionMaxDurationSeconds"] == 300
    assert body["streamTimeoutSeconds"] == 60
    assert resp.headers["x-content-type-options"] == "nosniff"
    assert resp.headers["x-frame-options"] == "DENY"


async def test_inspect_valid_and_invalid_urls(
    api_client: AsyncClient,
    fake_service: FakeYouTubeService,
) -> None:
    ok_resp = await api_client.post(
        "/api/v1/youtube/inspect",
        json={"url": "https://youtu.be/jNQXAC9IVRw"},
    )
    assert ok_resp.status_code == 200
    data = ok_resp.json()
    assert data["videoId"] == "jNQXAC9IVRw"
    assert data["audio"]["container"] == "webm"
    assert "url" not in data["audio"]
    assert (
        fake_service.inspect_calls[0].canonical_url == "https://www.youtube.com/watch?v=jNQXAC9IVRw"
    )

    bad_resp = await api_client.post(
        "/api/v1/youtube/inspect",
        json={"url": "https://evil.example.com/watch?v=jNQXAC9IVRw"},
    )
    assert bad_resp.status_code == 400
    assert bad_resp.json()["error"]["code"] == "UNSUPPORTED_HOST"


async def test_stream_proxies_chunks_and_closes_upstream(api_client: AsyncClient) -> None:
    payload = b"OggSfake-audio-stream" * 2048
    upstream = _FakeUpstreamResponse(
        200,
        payload=payload,
        headers={"content-length": str(len(payload))},
    )
    fake_http = _FakeAsyncClient([upstream])

    with patch("app.api.youtube.httpx.AsyncClient", return_value=fake_http):
        resp = await api_client.post(
            "/api/v1/youtube/stream",
            json={"url": "https://youtu.be/jNQXAC9IVRw"},
        )

    assert resp.status_code == 200
    assert resp.content == payload
    assert resp.headers["content-type"] == "audio/webm"
    assert int(resp.headers["content-length"]) == len(payload)
    assert resp.headers["x-ytwin-video-id"] == "jNQXAC9IVRw"
    assert resp.headers["x-ytwin-container"] == "webm"
    assert resp.headers["x-ytwin-codec"] == "opus"
    assert resp.headers["cache-control"] == "no-store"
    assert upstream.closed is True
    assert fake_http.closed is True


async def test_stream_rejects_oversized_content_length(api_client: AsyncClient) -> None:
    upstream = _FakeUpstreamResponse(200, headers={"content-length": str(10 * 1024 * 1024)})
    fake_http = _FakeAsyncClient([upstream])

    with patch("app.api.youtube.httpx.AsyncClient", return_value=fake_http):
        resp = await api_client.post(
            "/api/v1/youtube/stream",
            json={"url": "https://youtu.be/jNQXAC9IVRw"},
        )

    assert resp.status_code == 413
    assert resp.json()["error"]["code"] == "SIZE_LIMIT_EXCEEDED"
    assert upstream.closed is True
    assert fake_http.closed is True


async def test_stream_rejects_unsafe_redirect_target(api_client: AsyncClient) -> None:
    redirect = _FakeUpstreamResponse(302, headers={"location": "https://127.0.0.1/secret"})
    fake_http = _FakeAsyncClient([redirect])

    with patch("app.api.youtube.httpx.AsyncClient", return_value=fake_http):
        resp = await api_client.post(
            "/api/v1/youtube/stream",
            json={"url": "https://youtu.be/jNQXAC9IVRw"},
        )

    assert resp.status_code == 502
    assert resp.json()["error"]["code"] == "ACQUISITION_FAILED"
    assert redirect.closed is True
    assert fake_http.closed is True


async def test_stream_maps_upstream_403_cleanly(api_client: AsyncClient) -> None:
    forbidden = _FakeUpstreamResponse(403)
    fake_http = _FakeAsyncClient([forbidden])

    with patch("app.api.youtube.httpx.AsyncClient", return_value=fake_http):
        resp = await api_client.post(
            "/api/v1/youtube/stream",
            json={"url": "https://youtu.be/jNQXAC9IVRw"},
        )

    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "UNSUPPORTED_SOURCE"


async def test_cors_allows_configured_origin_and_blocks_others(api_client: AsyncClient) -> None:
    allowed = await api_client.options(
        "/api/v1/youtube/inspect",
        headers={
            "Origin": "https://yt.axshy.xyz",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert allowed.headers.get("access-control-allow-origin") == "https://yt.axshy.xyz"

    blocked = await api_client.options(
        "/api/v1/youtube/inspect",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert blocked.headers.get("access-control-allow-origin") is None


async def test_rate_limit_and_error_passthrough() -> None:
    settings = Settings(
        environment="test",
        rate_limit_inspect_per_minute=1,
        rate_limit_stream_per_minute=1,
    )
    service = FakeYouTubeService()
    app = create_app(settings=settings, youtube_service=service)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r1 = await client.post(
            "/api/v1/youtube/inspect", json={"url": "https://youtu.be/jNQXAC9IVRw"}
        )
        assert r1.status_code == 200
        r2 = await client.post(
            "/api/v1/youtube/inspect", json={"url": "https://youtu.be/jNQXAC9IVRw"}
        )
        assert r2.status_code == 429
        assert r2.json()["error"]["code"] == "RATE_LIMITED"

        service.resolve_error = ApiError(
            code="DURATION_LIMIT_EXCEEDED",
            message="Video exceeds maximum duration.",
            status_code=422,
        )
        s1 = await client.post(
            "/api/v1/youtube/stream", json={"url": "https://youtu.be/jNQXAC9IVRw"}
        )
        assert s1.status_code == 422
        assert s1.json()["error"]["code"] == "DURATION_LIMIT_EXCEEDED"


async def test_legacy_stateful_jobs_routes_are_absent(api_client: AsyncClient) -> None:
    resp = await api_client.post(
        "/api/v1/youtube/jobs", json={"url": "https://youtu.be/jNQXAC9IVRw"}
    )
    assert resp.status_code == 404


def test_httpx_dependency_available() -> None:
    assert httpx.__version__
