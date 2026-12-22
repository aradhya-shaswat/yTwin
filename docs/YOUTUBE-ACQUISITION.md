# YouTube Acquisition

`apps/api` acquires native YouTube audio streams using the embedded `yt-dlp` Python API (`yt_dlp.YoutubeDL`) inside Vercel Python Functions.

## Pinned extractor stack

- `yt-dlp==2026.12.12`
- `yt-dlp-ejs==0.9.0`
- `deno==2.9.10` (official MIT PyPI wheel — **41.0 MB** compressed `manylinux_2_27_x86_64`, located at runtime via `deno.find_deno_bin()` with fallback to `PATH` `deno` / `node`)
- `httpx==0.29.0` for direct async upstream chunk streaming

## URL validation and upstream SSRF checks

1. Incoming YouTube URLs are validated strictly by `app/security/url_validator.py`:
   - `http`/`https` only on allowlisted hosts (`youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com`, `youtube-nocookie.com`, `www.youtube-nocookie.com`, `youtu.be`).
   - Exact 11-character video ID matching `^[A-Za-z0-9_-]{11}$`, canonicalized to `https://www.youtube.com/watch?v=<id>`.
   - Rejects playlists, local paths, embedded credentials, non-standard ports, IP literals, `localhost`, and arbitrary hosts.
2. Resolved upstream stream URLs (and every redirect hop up to 3) are validated by `validate_upstream_media_url`:
   - Must use `https://` on port 443/default.
   - Host must end with `.googlevideo.com`, `.youtube.com`, or `.ytimg.com`.
   - Rejects IP literals and embedded credentials.
3. Only sanitized upstream headers (`User-Agent`, `Referer`, `Origin`, `Accept`, `Accept-Language`, `Sec-Fetch-Mode`) are forwarded with `Accept-Encoding: identity`.

## Stream selection

`app/services/extraction.py` prefers:

1. Progressive `https`/`http` audio-only streams with direct URLs (skips HLS `m3u8` manifests) and browser-compatible audio codecs (`mp4a`, `aac`, `opus`, `vorbis`, `mp3`, `flac`, `pcm`, `alac` — skipping experimental codecs such as `iamf.001.001.Opus`).
2. Non-DRC formats (excludes `*-drc` variants when standard equivalents exist).
3. `webm`/`opus` or `m4a`/`aac` containers compatible with `@ffmpeg/core` 0.13.0.
4. Highest bitrate (`abr` / `tbr`).

No FFmpeg binary runs server-side.

## Datacenter / serverless limitations

- YouTube may apply stricter rate limiting (HTTP 429) or bot checks / stream denial (HTTP 403) against shared cloud datacenter IP ranges used by serverless functions. yTwin surfaces these honestly (`RATE_LIMITED` / `UNSUPPORTED_SOURCE`) and never accepts user cookies or attempts to bypass access controls.
- Direct streaming avoids `/tmp` storage and RAM buffering, but total request lifetime remains bounded by Vercel Fluid Compute's `maxDuration` (`300s` on Hobby).

## Updating `yt-dlp`

1. Bump `yt-dlp`, `yt-dlp-ejs`, and (if needed) `deno` in `apps/api/pyproject.toml`.
2. Run `uv lock --directory apps/api --upgrade-package yt-dlp --upgrade-package yt-dlp-ejs` and `uv sync --directory apps/api`.
3. Run unit/streaming tests: `bun run test:api`.
4. Run the opt-in live test: `uv run --directory apps/api pytest -m live -v`.
5. Push to GitHub or redeploy the `apps/api` Vercel project.
