# Dependencies and Licences

This inventory reflects pinned versions in `package.json`, `apps/web/package.json`, `apps/api/pyproject.toml`, `bun.lock`, and `apps/api/uv.lock`.

## Critical binary licence notice

**`@ffmpeg/core` 0.13.0** ships an MIT-licensed repository `LICENSE` file alongside its npm package, but its **`package.json` declares `GPL-2.0-or-later`**, and inspecting its runtime `-version` configuration confirms it was compiled with:

```text
--enable-gpl --enable-libx264 --enable-libvpx --enable-libmp3lame --enable-libtheora
--enable-libvorbis --enable-libopus --enable-zlib --enable-libwebp --enable-libfreetype
--enable-libfribidi --enable-libharfbuzz --enable-libass --enable-libzimg --enable-libdav1d
```

Because GPL-licensed components (`--enable-gpl`, `libx264`) are linked into `ffmpeg-core.wasm`, the **compiled WASM binary is governed by GPL-2.0-or-later**, even though `libmp3lame` itself is LGPL.

- yTwin's own source code is **MIT** licensed (GPL-compatible).
- The compiled `ffmpeg-core.wasm` binary is **not** committed to Git; it is copied reproducibly from `@ffmpeg/core` during install/build.
- Deployments serving `ffmpeg-core.wasm` should retain upstream source attribution to https://github.com/ffmpegwasm/ffmpeg.wasm (see [ADR 0004](adr/0004-licensing-and-gpl-compliance.md)).

## Frontend runtime dependencies

| Package        | Version | Licence                                             | Purpose                                                                              |
| -------------- | ------- | --------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `react`        | 19.3.1  | MIT                                                 | UI runtime                                                                           |
| `react-dom`    | 19.3.1  | MIT                                                 | DOM renderer                                                                         |
| `lucide-react` | 1.95.0  | ISC                                                 | Minimal UI icons                                                                     |
| `@ffmpeg/core` | 0.13.0  | **GPL-2.0-or-later** (binary) / MIT (wrapper files) | Single-threaded FFmpeg 9.0.2 WASM (`libmp3lame`, `pcm_s16le`, `ffprobe`, `WORKERFS`) |
| `@ffmpeg/util` | 0.13.0  | MIT                                                 | Ecosystem companion package                                                          |

## Python API runtime dependencies (`apps/api/pyproject.toml`)

| Package             | Version    | Licence                   | Purpose                                                                               |
| ------------------- | ---------- | ------------------------- | ------------------------------------------------------------------------------------- |
| `fastapi`           | 0.168.4    | MIT                       | Serverless HTTP & streaming API framework                                             |
| `uvicorn`           | 0.58.0     | BSD-3-Clause              | Local development ASGI server                                                         |
| `httpx`             | 0.29.0     | BSD-3-Clause              | Direct async chunked upstream audio streaming                                         |
| `pydantic`          | 2.14.4     | MIT                       | Request/response schema validation                                                    |
| `pydantic-settings` | 2.16.4     | MIT                       | Environment variable configuration                                                    |
| `yt-dlp`            | 2026.12.12 | Unlicense                 | Embedded YouTube metadata & audio stream resolution                                   |
| `yt-dlp-ejs`        | 0.9.0      | Unlicense AND MIT AND ISC | External JS challenge-solver scripts for `yt-dlp`                                     |
| `deno`              | 2.9.10     | MIT                       | PyPI wheel bundling the Deno binary (41.0 MB compressed Linux wheel) for `yt-dlp` EJS |

## Tooling & test dependencies (not shipped to end users)

- **JS/TS (Bun):** `vite` 8.4.5 (MIT), `typescript` 6.0.3 (Apache-2.0), `vitest` 5.1.2 (MIT), `@playwright/test` 1.66.1 (Apache-2.0), `eslint` 10.17.0 (MIT), `typescript-eslint` 8.77.0 (MIT), `prettier` 3.10.3 (MIT), `@testing-library/react` 16.3.3 (MIT), `happy-dom` 21.0.4 (MIT).
- **Python (`uv`):** `pytest` 9.2.0 (MIT), `pytest-asyncio` 1.5.0 (Apache-2.0), `ruff` 0.17.8 (MIT), `pyright` 1.1.414 (MIT).
