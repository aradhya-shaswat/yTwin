# Browser Compatibility

## Required capabilities

- ES2022 module Web Workers (`new Worker(url, { type: "module" })`)
- WebAssembly (SIMD recommended for speed, supported in `@ffmpeg/core` 0.13.0)
- `fetch` with `ReadableStream` (used for both lazy WASM download progress and direct YouTube audio streaming)
- `File` / `Blob` / `URL.createObjectURL`
- HTML5 `<audio controls>` playback for MP3 and WAV

## Storage behavior

- **Chromium (Chrome, Edge, Brave, Arc):** Full OPFS writable stream support for incremental YouTube audio staging and `WORKERFS` zero-copy mounting inside the Web Worker.
- **Firefox / Safari:** `WORKERFS` operates in module workers where supported; if OPFS writable handles are unavailable, `stageReadableStream` falls back automatically to in-memory Blob chunks bounded by `LOCAL_MAX_FILE_BYTES`.

## Testing status

- Automated E2E tests run in **Desktop Chromium (`1440×900`)** and **Mobile Chromium (`390×844`)** via Playwright (`bun run test:e2e`).
- Cross-browser verification on Firefox and WebKit/Safari is listed in [ROADMAP.md](ROADMAP.md).
