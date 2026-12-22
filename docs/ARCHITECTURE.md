# Architecture

yTwin separates **source acquisition** from **media conversion** inside a single Git repository, deployed as two Vercel projects with zero Docker infrastructure.

```text
                      yTwin (yt.axshy.xyz)
                     React + TypeScript + Vite
                              |
              +---------------+---------------+
              |                               |
          Local media                    YouTube URL
              |                               |
        Browser File API         Vercel Python Function
              |                   (api.yt.axshy.xyz)
              |                       FastAPI
              |                       yt-dlp + deno wheel
              |                               |
              |                   Direct HTTPS upstream stream
              |                   (httpx, 64 KB chunks, no /tmp)
              |                               |
              +---------------+---------------+
                              |
                       Browser storage
                        (OPFS / Blob)
                              |
                        FFmpeg WASM
                        (Web Worker)
                              |
                    +---------+---------+
                    |                   |
                   MP3                 WAV
                    |                   |
                    +---------+---------+
                              |
                        Audio preview
                              |
                         Download
```

## Boundaries

- **`apps/web` (`https://yt.axshy.xyz`)** — Static Vite build managed with Bun workspaces. Owns UI state, local file handling, OPFS/Blob staging, the FFmpeg WebAssembly Web Worker, preview, and downloads. Local files never leave the browser.
- **`apps/api` (`https://api.yt.axshy.xyz`)** — Self-contained `uv` Python project deployed to Vercel Python Functions (Fluid Compute). Validates YouTube URLs, resolves native progressive audio-only streams via the embedded `yt-dlp` Python API and bundled `deno` wheel, and streams audio bytes directly to the browser with `httpx`. Never persists files, never stores cross-request state, and never runs FFmpeg.
- **`packages/shared-types`** — Shared TypeScript API and worker contracts consumed directly via Bun workspaces.

## Key decisions

See `docs/adr/`:

- [ADR 0001](adr/0001-monorepo-and-browser-conversion.md) — Monorepo, Bun workspaces, and browser-side conversion
- [ADR 0002](adr/0002-ffmpeg-core-direct-worker.md) — Direct `@ffmpeg/core` loading in a dedicated Web Worker
- [ADR 0003](adr/0003-yt-dlp-embedded-python-api.md) — Serverless `yt-dlp`, `deno` PyPI wheel, and direct streaming
- [ADR 0004](adr/0004-licensing-and-gpl-compliance.md) — Licensing and GPL-2.0-or-later compliance
