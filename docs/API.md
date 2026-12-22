# HTTP API Reference

Production origin: `https://api.yt.axshy.xyz` (base prefix `/api/v1`).

The API is **stateless and request-scoped** for Vercel Python Functions. There is no persistent job store, no background worker, and no `/tmp` media staging.

All JSON responses use `camelCase` keys matching `@ytwin/shared-types`. Errors never expose Python stack traces or raw extractor internals:

```json
{
  "error": {
    "code": "INVALID_URL",
    "message": "Only official YouTube video URLs are supported.",
    "retryable": false
  }
}
```

## Endpoints

### `GET /api/v1/health`

Returns service health, `deploymentMode: "serverless"`, installed `yt-dlp` version, JS runtime detection state (`deno` / `node`), and configured limits (`maxDurationSeconds`, `maxMediaBytes`, `functionMaxDurationSeconds`, `streamTimeoutSeconds`).

### `POST /api/v1/youtube/inspect`

Body: `{ "url": "https://www.youtube.com/watch?v=..." }`

Validates the URL, inspects metadata with `yt-dlp` (`download=False`), selects the preferred native progressive audio-only stream summary, and returns:

- `videoId`, `canonicalUrl`, `title`, `uploader`, `durationSeconds`, `thumbnailUrl`
- `sourceStatus`: `"available" | "live" | "unavailable"`
- `audio`: `{ container, codec, bitrateKbps, sampleRateHz, channels, estimatedBytes } | null`
- `withinLimits`, `limitWarning`

Never returns raw extractor dictionaries or direct stream URLs.

### `POST /api/v1/youtube/stream`

Body: `{ "url": "https://www.youtube.com/watch?v=..." }`

Single-request streaming endpoint:

1. Validates the YouTube URL strictly.
2. Resolves the best non-DRC progressive HTTPS audio-only stream URL server-side via `yt-dlp`.
3. Validates the resolved upstream URL (and up to 3 redirect hops) against SSRF (`https://` only, allowlisted YouTube media host suffixes, no IP literals or credentials).
4. Streams bytes directly from upstream to the browser via `httpx.AsyncClient` in `64 KB` chunks without buffering to disk or RAM.
5. Stops cleanly on client disconnect, `max_media_bytes`, or `stream_timeout_seconds`.

Response headers:

- `Content-Type` matching container (`audio/webm`, `audio/mp4`, etc.)
- `Content-Length` (when provided by upstream and within limits)
- `Content-Disposition: attachment; filename="ytwin-<videoId>.<ext>"`
- `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Accel-Buffering: no`
- `X-yTwin-Video-Id`, `X-yTwin-Title` (URL-encoded), `X-yTwin-Uploader` (URL-encoded), `X-yTwin-Container`, `X-yTwin-Codec`, `X-yTwin-Duration`, `X-yTwin-Sample-Rate`, `X-yTwin-Channels`

## Progress tracking and cancellation in serverless mode

Because Vercel Python Functions do not guarantee that two requests reach the same instance, yTwin tracks acquisition progress directly in the browser from the `POST /api/v1/youtube/stream` `ReadableStream` and `Content-Length` header. Cancellation aborts the `fetch` request via `AbortController`, closing the connection and triggering `upstream.aclose()` inside FastAPI.

## Error codes

`INVALID_URL`, `UNSUPPORTED_HOST`, `UNSUPPORTED_SOURCE`, `VIDEO_UNAVAILABLE`, `ACQUISITION_FAILED`, `DURATION_LIMIT_EXCEEDED`, `SIZE_LIMIT_EXCEEDED`, `RATE_LIMITED`, `STREAM_TIMEOUT`, `INTERNAL_ERROR`.

## Rate limiting caveat

In-memory sliding-window rate limits in `app/security/rate_limit.py` apply **per warm serverless instance** only (best-effort burst guard). For global cross-instance enforcement on Vercel without Redis or a database, configure Vercel Firewall / WAF rate-limiting rules on `api.yt.axshy.xyz`.
