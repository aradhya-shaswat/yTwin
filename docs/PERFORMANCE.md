# Performance

## FFmpeg WASM encoding benchmarks (measured)

Recorded using `bun run benchmark` (`scripts/benchmark.mjs`) with **`@ffmpeg/core` 0.13.0** (FFmpeg 9.0.2, Emscripten 6.0.10, `-O3 -msimd128`) under Node.js 26.4.0 on Windows x64:

- Engine initialization (from in-memory WASM binary): **93 ms**
- Process RSS at start: **149.3 MB**

| Scenario                                            | Elapsed time | Output size | RSS after |
| --------------------------------------------------- | -----------: | ----------: | --------: |
| 10 MB WAV → MP3 192 kbps                            |       702 ms |     1.36 MB |  158.3 MB |
| 50 MB WAV → MP3 320 kbps                            |     2,701 ms |    11.34 MB |  267.6 MB |
| 100 MB WAV → MP3 128 kbps                           |     3,875 ms |     9.07 MB |  353.4 MB |
| 10 MB WAV → WAV 16-bit PCM                          |        66 ms |    10.00 MB |  225.0 MB |
| 10 min (106 MB WAV, 44.1 kHz stereo) → MP3 192 kbps |     4,123 ms |    13.73 MB |  377.9 MB |
| 60 min (3,600 s stereo) → MP3 128 kbps              |    22,579 ms |    54.93 MB |  347.2 MB |

### Notes on these measurements

- Local benchmarks exclude network transfer time for the 34.7 MB uncompressed `.wasm` file (served with immutable caching and compression over HTTPS).
- A 250 MB local video source and low-memory mobile browser profiling are not yet automated in CI.

## Vercel Python Functions limits (2026 Fluid Compute)

| Resource                     | Hobby plan                          | Pro / Enterprise                          | yTwin API default                                          |
| ---------------------------- | ----------------------------------- | ----------------------------------------- | ---------------------------------------------------------- |
| Max duration (`maxDuration`) | **300 s** (5 min)                   | 300 s default (up to 800 s; 1,800 s beta) | `maxDuration: 300`, stream timeout `270 s`                 |
| Memory / CPU                 | **2 GB / 1 vCPU** (fixed)           | 2 GB/1 vCPU or 4 GB/2 vCPU                | Streams in `64 KB` chunks (minimal RAM)                    |
| Python bundle size           | **500 MB** uncompressed (5 GB beta) | **500 MB** uncompressed (5 GB beta)       | ~150–170 MB incl. `deno` 2.9.10 wheel (41.0 MB compressed) |
| Unstreamed body limit        | 4.5 MB                              | 4.5 MB                                    | Bypassed via `StreamingResponse`                           |
| Request body limit           | 4.5 MB                              | 4.5 MB (20 MiB beta)                      | JSON payloads < 2 KB                                       |
| Temporary disk (`/tmp`)      | Ephemeral only                      | Ephemeral only                            | Not used by `POST /stream`                                 |

## Product defaults

- Local browser safety limit: **500 MB** (`LOCAL_MAX_FILE_BYTES`)
- Serverless YouTube stream limit: **150 MB** (`YTWIN_MAX_MEDIA_BYTES`) — comfortably transfers inside 270s at ≥ 4.5 Mbps while staying safely inside Hobby `maxDuration: 300s`.
- Serverless YouTube video duration limit: **60 minutes** (`YTWIN_MAX_DURATION_SECONDS=3600`).
- Streaming chunk size: **64 KB** (`YTWIN_STREAM_CHUNK_BYTES`).
- Batch queue: sequential on a single Web Worker.

## Initial frontend bundle size

Measured from `bun run build` (Vite 8.4.5):

- `index.html`: 0.75 kB (0.43 kB gzip)
- `index.css`: 13.86 kB (3.35 kB gzip)
- `index.js`: ~41–43 kB (~13.5 kB gzip)
- `react-vendor.js`: 217.86 kB (67.88 kB gzip)
- `conversion.worker.js`: 9.52 kB (loaded lazily on first conversion)
- `ffmpeg-core.wasm`: 34.7 MB raw (lazy-loaded on first conversion from `/ffmpeg/`, cached `immutable`)
