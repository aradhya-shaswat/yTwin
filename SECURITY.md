# Security Policy

## Scope

yTwin consists of:

- A static browser application (`apps/web`, deployed to `https://yt.axshy.xyz`) that converts local files and streamed audio using FFmpeg WebAssembly.
- A serverless FastAPI acquisition API (`apps/api`, deployed to `https://api.yt.axshy.xyz`) that validates YouTube URLs and streams native audio bytes via `yt-dlp` and `httpx`.

## Reporting a vulnerability

If you discover a security issue (for example, SSRF, URL validation bypass, redirect bypass, resource exhaustion, or path traversal), please report it privately to the maintainer (Aradhya — https://aradhya.xyz) or via GitHub private vulnerability reporting on https://github.com/aradhya-shaswat/yTwin before public disclosure.

Include:

- A concise description of the issue and potential impact.
- Minimal reproduction steps or a proof-of-concept request.
- Any affected endpoints, versions, or configuration flags.

## Design commitments

- Only allowlisted YouTube hosts and strict 11-character video IDs are accepted by `/api/v1/youtube/*`.
- Resolved upstream media URLs and every redirect hop are validated to use HTTPS and allowlisted YouTube media hosts (`.googlevideo.com`, `.youtube.com`, `.ytimg.com`) with no IP literals, embedded credentials, or non-standard ports.
- Arbitrary webpage extraction, local file paths, cookies, and authentication credentials are rejected.
- No media is written to persistent storage or cached on the API.
- CORS restricts requests to explicit production and development origins (`https://yt.axshy.xyz`, local Vite dev).
