# ADR 0003: Serverless `yt-dlp` with bundled `deno` PyPI wheel and direct streaming

- **Status:** Accepted (supersedes stateful job manager / Docker approach)
- **Date:** 2026-12-22

## Context

Vercel Python Functions are serverless, ephemeral, and have no Docker runtime when using the native Python runtime. Multi-request in-memory job registries, background workers, and `/tmp` staging break across serverless cold starts and horizontal instances. Additionally, modern `yt-dlp` requires `yt-dlp-ejs` and an external JavaScript runtime (Deno recommended).

## Decision

1. Pin `deno==2.9.10` (MIT PyPI wheel, ~41 MB compressed manylinux wheel) directly in `apps/api/pyproject.toml` so `deno.find_deno_bin()` runs natively inside Vercel Python Functions well under the 500 MB uncompressed bundle limit.
2. Replace the multi-request job queue (`POST /jobs`, SSE, `GET /media`, `DELETE`) with two stateless, request-scoped endpoints: `POST /api/v1/youtube/inspect` and `POST /api/v1/youtube/stream`.
3. Stream audio bytes directly from the validated upstream YouTube HTTPS host to the browser via `httpx.AsyncClient().send(..., stream=True)` inside FastAPI `StreamingResponse` (64 KB chunks), enforcing redirect SSRF checks, `max_media_bytes`, and `stream_timeout_seconds` within Vercel Fluid Compute's 300s `maxDuration`.

## Consequences

- Zero cross-instance state, zero Redis/database, zero `/tmp` disk buffering, and zero Docker.
- Real byte-level progress comes directly from the browser's `ReadableStream` + `Content-Length`.
- Cancelling via `AbortController` immediately closes the upstream connection.
- Per-instance rate limiting is best-effort only; Vercel Firewall is recommended for global limits.
- Datacenter IPs remain subject to YouTube HTTP 403/429 limits, which fail cleanly without bypass hacks.
