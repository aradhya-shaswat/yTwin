# Frontend

`apps/web` is a React 19, TypeScript 6, and Vite 8 single-page application.

## Structure

- `src/app/AppShell.tsx` — Inline masthead (`BrandMark`, serif wordmark, `System / Light / Dark` theme switcher), centered single-column layout (`max-width: 780px`), expandable privacy/engine/licensing disclosure, inline documentation links, and creator/GitHub footer (`aradhya.xyz`, `aradhya-shaswat/yTwin`).
- `src/components/BrandMark.tsx` — Crisp 16×16 framed waveform mark matching the favicon.
- `src/components/ThemeToggle.tsx` — Minimal inline `System / Light / Dark` radiogroup persisted under `ytwin-theme` and applied before first paint via CSP-safe `/theme-init.js`.
- `src/components/ProgressBar.tsx` — Hairline determinate and indeterminate progress indicator with ARIA attributes.
- `src/data/project.ts` — Canonical site, author, repository, and documentation link constants.
- `src/features/source/SourceSwitcher.tsx` — Keyboard-accessible `YouTube URL` / `Local file` underline tab control.
- `src/features/youtube/YouTubeSourcePanel.tsx` — URL input, client-side validation, metadata preview strip, limit warnings.
- `src/features/local-files/LocalFilePicker.tsx` — Drag-and-drop zone and multi-file picker using the browser File API.
- `src/features/queue/BatchQueue.tsx` — Sequential queue rows with status, progress, error detail, inline preview, save, and removal controls.
- `src/features/conversion/FormatSettings.tsx` — Output format (`MP3` / `WAV`), 5 fixed CBR MP3 presets (`128`–`320 kbps`), and honest PCM WAV spec.
- `src/features/downloads/ConversionOutput.tsx` — Verified output metadata summary, `<audio controls>` preview, download action, and reset.
- `src/workers/conversion.worker.ts` — Dedicated module Web Worker owning `@ffmpeg/core` 0.13.0, `WORKERFS` mounting, `ffprobe`, and conversion commands.
- `src/hooks/useConversionEngine.ts` — Lazy worker initialization, request correlation, and hard worker termination on cancellation.
- `src/hooks/useObjectUrl.ts` — Safe Blob URL lifecycle management and revocation.
- `src/lib/` — Pure utilities for theme handling, URL validation, filename/metadata sanitization, formatting, API client, OPFS staging, FFmpeg argv construction, and `ffprobe` JSON parsing.

## Design system

Tokens live in `src/styles/tokens.css`, reset rules in `src/styles/reset.css`, and component/layout rules in `src/styles/app.css`. The palette, typography, and archival restraint mirror Aradhya's `Bell-Website` design system:

- Light theme: warm cotton paper (`#f6f4ef`), rail (`#ece8df`), surface (`#fcfbf8`), archival ink (`#181714`), warm rules (`#d9d3c7` / `#2c2924`), and single restrained Prussian fountain-pen ink accent (`#1e4968`).
- Dark theme: warm matte graphite (`#161614`), rail (`#121210`), surface (`#1c1b19`), chalk ink (`#eae6dd`), and desaturated slate blue accent (`#6ea5ca`).
- System font stacks (`Sitka Heading` / `Palatino Linotype` / `Georgia` display serif, `Segoe UI Variable Text` / system UI sans, `Cascadia Mono` / `Consolas` tabular monospace) with zero external font requests.
- `theme-color` and `data-theme` initialize synchronously from `/theme-init.js` (keeping CSP strictly free of `'unsafe-inline'`).
- Responsive breakpoints down to `375px` and full `prefers-reduced-motion: reduce` support.

## Keyboard shortcuts

- `Ctrl+Enter` / `Cmd+Enter` — Start conversion when ready.
- `Escape` — Cancel an active acquisition or conversion.
- `ArrowLeft` / `ArrowRight` on source tabs — Switch between YouTube URL and Local file modes.
