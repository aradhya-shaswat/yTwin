# Security

## Threat model and controls

| Threat                              | Mitigation                                                                                                                                                                                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SSRF / arbitrary webpage extraction | Strict URL parser allowlists official YouTube hosts and 11-char IDs only; rejects IP literals, `localhost`, credentials, non-standard ports, non-HTTP(S) schemes, and local paths. `yt-dlp` restricts `allowed_extractors: ["youtube", "Youtube"]`.                                              |
| Upstream redirect SSRF              | `validate_upstream_media_url` verifies every resolved media URL and up to 3 redirect hops use `https://` on allowlisted suffixes (`.googlevideo.com`, `.youtube.com`, `.ytimg.com`) with no IP literals or credentials.                                                                          |
| Header injection                    | `sanitize_upstream_headers` allowlists safe headers and strips CR/LF characters. Response metadata headers (`X-yTwin-Title`, `X-yTwin-Uploader`) are percent-encoded.                                                                                                                            |
| Command injection                   | `yt-dlp` runs via its embedded Python API (`yt_dlp.YoutubeDL`), never via shell interpolation.                                                                                                                                                                                                   |
| Unsafe filenames                    | Download filenames are stripped of control chars, slashes, illegal Windows chars, raw URLs, and reserved names. `WORKERFS` mounts inputs under `input.<ext>`.                                                                                                                                    |
| Resource exhaustion (DoS)           | Enforces `max_duration_seconds` (3600s), `max_media_bytes` (150 MB default), `stream_timeout_seconds` (270s inside 300s Vercel `maxDuration`), bounded `64 KB` stream chunks, and best-effort per-instance rate limits. Recommend Vercel Firewall / WAF for global cross-instance rate limiting. |
| CORS abuse                          | Exact origin allowlist (`https://yt.axshy.xyz`, `http://localhost:5173`, `http://127.0.0.1:5173`) with `allow_credentials=False`; no wildcard `*`.                                                                                                                                               |
| Data/secret leakage                 | Structured error envelopes hide raw extractor output and Python stack traces. No cookies or credentials are accepted.                                                                                                                                                                            |
| Browser isolation                   | Security headers and strict CSP in `apps/web/vercel.json` (`connect-src 'self' blob: https://api.yt.axshy.xyz`).                                                                                                                                                                                 |

## Access-control boundaries

yTwin does not attempt to circumvent DRM, private videos, memberships, sign-in checks, age gates, paywalls, or CAPTCHA challenges. Requests requiring restricted access fail cleanly with `422 UNSUPPORTED_SOURCE`.

## Proxy headers

`YTWIN_TRUST_PROXY_HEADERS` defaults to `true` for Vercel's edge proxy, which overwrites `X-Forwarded-For`. Set it to `false` if exposing Uvicorn directly without a trusted proxy.
