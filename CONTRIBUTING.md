# Contributing to yTwin

Thank you for helping improve yTwin.

## Ground rules

- Keep frontend, acquisition API, conversion engine, docs, and Vercel configs inside this single repository.
- Use **Bun** exclusively for JavaScript/TypeScript package management (`bun install`, `bun run`, `bunx`, `bun.lock`). Do not add pnpm or npm lockfiles.
- Do not add Dockerfiles, Docker Compose, container registries, or Kubernetes manifests.
- Preserve the architectural boundary: media encoding happens in the browser via FFmpeg WebAssembly, never on the Python acquisition API.
- Keep the Python API stateless and request-scoped for Vercel Python Functions. Do not rely on persistent filesystems, background subprocesses, or cross-request in-memory state.
- Do not add accounts, databases, Redis, analytics, ads, permanent media storage, or access-control circumvention (cookies, DRM bypass, CAPTCHA solving).
- Keep dependencies minimal, pinned, and documented in `docs/DEPENDENCIES-AND-LICENCES.md`.

## Development workflow

1. Install dependencies:
   ```bash
   bun install
   uv sync --directory apps/api
   bun run fixtures
   ```
2. Run the full verification suite before opening a pull request:
   ```bash
   bun run check
   ```
3. Run browser end-to-end checks for UI or worker changes:
   ```bash
   bun run test:e2e
   ```
4. Never commit `.env` files, downloaded media, generated fixtures, `.vercel/`, or `apps/web/public/ffmpeg/`.
5. For architectural decisions, add an ADR under `docs/adr/`.

## Reporting issues

Include your browser version, OS, source container/codec (for conversion issues), and any visible error message. Do not attach private media files or credentials.
