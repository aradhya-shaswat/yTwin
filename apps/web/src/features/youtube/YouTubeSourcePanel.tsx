import type { FormEvent } from "react";
import type { YouTubeInspectResponse } from "@ytwin/shared-types";
import { X } from "lucide-react";
import {
  formatBitrate,
  formatBytes,
  formatChannels,
  formatDuration,
  formatSampleRate,
} from "../../lib/format.ts";

interface YouTubeSourcePanelProps {
  url: string;
  urlError: string | null;
  inspecting: boolean;
  busy: boolean;
  metadata: YouTubeInspectResponse | null;
  onUrlChange: (next: string) => void;
  onInspect: () => void;
  onClear: () => void;
}

export function YouTubeSourcePanel({
  url,
  urlError,
  inspecting,
  busy,
  metadata,
  onUrlChange,
  onInspect,
  onClear,
}: YouTubeSourcePanelProps) {
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onInspect();
  };

  return (
    <div id="panel-youtube" role="tabpanel" aria-labelledby="tab-youtube">
      <label htmlFor="youtube-url-input" className="section-label">
        Video URL
      </label>
      <form className="url-row" onSubmit={handleSubmit} noValidate>
        <div className="input-wrap">
          <input
            id="youtube-url-input"
            type="url"
            className="text-input"
            placeholder="Paste a youtube.com or youtu.be link"
            value={url}
            onChange={(e) => onUrlChange(e.target.value)}
            disabled={busy}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(urlError)}
            aria-describedby={urlError ? "youtube-url-error" : "youtube-url-hint"}
          />
          {url && !busy && (
            <button
              type="button"
              className="btn-icon input-clear"
              onClick={onClear}
              aria-label="Clear URL"
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>
        <button type="submit" className="btn url-btn" disabled={busy || inspecting || !url.trim()}>
          {inspecting ? "Checking..." : "Inspect"}
        </button>
      </form>

      {urlError ? (
        <p id="youtube-url-error" className="field-error" role="alert">
          {urlError}
        </p>
      ) : (
        <p id="youtube-url-hint" className="field-hint">
          Supports watch, youtu.be, and Shorts links. Single videos only; live streams and private
          videos are not supported.
        </p>
      )}

      {metadata && (
        <div className="video-preview" aria-live="polite">
          {metadata.thumbnailUrl ? (
            <img
              src={metadata.thumbnailUrl}
              alt=""
              className="video-thumb"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="video-thumb" aria-hidden="true" />
          )}
          <div>
            <h2 className="video-meta-title">{metadata.title}</h2>
            {metadata.uploader && <p className="video-meta-sub">{metadata.uploader}</p>}
            <div className="spec-row">
              <span className="meta-part">{formatDuration(metadata.durationSeconds)}</span>
              {metadata.audio && (
                <>
                  <span className="meta-part">
                    {metadata.audio.container.toUpperCase()}
                    {metadata.audio.codec ? ` / ${metadata.audio.codec.toUpperCase()}` : ""}
                  </span>
                  {metadata.audio.bitrateKbps && (
                    <span className="meta-part">{formatBitrate(metadata.audio.bitrateKbps)}</span>
                  )}
                  {metadata.audio.sampleRateHz && (
                    <span className="meta-part">
                      {formatSampleRate(metadata.audio.sampleRateHz)}
                    </span>
                  )}
                  {metadata.audio.channels && (
                    <span className="meta-part">{formatChannels(metadata.audio.channels)}</span>
                  )}
                  {metadata.audio.estimatedBytes && (
                    <span className="meta-part">~{formatBytes(metadata.audio.estimatedBytes)}</span>
                  )}
                </>
              )}
            </div>
            {metadata.limitWarning && (
              <p className="warning-line" role="alert">
                {metadata.limitWarning}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
