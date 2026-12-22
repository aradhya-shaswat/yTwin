# FFmpeg WebAssembly

yTwin uses **`@ffmpeg/core` 0.13.0** (single-threaded ESM build) directly inside `apps/web/src/workers/conversion.worker.ts`.

## Verified build metadata

- **FFmpeg version:** 9.0.2
- **Compiler:** Emscripten 6.0.10 (`-O3 -msimd128 -fexceptions`)
- **Libraries:** `libavutil 61.1.102`, `libavcodec 63.1.102`, `libavformat 63.1.102`, `libavfilter 12.1.102`, `libswscale 10.1.102`, `libswresample 7.1.102`
- **Build flags:** `--enable-gpl --enable-libx264 --enable-libvpx --enable-libmp3lame --enable-libtheora --enable-libvorbis --enable-libopus --enable-zlib --enable-libwebp --enable-libfreetype --enable-libfribidi --enable-libharfbuzz --enable-libass --enable-libzimg --enable-libdav1d`
- **Asset sizes (uncompressed):**
  - `ffmpeg-core.js`: 114,239 bytes
  - `ffmpeg-core.wasm`: 34,716,119 bytes
- **Filesystems compiled in:** `MEMFS`, `NODEFS`, `WORKERFS`
- **Built-in entrypoints:** `exec`, `ffprobe`, `setLogger`, `setProgress`, `reset`, `FS`

## Same-origin serving

`scripts/sync-ffmpeg-core.mjs` copies `dist/esm/ffmpeg-core.js` and `dist/esm/ffmpeg-core.wasm` into `apps/web/public/ffmpeg/` during `postinstall`, `predev`, and `prebuild`. That directory is gitignored so the 34.7 MB binary is never committed to Git.

The worker fetches both files from `/ffmpeg/` on yTwin's own origin (no runtime CDN requests), streams the `.wasm` bytes to report download progress, imports the loader script text through a short-lived Blob URL, and passes the `.wasm` Blob URL to Emscripten 6 via `mainScriptUrlOrBlob`'s base64 `#{"wasmURL":...}` hash protocol (revoking both Blob URLs once initialization resolves).

## Verified codec coverage

- **Encoders:** `libmp3lame`, `pcm_s16le` (plus `pcm_s24le`, `flac`, `aac`, `libopus`, `libvorbis`)
- **Decoders:** `aac`, `opus`, `libopus`, `mp3`, `mp3float`, `flac`, `vorbis`, `pcm_s16le`, `pcm_s24le`, `pcm_f32le`, `alac`, `ac3`, `eac3`, `wmav2`
- **Demuxers:** `mov,mp4,m4a,3gp,3g2,mj2`, `matroska,webm`, `mp3`, `wav`, `flac`, `ogg`, `aac`
- **Muxers:** `mp3`, `wav`

Automated verification runs in `apps/web/tests/ffmpeg-conversion.test.ts` on every `bun run test:web` and CI run.

## Single-threaded trade-off and cancellation

yTwin intentionally uses the single-threaded core rather than `@ffmpeg/core-mt`:

- Avoids requiring `COOP`/`COEP` cross-origin isolation headers (which interfere with third-party YouTube thumbnail images).
- Works consistently across browsers without `SharedArrayBuffer` restrictions.
- Because synchronous WASM `exec()` blocks the worker event loop while running, cancelling an active encode terminates and lazily recreates the Web Worker for instant, deterministic cancellation.
