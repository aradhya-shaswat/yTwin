# ADR 0004: Licensing and GPL-2.0-or-later compliance for `@ffmpeg/core`

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

While the `@ffmpeg/core` package repository includes an MIT-licensed wrapper `LICENSE` file, inspecting `@ffmpeg/core@0.13.0` (`package.json` and `-version` build configuration) confirms it is compiled with `--enable-gpl`, `libx264`, `libmp3lame`, `libopus`, and `libvorbis`, making the compiled `ffmpeg-core.wasm` binary **GPL-2.0-or-later**.

## Decision

License yTwin's own source code under the GPL-compatible MIT License, avoid committing the precompiled `.wasm` binary to Git, fetch it reproducibly from npm during install/build, and explicitly disclose the GPL-2.0-or-later status, build flags, and upstream source URL in `LICENSE`, the app UI disclosure, and `docs/DEPENDENCIES-AND-LICENCES.md`.

## Consequences

- Anyone self-hosting yTwin serves `@ffmpeg/core` with accurate licence attribution and corresponding upstream source reference.
- If a strictly LGPL binary is ever required, yTwin can swap in a custom FFmpeg WASM build compiled without `--enable-gpl` and GPL-only codecs while keeping `libmp3lame`.
