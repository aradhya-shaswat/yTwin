import { useEffect, useState, type ReactNode } from "react";
import type { CodecCapabilities } from "@ytwin/shared-types";
import { ChevronDown } from "lucide-react";
import { BrandMark } from "../components/BrandMark.tsx";
import { ThemeToggle } from "../components/ThemeToggle.tsx";
import { DOC_LINKS, SITE } from "../data/project.ts";
import {
  applyResolvedTheme,
  readStoredThemeMode,
  resolveTheme,
  saveThemeMode,
  type ThemeMode,
} from "../lib/theme.ts";

interface AppShellProps {
  capabilities: CodecCapabilities | null;
  children: ReactNode;
}

export function AppShell({ capabilities, children }: AppShellProps) {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => readStoredThemeMode());

  useEffect(() => {
    applyResolvedTheme(resolveTheme(themeMode));
    saveThemeMode(themeMode);

    if (themeMode !== "system" || !window.matchMedia) {
      return;
    }

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyResolvedTheme(resolveTheme("system"));
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [themeMode]);

  return (
    <div className="page">
      <a href="#main" className="skip-link">
        Skip to content
      </a>

      <div className="column">
        <header className="masthead">
          <a href="#top" className="brand" aria-label="yTwin home">
            <BrandMark />
            <span className="wordmark">{SITE.name}</span>
            <span className="wordmark-version">v{SITE.version}</span>
          </a>

          <ThemeToggle mode={themeMode} onChange={setThemeMode} />
        </header>

        <main id="main" className="main-content">
          {children}

          <section className="info-block" aria-label="Technical details and documentation">
            <details className="disclosure">
              <summary>
                <ChevronDown size={13} aria-hidden="true" />
                <span>Privacy, engine &amp; limits</span>
              </summary>
              <div className="disclosure-body">
                <div>
                  <h3>Local media</h3>
                  <p>
                    Selected or dropped files are read via the browser File API and mounted into the
                    WebAssembly worker directly. They are never uploaded to any server.
                  </p>
                </div>
                <div>
                  <h3>YouTube sources</h3>
                  <p>
                    The serverless acquisition API resolves the native audio stream and streams it
                    directly to your browser without permanent storage or server-side transcoding.
                  </p>
                </div>
                <div>
                  <h3>Conversion engine</h3>
                  <p>
                    {capabilities
                      ? `${capabilities.ffmpegVersion.split(" Copyright")[0]} running in a dedicated Web Worker (${capabilities.hasWorkerFs ? "WORKERFS enabled" : "MEMFS fallback"}).`
                      : "FFmpeg WebAssembly (@ffmpeg/core 0.13.0) loads lazily from this origin on your first conversion."}
                  </p>
                </div>
                <div>
                  <h3>Licensing</h3>
                  <p>
                    yTwin source code is {SITE.license} licensed. The bundled FFmpeg WebAssembly
                    binary (
                    <a
                      href={SITE.ffmpegUpstreamUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-link"
                    >
                      ffmpeg.wasm
                    </a>
                    ) is compiled with GPL-2.0-or-later flags including libmp3lame.
                  </p>
                </div>
              </div>
            </details>

            <div className="docs-inline">
              <span className="docs-label mono">Docs</span>
              <div className="docs-list">
                {DOC_LINKS.map((item) => (
                  <a
                    key={item.label}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-link"
                  >
                    {item.label}
                  </a>
                ))}
              </div>
            </div>
          </section>
        </main>

        <footer className="footer">
          <div className="footer-left">
            <BrandMark />
            <span>
              {SITE.name} by{" "}
              <a
                href={SITE.creatorUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-link"
              >
                {SITE.creatorName}
              </a>
            </span>
          </div>
          <div className="footer-right mono">
            <a href={SITE.repoUrl} target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
            <a href={SITE.issuesUrl} target="_blank" rel="noopener noreferrer">
              Issues
            </a>
            <a href={SITE.creatorUrl} target="_blank" rel="noopener noreferrer">
              {SITE.creatorLabel}
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}
