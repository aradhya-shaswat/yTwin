import type {
  ConversionResult,
  MediaInspection,
  Mp3Bitrate,
  OutputFormat,
} from "@ytwin/shared-types";
import { Download, Trash2 } from "lucide-react";
import { ProgressBar } from "../../components/ProgressBar.tsx";
import { useObjectUrl } from "../../hooks/useObjectUrl.ts";
import { formatBytes, formatDuration } from "../../lib/format.ts";

export type QueueItemStatus = "queued" | "running" | "done" | "error" | "cancelled";

export interface QueueItem {
  id: string;
  file: File;
  inspection: MediaInspection | null;
  status: QueueItemStatus;
  phase: string;
  percent: number | null;
  outputFormat: OutputFormat;
  outputBitrate: Mp3Bitrate | null;
  result: ConversionResult | null;
  error: string | null;
}

interface QueueItemRowProps {
  item: QueueItem;
  busy: boolean;
  onRemove: (id: string) => void;
  onDownload: (result: ConversionResult) => void;
}

function QueueItemRow({ item, busy, onRemove, onDownload }: QueueItemRowProps) {
  const previewUrl = useObjectUrl(item.result?.blob ?? null);

  const statusLabel =
    item.status === "queued"
      ? "Queued"
      : item.status === "running"
        ? item.phase
        : item.status === "done"
          ? "Ready"
          : item.status === "cancelled"
            ? "Cancelled"
            : "Failed";

  const statusClass =
    item.status === "running"
      ? "queue-status queue-status-active"
      : item.status === "done"
        ? "queue-status queue-status-done"
        : item.status === "error"
          ? "queue-status queue-status-error"
          : "queue-status";

  return (
    <li className="queue-item">
      <div className="queue-item-main">
        <p className="queue-item-name" title={item.file.name}>
          {item.file.name}
        </p>
        <div className="queue-item-meta">
          <span className="meta-part">{formatBytes(item.file.size)}</span>
          {item.inspection?.durationSeconds !== null &&
            item.inspection?.durationSeconds !== undefined && (
              <span className="meta-part">{formatDuration(item.inspection.durationSeconds)}</span>
            )}
          <span className="meta-part">
            {item.outputFormat.toUpperCase()}
            {item.outputFormat === "mp3" && item.outputBitrate ? ` ${item.outputBitrate}k` : " PCM"}
          </span>
        </div>
      </div>

      <div className="queue-item-actions">
        <span className={statusClass}>{statusLabel}</span>
        {(() => {
          const itemResult = item.result;
          if (!itemResult) return null;
          return (
            <button
              type="button"
              className="btn-ghost btn"
              onClick={() => onDownload(itemResult)}
              aria-label={`Download ${itemResult.fileName}`}
            >
              <Download size={14} aria-hidden="true" />
              <span>Save</span>
            </button>
          );
        })()}
        <button
          type="button"
          className="btn-icon"
          disabled={busy && item.status === "running"}
          onClick={() => onRemove(item.id)}
          aria-label={`Remove ${item.file.name}`}
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      </div>

      {item.status === "running" && (
        <div className="queue-item-progress">
          <ProgressBar
            percent={item.percent}
            indeterminate={item.percent === null}
            label={`Conversion progress for ${item.file.name}`}
          />
        </div>
      )}

      {item.error && <p className="queue-item-error">{item.error}</p>}

      {item.result && previewUrl && (
        <div className="queue-item-output">
          <audio controls preload="metadata" src={previewUrl} className="result-player" />
        </div>
      )}
    </li>
  );
}

interface BatchQueueProps {
  items: QueueItem[];
  busy: boolean;
  onRemove: (id: string) => void;
  onClearFinished: () => void;
  onClearAll: () => void;
  onDownload: (result: ConversionResult) => void;
}

export function BatchQueue({
  items,
  busy,
  onRemove,
  onClearFinished,
  onClearAll,
  onDownload,
}: BatchQueueProps) {
  if (items.length === 0) return null;

  const hasFinished = items.some(
    (i) => i.status === "done" || i.status === "error" || i.status === "cancelled",
  );

  return (
    <div className="queue-section">
      <div className="queue-header">
        <span className="section-label queue-header-label">Queue ({items.length})</span>
        <div className="queue-header-actions">
          {hasFinished && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={onClearFinished}
            >
              Clear finished
            </button>
          )}
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClearAll}>
            Clear all
          </button>
        </div>
      </div>
      <ul className="queue-list" aria-label="Queued local media files">
        {items.map((item) => (
          <QueueItemRow
            key={item.id}
            item={item}
            busy={busy}
            onRemove={onRemove}
            onDownload={onDownload}
          />
        ))}
      </ul>
    </div>
  );
}
