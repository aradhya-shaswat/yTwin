# Privacy

yTwin is designed around minimal data movement and zero persistent storage.

## Local media files

- Local files selected or dropped in the browser are **never uploaded** to the yTwin API or any external server.
- Files are read through the browser `File` API and mounted into the FFmpeg WebAssembly Web Worker via `WORKERFS` (with `MEMFS` fallback).
- Output Blob URLs live only in browser memory for the current tab and are revoked when reset or closed.

## YouTube URLs

YouTube processing is **not** 100% local because browsers cannot directly fetch YouTube media streams:

1. The browser sends the validated YouTube URL to the serverless FastAPI acquisition API at `https://api.yt.axshy.xyz`.
2. Inside the single request, the function resolves the native audio-only stream via `yt-dlp` and proxies the bytes directly from upstream to the browser via `httpx` streaming.
3. No audio file is written to persistent storage, cached, or buffered on disk.
4. Audio encoding to MP3 or WAV happens entirely inside the user's browser.

## What yTwin does not collect

- No user accounts or registration.
- No conversion history.
- No database or Redis.
- No permanent media storage.
- No third-party analytics, pixels, or advertising scripts.
- No external web-font CDN requests.
- No browser cookies or YouTube session credentials.

## Logs

The acquisition API emits single-line structured JSON operational logs containing event names, video IDs, container types, byte counts, and error codes. It does not log media contents or user cookies.
