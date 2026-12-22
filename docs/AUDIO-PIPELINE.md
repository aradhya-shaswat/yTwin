# Audio Pipeline

Both local files and streamed YouTube audio converge into the exact same browser conversion engine (`useConversionEngine` → `conversion.worker.ts`).

## Steps

1. **Source arrival**
   - _Local media:_ Browser `File` objects come from `<input type="file">` or drag-and-drop and never leave the browser.
   - _YouTube:_ `streamYouTubeAudio` calls `POST https://api.yt.axshy.xyz/api/v1/youtube/stream` and reads the `Response.body` `ReadableStream<Uint8Array>` directly. `stageReadableStream` writes chunks incrementally into Origin Private File System (OPFS) temporary storage when supported, falling back to Blob chunks if OPFS is unavailable.
2. **Lazy engine initialization**
   - On the first inspection or conversion, the Web Worker fetches `ffmpeg-core.js` and `ffmpeg-core.wasm` from `/ffmpeg/` on yTwin's own origin (reporting byte-level download progress).
   - Startup self-check verifies `libmp3lame`, `pcm_s16le`, `WORKERFS`, common audio decoders, and common container demuxers.
3. **Zero-copy input mounting**
   - The worker creates a lightweight `File` alias with a safe POSIX extension (`input.<ext>`) without copying bytes and mounts it into Emscripten's `WORKERFS` under `/in_<jobId>` (falling back to `MEMFS` if `WORKERFS` is unavailable).
4. **Input inspection**
   - `core.ffprobe` runs `-v quiet -print_format json -show_format -show_streams`.
   - Files without an audio stream fail cleanly with `NO_AUDIO_STREAM`; unreadable containers fail with `INVALID_FILE_TYPE`.
5. **Encoding**
   - **MP3 (CBR):** `-vn -sn -dn -map 0:a:0 -c:a libmp3lame -b:a <br>k -minrate <br>k -maxrate <br>k -bufsize <br*2>k -id3v2_version 3` plus sanitized `title`, `artist`, `album`, and `comment` tags.
   - **WAV:** `-vn -sn -dn -map 0:a:0 -c:a pcm_s16le` preserving source sample rate and channel count, plus sanitized tags.
6. **Output verification**
   - `core.ffprobe` inspects the generated output file to confirm playable audio, codec, sample rate, channel count, duration, and actual bitrate before returning the Blob.
7. **Cleanup**
   - Output files are unlinked from WASM memory, `WORKERFS` mounts are removed, `core.reset()` runs, and temporary OPFS staging files are deleted immediately after conversion or cancellation.
   - Preview Blob URLs are revoked on reset or unmount.

## Truthful quality notes

- Selecting a higher MP3 bitrate (for example, 320 kbps from a ~106 kbps Opus source) produces a constant 320 kbps file but cannot restore audio detail absent from the source.
- Encoding to 16-bit PCM WAV creates an uncompressed container without improving quality over a compressed source.
