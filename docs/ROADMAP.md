# Roadmap

Completed in **0.1.0**:

- Single-repository monorepo managed with **Bun workspaces** and self-contained `uv` project in `apps/api`.
- Dual-project **Vercel** deployment setup (`apps/web` → `https://yt.axshy.xyz`, `apps/api` → `https://api.yt.axshy.xyz`) with no Docker.
- Stateless FastAPI acquisition API using embedded `yt-dlp`, `yt-dlp-ejs`, bundled `deno` PyPI wheel, and direct `httpx` chunked streaming.
- Browser-side FFmpeg 9.0.2 WebAssembly conversion worker with `WORKERFS`, `ffprobe` verification, lazy same-origin loading, and hard cancellation.
- MP3 CBR presets (128, 160, 192, 256, 320 kbps) and 16-bit PCM WAV output.
- Sequential local file batch queue and OPFS incremental staging for streamed YouTube audio.
- Unit, conversion, streaming API, and Playwright Chromium E2E test suites, plus GitHub Actions CI.

## Planned follow-ups

- **Cross-browser E2E matrix:** Run Playwright checks against Firefox and WebKit/Safari alongside Chromium.
- **Custom LGPL FFmpeg WASM build:** Evaluate compiling a stripped LGPL-only `@ffmpeg/core` binary containing only required demuxers, audio decoders, `pcm_s16le`, and `libmp3lame`.
- **Large video benchmarks:** Add automated 250 MB local video browser memory profiling and longer Vercel Fluid Compute streaming tests.
- **Optional multi-threaded core:** Explore opt-in `@ffmpeg/core-mt` or JSPI builds where cross-origin isolation and browser support allow measurable gains without breaking thumbnails.
- **Playlist selection:** Allow inspecting a playlist and queueing explicitly selected videos within execution limits.
- **Cover art embedding:** Optional sanitized ID3 APIC thumbnail attachment for MP3 outputs.
