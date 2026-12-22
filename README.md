# yTwin

yTwin is a browser-based media-to-audio converter.

It supports local media files and a YouTube source
workflow, with MP3 and WAV output.

The frontend handles media conversion using
FFmpeg WebAssembly. A small Python service handles
YouTube source acquisition.

Official frontend: https://yt.axshy.xyz
Official API: https://api.yt.axshy.xyz
Source code: https://github.com/aradhya-shaswat/yTwin
Author: Aradhya (https://aradhya.xyz)

## Technology stack

- **Frontend:** React 19, TypeScript 6, Vite 8, CSS, Lucide React
- **Conversion engine:** `@ffmpeg/core` 0.13.0 (FFmpeg 9.0.2 WebAssembly, `libmp3lame`, `pcm_s16le`, `ffprobe`, `WORKERFS`) inside a dedicated Web Worker
- **Acquisition API:** Python 3.12+, FastAPI, `httpx`, Pydantic v2, `yt-dlp` 2026.12.12 (embedded Python API), `yt-dlp-ejs` 0.9.0, `deno` 2.9.10 PyPI wheel
- **Package management:** Bun workspaces (`package.json`, `bun.lock`) and `uv` (`apps/api/pyproject.toml`, `apps/api/uv.lock`)
- **Hosting:** Two Vercel projects connected to this single repository (`apps/web` static build and `apps/api` Python Functions runtime)

## Repository layout

```text
apps/
  web/           React + Vite frontend, FFmpeg WASM worker, vercel.json
  api/           Serverless FastAPI acquisition API, pyproject.toml, uv.lock, vercel.json
packages/
  shared-types/  Shared TypeScript API and worker contracts
scripts/         FFmpeg asset sync, dev runner, fixture generator, benchmark
tests/e2e/       Playwright browser end-to-end tests
docs/            Architecture, API, security, privacy, licensing, and ADRs
```

## Local development

Prerequisites:

- Bun 1.2+ (tested on 1.3.14)
- Python 3.12+ and `uv`

Install dependencies and generate the local media fixtures:

```bash
bun install
uv sync --directory apps/api
bun run fixtures
```

`bun install` runs `scripts/sync-ffmpeg-core.mjs`, copying `ffmpeg-core.js` and `ffmpeg-core.wasm` from the pinned `@ffmpeg/core` package into `apps/web/public/ffmpeg/` (gitignored) so the conversion engine loads strictly from yTwin's own origin.

`uv sync --directory apps/api` installs the pinned `deno` wheel so `yt-dlp` has a JavaScript runtime automatically with no separate Deno or Node installation required for Python.

Start both the Vite frontend (`http://127.0.0.1:5173`) and FastAPI service (`http://127.0.0.1:8000`):

```bash
bun run dev
```

Useful scripts:

```bash
bun run dev:web       # Frontend only (proxies /api to 127.0.0.1:8000)
bun run dev:api       # FastAPI acquisition service only
bun run typecheck     # TypeScript checks across shared-types and web
bun run typecheck:api # Pyright checks for apps/api
bun run lint          # ESLint + Prettier check
bun run lint:api      # Ruff lint + format check
bun run test:web      # Vitest unit, UI, and real FFmpeg WASM conversion tests
bun run test:api      # Pytest unit and streaming API tests (mocked extractor)
bun run test:e2e      # Playwright desktop + mobile browser tests
bun run benchmark     # Local @ffmpeg/core encoding benchmark
bun run build         # Production build for shared-types and web
bun run check         # Full typecheck, lint, test, and build suite
```

To run the opt-in live YouTube integration test (excluded from default CI):

```bash
uv run --directory apps/api pytest -m live -v
```

## Supported output formats

- **MP3 (CBR via `libmp3lame`):** 128, 160, 192, 256, or 320 kbps, with ID3v2.3 metadata preservation where available.
- **WAV (`pcm_s16le`):** Signed 16-bit little-endian PCM preserving the source sample rate and channel count.

Selecting a higher MP3 bitrate or choosing WAV does not recover audio quality absent from a compressed source.

## Browser requirements

- Modern Chromium, Firefox, or Safari with Web Workers, WebAssembly, ES Modules, and Blob URLs.
- Origin Private File System (OPFS) is used to stage streamed YouTube audio incrementally when available; browsers without writable OPFS fall back to in-memory Blob chunks.
- Initial page load does not fetch the FFmpeg WASM binary (~34.7 MB uncompressed); it downloads lazily on the first conversion or inspection.

## Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the two-project Vercel monorepo setup (`apps/web` → `https://yt.axshy.xyz`, `apps/api` → `https://api.yt.axshy.xyz`), verified Vercel Fluid Compute limits, environment variables, and CORS settings.

## Known limitations

- Single YouTube videos only in v1 (no playlist ingestion).
- Live streams, upcoming premieres, private videos, DRM-protected videos, and age/sign-in-gated videos are rejected rather than bypassed.
- Vercel Python Functions are bounded by Fluid Compute execution duration (`maxDuration: 300` seconds on Hobby) and cloud/datacenter IP reputation; YouTube may rate-limit or block datacenter IPs with HTTP 403/429.
- Batch queueing currently applies to local files and runs sequentially on a single Web Worker.
- `@ffmpeg/core` 0.13.0 is compiled with GPL-2.0-or-later flags (see [docs/DEPENDENCIES-AND-LICENCES.md](docs/DEPENDENCIES-AND-LICENCES.md)).
