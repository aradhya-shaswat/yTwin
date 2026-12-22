# Changelog

All notable changes to yTwin are documented in this file.

## 0.1.0 — 2026-12-22

Initial public release.

### Added

- Single-repository monorepo managed with **Bun workspaces** (`package.json`, `bun.lock`) for `apps/web` and `packages/shared-types`, and a self-contained `uv` project (`apps/api/pyproject.toml`, `apps/api/uv.lock`) for `apps/api`.
- Dual-project **Vercel** deployment configuration (`apps/web/vercel.json` → `https://yt.axshy.xyz` and `apps/api/vercel.json` → `https://api.yt.axshy.xyz`) using native static Vite builds and Vercel Python Functions (no Docker).
- Stateless, request-scoped FastAPI YouTube acquisition API using embedded `yt-dlp` 2026.12.12, `yt-dlp-ejs` 0.9.0, the PyPI `deno` 2.9.10 wheel, and direct `httpx` chunked binary streaming (`POST /api/v1/youtube/stream`) with zero `/tmp` buffering and zero cross-instance job state.
- Strict client/server YouTube URL validator, upstream media host & redirect SSRF checks, duration/size/stream-timeout bounds tuned for Vercel Fluid Compute (`maxDuration: 300`), restrictive CORS, and best-effort per-instance burst rate limits.
- Dedicated FFmpeg WebAssembly Web Worker powered by `@ffmpeg/core` 0.13.0 (FFmpeg 9.0.2), served strictly from yTwin's own origin and loaded lazily on first use with Emscripten 6 `mainScriptUrlOrBlob` WASM Blob URL resolution.
- Zero-copy `WORKERFS` input mounting with `MEMFS` fallback, `ffprobe` JSON stream inspection and output verification, and OPFS incremental staging for streamed YouTube audio with Blob fallback.
- MP3 CBR output presets (128, 160, 192, 256, 320 kbps via `libmp3lame`) and 16-bit PCM WAV output (`pcm_s16le`) preserving source sample rate and channel count.
- Editorial utility frontend supporting YouTube URL workflow, local file drag-and-drop and picker, sequential local batch queue, live progress/elapsed timing, cancellation, audio preview, and download.
- Unit, API streaming, FFmpeg conversion, and Playwright desktop/mobile E2E tests, plus GitHub Actions CI.
- Architecture, API, security, privacy, licensing, performance, Vercel deployment, and ADR documentation.
