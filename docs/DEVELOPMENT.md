# Development

## Prerequisites

- **Bun 1.2+** (tested on 1.3.14) — exclusive JS/TS package manager and workspace runner
- **Python 3.12+** and **`uv`** (tested on 0.11.32)

No Docker, pnpm, npm, or separate Deno install is required. `uv sync --directory apps/api` installs the pinned `deno` PyPI wheel automatically.

## Setup

```bash
bun install
uv sync --directory apps/api
bun run fixtures
```

`bun install` runs `scripts/sync-ffmpeg-core.mjs`, copying `@ffmpeg/core` 0.13.0 ESM assets into `apps/web/public/ffmpeg/`.

## Running locally

Start both frontend (`http://127.0.0.1:5173`) and API (`http://127.0.0.1:8000`) together:

```bash
bun run dev
```

Or separately:

```bash
bun run dev:web
bun run dev:api
```

In local dev, leave `VITE_API_BASE_URL` empty so Vite proxies `/api/*` requests directly to `http://127.0.0.1:8000`.

## Quality checks and tests

```bash
bun run typecheck      # TypeScript across shared-types and web
bun run lint           # ESLint + Prettier check
bun run lint:api       # Ruff lint + format check
bun run typecheck:api  # Pyright check
bun run test:web       # Vitest unit, UI, and real FFmpeg WASM conversion tests
bun run test:api       # Pytest unit and streaming API tests (mocked extractor)
bun run build          # Production build
bun run check          # Runs all of the above
```

Playwright end-to-end tests (run `bunx playwright install chromium` once):

```bash
bun run test:e2e
```

Opt-in live YouTube test (excluded from default CI):

```bash
uv run --directory apps/api pytest -m live -v
```
