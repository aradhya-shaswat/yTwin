# ADR 0002: Direct `@ffmpeg/core` loading inside a dedicated Web Worker

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

`@ffmpeg/ffmpeg` spawns its own internal worker and abstracts direct Emscripten FS controls. yTwin needs `WORKERFS` zero-copy mounting, built-in `ffprobe` JSON inspection, `setProgress` events, and deterministic mid-encode cancellation. Testing `@ffmpeg/core@0.13.0` (Emscripten 6.0.10) in Chromium also revealed that its loader overrides `Module.locateFile` and reads the `.wasm` URL from a base64 JSON hash inside `mainScriptUrlOrBlob`.

## Decision

Use the pinned `@ffmpeg/core@0.13.0` single-threaded ESM build directly inside yTwin's own module Web Worker (`apps/web/src/workers/conversion.worker.ts`). Copy `ffmpeg-core.js` and `ffmpeg-core.wasm` into `apps/web/public/ffmpeg/` via `scripts/sync-ffmpeg-core.mjs` during install/dev/build so assets load strictly from yTwin's own origin. Stream `.wasm` bytes with progress, wrap them in a short-lived Blob URL, pass it via `mainScriptUrlOrBlob`'s `#btoa(JSON.stringify({ wasmURL }))` protocol, and revoke temporary Blob URLs once initialization resolves.

## Consequences

- Eliminates nested worker-in-worker indirection and external CDN dependencies.
- Enables real byte-level WASM download progress, `WORKERFS` mounting, and `ffprobe` verification.
- Terminating and recreating the worker gives instant cancellation during synchronous WASM encoding.
- Requires `blob:` in `script-src`, `worker-src`, and `connect-src` CSP directives in `apps/web/vercel.json`.
