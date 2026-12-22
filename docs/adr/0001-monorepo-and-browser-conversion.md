# ADR 0001: Single-repository monorepo with Bun workspaces and browser-side conversion

- **Status:** Accepted (updated for Bun + Vercel)
- **Date:** 2026-12-22

## Context

yTwin requires a static web application, a Python YouTube acquisition API, shared contracts, and tests inside one GitHub repository, deployed without Docker onto Vercel using Bun for JavaScript/TypeScript tooling.

## Decision

Organize the repository as a single Git monorepo using Bun workspaces (`package.json`, `bun.lock`) covering `apps/web` and `packages/shared-types`, alongside a self-contained `uv` Python project in `apps/api/` (`apps/api/pyproject.toml`, `apps/api/uv.lock`) so Vercel can build `apps/api` directly as its own Root Directory. Perform all audio encoding inside the browser via FFmpeg WebAssembly; keep `apps/api` strictly for YouTube inspection and direct upstream audio streaming.

## Consequences

- Local files never leave the user's device.
- Two Vercel projects (`apps/web` → `https://yt.axshy.xyz`, `apps/api` → `https://api.yt.axshy.xyz`) deploy natively from one repository with zero Docker configuration.
- `bun install` and `bun run dev` handle local JS/TS workflows without pnpm or npm.
