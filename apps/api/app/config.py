"""Application configuration loaded from environment variables."""

from __future__ import annotations

import logging
import os
import shutil
import sys
import sysconfig
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger(__name__)


def _is_usable_binary(path: Path) -> bool:
    return path.is_file() and (os.name == "nt" or os.access(path, os.X_OK))


def _deno_fallback_candidates(deno_module_file: str | None) -> list[Path]:
    """Candidate locations where serverless bundlers (e.g. Vercel) may place `deno`."""
    exe = "deno" + (sysconfig.get_config_var("EXE") or (".exe" if os.name == "nt" else ""))
    roots: list[Path] = []
    if deno_module_file:
        pkg_dir = Path(deno_module_file).resolve().parent
        # site-packages/deno -> site-packages, parent venv/task dirs
        roots.extend([pkg_dir, pkg_dir.parent, pkg_dir.parent.parent, pkg_dir.parent.parent.parent])
    roots.extend(
        [
            Path(sys.prefix),
            Path(sys.base_prefix),
            Path(sys.executable).resolve().parent,
            Path.cwd(),
            Path("/var/task"),
        ]
    )

    candidates: list[Path] = []
    seen: set[Path] = set()
    for root in roots:
        for rel in (
            Path("bin") / exe,
            Path("Scripts") / exe,
            Path("vendor") / "bin" / exe,
            Path("_vendor") / "bin" / exe,
            Path(".venv") / "bin" / exe,
            Path(exe),
        ):
            candidate = root / rel
            if candidate not in seen:
                seen.add(candidate)
                candidates.append(candidate)
    return candidates


def _find_bundled_deno() -> str | None:
    """Locate the Deno binary bundled via the PyPI `deno` wheel, if installed."""
    deno_file: str | None = None
    try:
        import deno  # type: ignore[import-untyped]

        raw_file = getattr(deno, "__file__", None)
        deno_file = raw_file if isinstance(raw_file, str) else None
        finder = getattr(deno, "find_deno_bin", None)
        if callable(finder):
            candidate = finder()
            if isinstance(candidate, str) and _is_usable_binary(Path(candidate)):
                return candidate
    except ImportError:
        logger.debug("deno PyPI package is not installed")
        return None
    except Exception as exc:
        logger.warning(
            "deno.find_deno_bin() failed (%s: %s); checking fallback paths",
            type(exc).__name__,
            exc,
        )

    for candidate in _deno_fallback_candidates(deno_file):
        if _is_usable_binary(candidate):
            return str(candidate)

    logger.warning(
        "bundled deno binary not found (deno_file=%s, prefix=%s, cwd=%s)",
        deno_file,
        sys.prefix,
        Path.cwd(),
    )
    return None


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="YTWIN_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    service_name: str = "ytwin-api"
    environment: Literal["development", "production", "test"] = "development"
    log_level: str = "INFO"

    host: str = "127.0.0.1"
    port: int = 8000

    # Restrictive CORS origins (production + local Vite dev).
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "https://yt.axshy.xyz",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
    )
    cors_origin_regex: str | None = None

    # Honor proxy IP headers when running behind Vercel's edge network.
    trust_proxy_headers: bool = True

    # Serverless execution & streaming limits (tuned for Vercel Fluid Compute 300s Hobby cap).
    function_max_duration_seconds: int = Field(default=300, ge=10, le=1800)
    stream_timeout_seconds: int = Field(default=270, ge=10, le=1770)
    max_duration_seconds: int = Field(default=3600, ge=60, le=14400)
    max_media_bytes: int = Field(default=150 * 1024 * 1024, ge=1024 * 1024)
    stream_chunk_bytes: int = Field(default=64 * 1024, ge=8 * 1024, le=1024 * 1024)

    # Best-effort per-instance rolling 60s burst guard (Vercel Firewall handles global limits).
    rate_limit_inspect_per_minute: int = Field(default=20, ge=1, le=600)
    rate_limit_stream_per_minute: int = Field(default=10, ge=1, le=300)

    # yt-dlp JavaScript runtime configuration.
    # "auto" prefers bundled PyPI deno wheel, then PATH deno, then PATH node.
    js_runtime: str = "auto"
    js_runtime_path: str | None = None
    allow_remote_ejs: bool = False
    yt_dlp_socket_timeout: int = Field(default=20, ge=5, le=120)

    def resolve_js_runtime(self) -> tuple[str | None, str | None]:
        """Return (runtime_name, executable_path) for yt-dlp."""
        requested = self.js_runtime.strip().lower()
        if not requested or requested == "none":
            return (None, None)

        candidates = ("deno", "node") if requested == "auto" else (requested,)

        for name in candidates:
            if name not in {"deno", "node", "quickjs"}:
                continue
            if self.js_runtime_path and requested != "auto":
                path = Path(self.js_runtime_path)
                if path.exists():
                    return (name, str(path))
            if name == "deno":
                bundled = _find_bundled_deno()
                if bundled:
                    return ("deno", bundled)
            found = shutil.which(name)
            if found:
                return (name, found)
        logger.warning("no JS runtime found for requested=%s", requested)
        return (None, None)


@lru_cache
def get_settings() -> Settings:
    return Settings()
