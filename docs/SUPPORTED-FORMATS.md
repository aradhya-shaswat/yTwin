# Supported Formats

Support is determined by the compiled `@ffmpeg/core` 0.13.0 build and verified by `apps/web/tests/ffmpeg-conversion.test.ts`.

## Input containers and codecs (local files)

| Container       | Common extensions      | Verified audio decoders                     |
| --------------- | ---------------------- | ------------------------------------------- |
| MP4 / MOV / M4A | `.mp4`, `.mov`, `.m4a` | AAC, ALAC, MP3, AC-3, E-AC-3                |
| Matroska / WebM | `.mkv`, `.webm`        | Opus, Vorbis, AAC, FLAC, PCM                |
| MP3             | `.mp3`                 | MP3 (`mp3` / `mp3float`)                    |
| WAV             | `.wav`                 | PCM (`pcm_s16le`, `pcm_s24le`, `pcm_f32le`) |
| FLAC            | `.flac`                | FLAC                                        |
| Ogg             | `.ogg`, `.opus`        | Opus, Vorbis                                |
| Raw ADTS AAC    | `.aac`                 | AAC                                         |

Files containing video only (no audio stream) are rejected with `NO_AUDIO_STREAM`. Corrupt or unrecognized containers are rejected with `INVALID_FILE_TYPE`.

## YouTube audio inputs

The acquisition API prefers native progressive `https` audio-only streams without Dynamic Range Compression (DRC):

- `webm` / `opus` (typical format ID `251`)
- `m4a` / `aac` (typical format ID `140`)

## Output formats

### MP3

- Encoder: `libmp3lame`
- Mode: Constant bitrate (CBR)
- Presets: **128**, **160**, **192**, **256**, **320** kbps
- Metadata: ID3v2.3 tags (`title`, `artist`, `album`, `comment`) sanitized before encoding
- Output MIME type: `audio/mpeg`

### WAV

- Encoder: `pcm_s16le` (signed 16-bit little-endian PCM)
- Sample rate: Preserves source sample rate by default
- Channels: Preserves source channel count by default
- Bitrate control: Not offered (uncompressed PCM bitrate is determined strictly by sample rate × channels × 16 bits)
- Output MIME type: `audio/wav`
