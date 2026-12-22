"""Typed API error definitions matching packages/shared-types."""

from __future__ import annotations

from typing import Literal

ApiErrorCode = Literal[
    "INVALID_URL",
    "UNSUPPORTED_HOST",
    "UNSUPPORTED_SOURCE",
    "VIDEO_UNAVAILABLE",
    "ACQUISITION_FAILED",
    "DURATION_LIMIT_EXCEEDED",
    "SIZE_LIMIT_EXCEEDED",
    "RATE_LIMITED",
    "STREAM_TIMEOUT",
    "INTERNAL_ERROR",
]


class ApiError(Exception):
    """Domain error serialized cleanly without exposing stack traces."""

    def __init__(
        self,
        code: ApiErrorCode,
        message: str,
        status_code: int = 400,
        retryable: bool = False,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.retryable = retryable
        self.headers = headers or {}

    def to_payload(self) -> dict[str, object]:
        return {
            "code": self.code,
            "message": self.message,
            "retryable": self.retryable,
        }
