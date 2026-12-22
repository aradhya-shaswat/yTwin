import type { ConversionResult } from "@ytwin/shared-types";
import { ArrowDownToLine, RotateCcw } from "lucide-react";
import { useObjectUrl } from "../../hooks/useObjectUrl.ts";
import {
  formatBitrate,
  formatBytes,
  formatChannels,
  formatDuration,
  formatSampleRate,
} from "../../lib/format.ts";

interface ConversionOutputProps {
  result: ConversionResult;
  onDownload: (result: ConversionResult) => void;
  onReset: () => void;
}

export function ConversionOutput({ result, onDownload, onReset }: ConversionOutputProps) {
  const previewUrl = useObjectUrl(result.blob);

  return (
    <section className="result-panel" aria-live="polite" aria-label="Conversion output">
      <span className="section-label section-label-ok">Complete</span>
      <h2 className="result-filename">{result.fileName}</h2>
      <div className="result-meta">
        <span className="meta-part">{result.format.toUpperCase()}</span>
        <span className="meta-part">
          {result.format === "mp3"
            ? formatBitrate(result.verifiedBitrateKbps ?? result.bitrateKbps)
            : "16-bit PCM"}
        </span>
        <span className="meta-part">{formatDuration(result.durationSeconds)}</span>
        <span className="meta-part">{formatSampleRate(result.sampleRateHz)}</span>
        <span className="meta-part">{formatChannels(result.channels)}</span>
        <span className="meta-part">{formatBytes(result.outputBytes)}</span>
      </div>

      {previewUrl && (
        <audio
          controls
          preload="metadata"
          src={previewUrl}
          className="result-player"
          aria-label={`Preview ${result.fileName}`}
        />
      )}

      <div className="result-actions">
        <button type="button" className="btn btn-primary" onClick={() => onDownload(result)}>
          <ArrowDownToLine size={15} strokeWidth={1.85} aria-hidden="true" />
          <span>Download {result.format.toUpperCase()}</span>
        </button>
        <button type="button" className="btn" onClick={onReset}>
          <RotateCcw size={14} strokeWidth={1.8} aria-hidden="true" />
          <span>New conversion</span>
        </button>
      </div>
    </section>
  );
}
