"""In-memory sliding-window per-IP rate limiter."""

from __future__ import annotations

import math
import threading
import time
from collections import deque

from fastapi import Request

from app.errors import ApiError


class SlidingWindowRateLimiter:
    """Thread-safe rolling 60-second rate limiter suitable for single-instance APIs."""

    def __init__(self, limit: int, window_seconds: float = 60.0) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def check(self, key: str, now: float | None = None) -> None:
        current = time.monotonic() if now is None else now
        cutoff = current - self.window_seconds
        with self._lock:
            bucket = self._hits.setdefault(key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.limit:
                retry_after = max(1, math.ceil(self.window_seconds - (current - bucket[0])))
                raise ApiError(
                    code="RATE_LIMITED",
                    message=(
                        f"Too many requests from this network. Try again in {retry_after} seconds."
                    ),
                    status_code=429,
                    retryable=True,
                    headers={"Retry-After": str(retry_after)},
                )
            bucket.append(current)

    def prune(self, now: float | None = None) -> None:
        current = time.monotonic() if now is None else now
        cutoff = current - self.window_seconds
        with self._lock:
            stale = [
                key for key, bucket in self._hits.items() if not bucket or bucket[-1] <= cutoff
            ]
            for key in stale:
                del self._hits[key]


def extract_client_ip(request: Request, trust_proxy_headers: bool) -> str:
    """Extract client IP, honoring proxy headers only when explicitly trusted."""
    if trust_proxy_headers:
        forwarded_for = request.headers.get("x-forwarded-for")
        if forwarded_for:
            first_hop = forwarded_for.split(",", 1)[0].strip()
            if first_hop:
                return first_hop
        real_ip = request.headers.get("x-real-ip")
        if real_ip and real_ip.strip():
            return real_ip.strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"
