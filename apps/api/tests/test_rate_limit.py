"""Tests for sliding-window rate limiter and IP extraction."""

from __future__ import annotations

import pytest
from starlette.requests import Request

from app.errors import ApiError
from app.security.rate_limit import SlidingWindowRateLimiter, extract_client_ip


def test_rate_limiter_enforces_limit_and_recovers() -> None:
    limiter = SlidingWindowRateLimiter(limit=2, window_seconds=60.0)
    limiter.check("1.2.3.4", now=100.0)
    limiter.check("1.2.3.4", now=110.0)
    with pytest.raises(ApiError) as exc_info:
        limiter.check("1.2.3.4", now=120.0)
    assert exc_info.value.code == "RATE_LIMITED"
    assert exc_info.value.status_code == 429
    assert "Retry-After" in exc_info.value.headers

    # Different client is unaffected.
    limiter.check("5.6.7.8", now=120.0)

    # Window rolls forward after 60s from earliest hit.
    limiter.check("1.2.3.4", now=161.0)
    limiter.prune(now=300.0)


def test_extract_client_ip_respects_trust_flag() -> None:
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "headers": [(b"x-forwarded-for", b"203.0.113.9, 10.0.0.1")],
        "client": ("127.0.0.1", 12345),
    }
    request = Request(scope)
    assert extract_client_ip(request, trust_proxy_headers=False) == "127.0.0.1"
    assert extract_client_ip(request, trust_proxy_headers=True) == "203.0.113.9"
