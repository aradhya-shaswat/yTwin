# Deployment (Vercel — Two Projects, One Repository)

yTwin deploys exclusively on **Vercel** with no Docker infrastructure. Connect the single GitHub repository to **two separate Vercel projects**.

| Project       | Root Directory | Domain                     | Runtime                                       |
| ------------- | -------------- | -------------------------- | --------------------------------------------- |
| **yTwin Web** | `apps/web`     | `https://yt.axshy.xyz`     | Static Vite build (Bun)                       |
| **yTwin API** | `apps/api`     | `https://api.yt.axshy.xyz` | Vercel Python Functions (Fluid Compute, `uv`) |

## Project 1: Frontend (`apps/web`)

Configuration lives in `apps/web/vercel.json`:

- **Framework preset:** Vite
- **Root Directory:** `apps/web`
- **Include source files outside Root Directory:** Enabled (required to read `packages/shared-types`, root `package.json`, `bun.lock`, and `scripts/sync-ffmpeg-core.mjs`)
- **Install Command:** `cd ../.. && bun install --frozen-lockfile`
- **Build Command:** `cd ../.. && bun run build`
- **Output Directory:** `dist`
- **Custom Domain:** `yt.axshy.xyz`

Environment variables:

- **Production:** `VITE_API_BASE_URL=https://api.yt.axshy.xyz`
- **Preview:** Set `VITE_API_BASE_URL` to your preview API deployment URL (or `https://api.yt.axshy.xyz` if sharing production API).

Headers set by `apps/web/vercel.json`:

- Security headers + CSP (`connect-src 'self' blob: https://api.yt.axshy.xyz; script-src 'self' blob: 'wasm-unsafe-eval'; worker-src 'self' blob:`).
- `Content-Type: application/wasm` and `Cache-Control: public, max-age=31536000, immutable` on `/ffmpeg/*.wasm`.

## Project 2: API (`apps/api`)

Configuration lives in `apps/api/vercel.json`, `apps/api/pyproject.toml`, and `apps/api/uv.lock`:

- **Root Directory:** `apps/api`
- **Runtime:** Native Vercel Python Functions (`requires-python = ">=3.12"`, entrypoint `app.main:app` via `[tool.vercel]`)
- **Package installer:** `uv` (reads `apps/api/pyproject.toml` and committed `apps/api/uv.lock` directly — dev dependencies stay excluded)
- **Function config:** `app/main.py` → `maxDuration: 300` (Hobby & Pro Fluid Compute default max)
- **Custom Domain:** `api.yt.axshy.xyz`

Environment variables (see `apps/api/.env.example`):

- `YTWIN_ENVIRONMENT=production`
- `YTWIN_CORS_ORIGINS=["https://yt.axshy.xyz"]` (include `http://localhost:5173` only in development/preview if needed)
- `YTWIN_TRUST_PROXY_HEADERS=true`
- `YTWIN_FUNCTION_MAX_DURATION_SECONDS=300`
- `YTWIN_STREAM_TIMEOUT_SECONDS=270`
- `YTWIN_MAX_DURATION_SECONDS=3600`
- `YTWIN_MAX_MEDIA_BYTES=157286400` (150 MB default)
- `VERCEL_FORCE_PYTHON_STREAMING=1`

## Plan limits and honest trade-offs

- **Hobby plan (Fluid Compute):** `maxDuration` maxes out at **300 seconds**, fixed **2 GB RAM / 1 vCPU**, **500 MB** uncompressed Python bundle limit. Streaming responses bypass the 4.5 MB unstreamed body cap, but total transfer time still must complete within 300 seconds (`stream_timeout_seconds=270` gives 30s safety headroom).
- **Large files / slow connections:** A 150 MB audio stream needs ≥ 4.5 Mbps average sustained throughput to finish within 270 seconds. For longer or heavier workloads on Vercel, upgrade to Pro (`maxDuration` up to 800s; 1,800s beta) and raise `YTWIN_STREAM_TIMEOUT_SECONDS` / `YTWIN_MAX_MEDIA_BYTES` accordingly.
- **Rate limiting:** In-process rate limiting only tracks per warm function instance. Configure **Vercel Firewall** rate-limiting rules on `api.yt.axshy.xyz` for global cross-instance enforcement without adding Redis or a database.
- **YouTube datacenter IP checks:** Serverless cloud IPs may occasionally face YouTube HTTP 403/429 responses; yTwin reports them cleanly rather than using cookies or bypass proxies.

## Post-deployment verification checklist

Note: local builds and tests do **not** verify a live Vercel deployment. After deploying both projects, verify:

1. `GET https://yt.axshy.xyz/` loads with zero `/ffmpeg/*` network requests on initial paint.
2. `GET https://api.yt.axshy.xyz/api/v1/health` returns `status: "ok"`, `deploymentMode: "serverless"`, `jsRuntimeAvailable: true`, and `jsRuntimeName: "deno"`.
3. `https://yt.axshy.xyz/ffmpeg/ffmpeg-core.wasm` serves `Content-Type: application/wasm` and `immutable` caching.
4. CORS preflight from `https://yt.axshy.xyz` succeeds on `https://api.yt.axshy.xyz/api/v1/youtube/inspect`; unknown origins receive no `Access-Control-Allow-Origin`.
5. `POST https://api.yt.axshy.xyz/api/v1/youtube/stream` streams audio chunks progressively into the browser and converts to MP3/WAV cleanly.
6. Local file conversion makes zero requests to `api.yt.axshy.xyz`.
