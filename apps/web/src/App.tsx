import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ConversionResult,
  Mp3Bitrate,
  OutputFormat,
  SourceMode,
  YouTubeInspectResponse,
} from "@ytwin/shared-types";
import { AppShell } from "./app/AppShell.tsx";
import { ProgressBar } from "./components/ProgressBar.tsx";
import { FormatSettings } from "./features/conversion/FormatSettings.tsx";
import { ConversionOutput } from "./features/downloads/ConversionOutput.tsx";
import { LocalFilePicker } from "./features/local-files/LocalFilePicker.tsx";
import { BatchQueue, type QueueItem } from "./features/queue/BatchQueue.tsx";
import { SourceSwitcher } from "./features/source/SourceSwitcher.tsx";
import { YouTubeSourcePanel } from "./features/youtube/YouTubeSourcePanel.tsx";
import { useConversionEngine } from "./hooks/useConversionEngine.ts";
import { SITE } from "./data/project.ts";
import { inspectYouTubeUrl, streamYouTubeAudio } from "./lib/api-client.ts";
import { AppError, LOCAL_MAX_FILE_BYTES, errorMessage } from "./lib/errors.ts";
import { sanitizeBaseName, stripExtension } from "./lib/filename.ts";
import { formatBytes, formatElapsed } from "./lib/format.ts";
import { stageReadableStream, type StagedMediaHandle } from "./lib/storage.ts";
import { validateYouTubeUrl } from "./lib/youtube-url.ts";

type WorkflowPhase =
  | "idle"
  | "validating"
  | "metadata_ready"
  | "acquiring"
  | "transferring"
  | "engine_loading"
  | "inspecting"
  | "converting"
  | "completed"
  | "cancelled"
  | "error";

interface StatusSnapshot {
  phase: WorkflowPhase;
  label: string;
  detail: string;
  percent: number | null;
  transferredBytes: number | null;
  totalBytes: number | null;
  error: string | null;
}

const INITIAL_STATUS: StatusSnapshot = {
  phase: "idle",
  label: "Ready",
  detail: "Paste a YouTube link or choose local media files.",
  percent: null,
  transferredBytes: null,
  totalBytes: null,
  error: null,
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function triggerDownload(result: ConversionResult): void {
  const url = URL.createObjectURL(result.blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = result.fileName;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function App() {
  const engine = useConversionEngine();

  const [sourceMode, setSourceMode] = useState<SourceMode>("youtube");
  const [format, setFormat] = useState<OutputFormat>("mp3");
  const [bitrate, setBitrate] = useState<Mp3Bitrate>(192);

  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [youtubeMeta, setYoutubeMeta] = useState<YouTubeInspectResponse | null>(null);

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<StatusSnapshot>(INITIAL_STATUS);
  const [result, setResult] = useState<ConversionResult | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const activeConvJobIdRef = useRef<string | null>(null);
  const activeStageRef = useRef<StagedMediaHandle | null>(null);
  const cancelledRef = useRef(false);
  const timerStartRef = useRef<number | null>(null);

  // Elapsed timer during active work.
  useEffect(() => {
    if (!busy) {
      timerStartRef.current = null;
      return;
    }
    const start = performance.now();
    timerStartRef.current = start;
    const id = window.setInterval(() => {
      if (timerStartRef.current !== null) {
        setElapsedMs(performance.now() - timerStartRef.current);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [busy]);

  const cleanupActiveStage = useCallback(async () => {
    const stage = activeStageRef.current;
    activeStageRef.current = null;
    if (stage) {
      await stage.cleanup();
    }
  }, []);

  const handleModeChange = (next: SourceMode) => {
    if (busy) return;
    setSourceMode(next);
    setUrlError(null);
    setStatus((prev) =>
      prev.phase === "error" || prev.phase === "cancelled" ? INITIAL_STATUS : prev,
    );
  };

  const handleUrlChange = (next: string) => {
    setUrl(next);
    setUrlError(null);
    if (youtubeMeta && youtubeMeta.canonicalUrl !== next.trim()) {
      setYoutubeMeta(null);
    }
    if (result) {
      setResult(null);
    }
    if (!next.trim()) {
      setStatus(INITIAL_STATUS);
    }
  };

  const handleInspect = useCallback(async (): Promise<YouTubeInspectResponse | null> => {
    const check = validateYouTubeUrl(url);
    if (!check.ok) {
      setUrlError(check.message);
      setYoutubeMeta(null);
      setStatus({
        phase: "error",
        label: "Invalid URL",
        detail: check.message,
        percent: null,
        transferredBytes: null,
        totalBytes: null,
        error: check.message,
      });
      return null;
    }

    setUrlError(null);
    setInspecting(true);
    setResult(null);
    setStatus({
      phase: "validating",
      label: "Validating URL",
      detail: "Retrieving video metadata from the acquisition service.",
      percent: null,
      transferredBytes: null,
      totalBytes: null,
      error: null,
    });

    try {
      const inspected = await inspectYouTubeUrl(check.value.canonicalUrl);
      setYoutubeMeta(inspected);
      setStatus({
        phase: "metadata_ready",
        label: "Metadata loaded",
        detail: inspected.withinLimits
          ? "Ready to acquire source audio and convert in your browser."
          : (inspected.limitWarning ?? "This video cannot be converted."),
        percent: null,
        transferredBytes: null,
        totalBytes: inspected.audio?.estimatedBytes ?? null,
        error: inspected.withinLimits ? null : inspected.limitWarning,
      });
      return inspected;
    } catch (err) {
      const msg = errorMessage(err, "Unable to inspect this YouTube link.");
      setYoutubeMeta(null);
      setStatus({
        phase: "error",
        label: "Inspection failed",
        detail: msg,
        percent: null,
        transferredBytes: null,
        totalBytes: null,
        error: msg,
      });
      return null;
    } finally {
      setInspecting(false);
    }
  }, [url]);

  const handleAddFiles = useCallback(
    (files: File[]) => {
      const nextItems: QueueItem[] = [];
      let rejectedMessage: string | null = null;

      for (const file of files) {
        if (file.size === 0) {
          rejectedMessage = `"${file.name}" is empty.`;
          continue;
        }
        if (file.size > LOCAL_MAX_FILE_BYTES) {
          rejectedMessage = `"${file.name}" exceeds the ${formatBytes(LOCAL_MAX_FILE_BYTES)} browser limit.`;
          continue;
        }
        nextItems.push({
          id: makeId("local"),
          file,
          inspection: null,
          status: "queued",
          phase: "Queued",
          percent: null,
          outputFormat: format,
          outputBitrate: format === "mp3" ? bitrate : null,
          result: null,
          error: null,
        });
      }

      if (nextItems.length > 0) {
        setQueue((prev) => [...prev, ...nextItems]);
        setResult(null);
        setStatus({
          phase: "metadata_ready",
          label: `${nextItems.length} file${nextItems.length === 1 ? "" : "s"} added`,
          detail: "Files stay on this device and are processed sequentially in your browser.",
          percent: null,
          transferredBytes: null,
          totalBytes: null,
          error: rejectedMessage,
        });
      } else if (rejectedMessage) {
        setStatus({
          phase: "error",
          label: "File rejected",
          detail: rejectedMessage,
          percent: null,
          transferredBytes: null,
          totalBytes: null,
          error: rejectedMessage,
        });
      }
    },
    [bitrate, format],
  );

  const handleRemoveQueueItem = (id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const handleFormatChange = (nextFormat: OutputFormat) => {
    setFormat(nextFormat);
    setQueue((prev) =>
      prev.map((item) =>
        item.status === "queued"
          ? {
              ...item,
              outputFormat: nextFormat,
              outputBitrate: nextFormat === "mp3" ? bitrate : null,
            }
          : item,
      ),
    );
  };

  const handleBitrateChange = (nextBitrate: Mp3Bitrate) => {
    setBitrate(nextBitrate);
    setQueue((prev) =>
      prev.map((item) =>
        item.status === "queued" && item.outputFormat === "mp3"
          ? { ...item, outputBitrate: nextBitrate }
          : item,
      ),
    );
  };

  const runYouTubeConversion = useCallback(async () => {
    let inspected = youtubeMeta;
    if (!inspected) {
      inspected = await handleInspect();
      if (!inspected) return;
    }
    if (!inspected.withinLimits) {
      setStatus({
        phase: "error",
        label: "Outside limits",
        detail: inspected.limitWarning ?? "This video exceeds service limits.",
        percent: null,
        transferredBytes: null,
        totalBytes: null,
        error: inspected.limitWarning ?? "This video exceeds service limits.",
      });
      return;
    }

    cancelledRef.current = false;
    setElapsedMs(0);
    setBusy(true);
    setResult(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      setStatus({
        phase: "acquiring",
        label: "Acquiring source audio",
        detail: "Connecting to YouTube audio stream via the acquisition API.",
        percent: null,
        transferredBytes: 0,
        totalBytes: inspected.audio?.estimatedBytes ?? null,
        error: null,
      });

      const mediaResponse = await streamYouTubeAudio(inspected.canonicalUrl, controller.signal);
      if (!mediaResponse.body) {
        throw new AppError("NETWORK_ERROR", "Acquired audio stream returned an empty body.", true);
      }
      const totalHeader = mediaResponse.headers.get("content-length");
      const totalBytes = totalHeader && Number(totalHeader) > 0 ? Number(totalHeader) : null;
      const container = mediaResponse.headers.get("x-ytwin-container") ?? "webm";
      const mimeType = mediaResponse.headers.get("content-type") ?? "audio/webm";

      setStatus({
        phase: "transferring",
        label: "Transferring audio to browser",
        detail:
          totalBytes && totalBytes > 0
            ? `0 B of ${formatBytes(totalBytes)}`
            : "Streaming audio into temporary browser storage.",
        percent: totalBytes ? 0 : null,
        transferredBytes: 0,
        totalBytes,
        error: null,
      });

      const staged = await stageReadableStream(mediaResponse.body, {
        fileName: `${inspected.videoId}.${container}`,
        mimeType,
        totalBytes,
        maxBytes: LOCAL_MAX_FILE_BYTES,
        signal: controller.signal,
        onProgress: (loadedBytes, expectedBytes, percent) => {
          setStatus({
            phase: "transferring",
            label: "Transferring audio to browser",
            detail:
              expectedBytes && expectedBytes > 0
                ? `${formatBytes(loadedBytes)} of ${formatBytes(expectedBytes)}`
                : `${formatBytes(loadedBytes)} received`,
            percent,
            transferredBytes: loadedBytes,
            totalBytes: expectedBytes,
            error: null,
          });
        },
      });
      activeStageRef.current = staged;

      if (cancelledRef.current) return;

      const convJobId = makeId("yt");
      activeConvJobIdRef.current = convJobId;

      const converted = await engine.convertFile({
        jobId: convJobId,
        file: staged.file,
        outputBaseName: sanitizeBaseName(inspected.title, inspected.videoId),
        format,
        bitrate: format === "mp3" ? bitrate : undefined,
        metadata: {
          title: inspected.title,
          artist: inspected.uploader ?? undefined,
          comment: "Converted with yTwin (yt.axshy.xyz)",
        },
        onProgress: (progress) => {
          const phaseLabel =
            progress.phase === "inspecting"
              ? "Inspecting audio stream"
              : progress.phase === "verifying"
                ? "Verifying output file"
                : format === "mp3"
                  ? `Encoding MP3 · ${bitrate} kbps`
                  : "Encoding WAV · 16-bit PCM";
          setStatus({
            phase: progress.phase === "inspecting" ? "inspecting" : "converting",
            label: phaseLabel,
            detail:
              staged.mode === "opfs"
                ? "Processing from temporary browser storage."
                : "Processing in browser Web Worker.",
            percent: progress.percent,
            transferredBytes: null,
            totalBytes: null,
            error: null,
          });
        },
      });

      activeConvJobIdRef.current = null;
      setResult(converted);
      setStatus({
        phase: "completed",
        label: "Complete",
        detail: `${converted.fileName} is ready to preview and download.`,
        percent: 100,
        transferredBytes: converted.outputBytes,
        totalBytes: converted.outputBytes,
        error: null,
      });
    } catch (err) {
      if (cancelledRef.current || (err instanceof DOMException && err.name === "AbortError")) {
        setStatus({
          phase: "cancelled",
          label: "Cancelled",
          detail: "Operation stopped and temporary files were cleared.",
          percent: null,
          transferredBytes: null,
          totalBytes: null,
          error: null,
        });
      } else {
        const msg = errorMessage(err, "Conversion failed.");
        setStatus({
          phase: "error",
          label: "Conversion failed",
          detail: msg,
          percent: null,
          transferredBytes: null,
          totalBytes: null,
          error: msg,
        });
      }
    } finally {
      abortRef.current = null;
      activeConvJobIdRef.current = null;
      await cleanupActiveStage();
      setBusy(false);
    }
  }, [bitrate, cleanupActiveStage, engine, format, handleInspect, youtubeMeta]);

  const runLocalQueue = useCallback(async () => {
    const pendingItems = queue.filter((item) => item.status === "queued");
    if (pendingItems.length === 0) return;

    cancelledRef.current = false;
    setElapsedMs(0);
    setBusy(true);
    setResult(null);
    let completedCount = 0;
    let lastCompleted: ConversionResult | null = null;
    let hadError = false;

    try {
      for (const item of pendingItems) {
        if (cancelledRef.current) break;

        activeConvJobIdRef.current = item.id;
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: "running", phase: "Inspecting", percent: null, error: null }
              : q,
          ),
        );
        setStatus({
          phase: "inspecting",
          label: `Processing ${completedCount + 1} of ${pendingItems.length}`,
          detail: item.file.name,
          percent: null,
          transferredBytes: null,
          totalBytes: item.file.size,
          error: null,
        });

        try {
          const converted = await engine.convertFile({
            jobId: item.id,
            file: item.file,
            outputBaseName: sanitizeBaseName(stripExtension(item.file.name), "ytwin-audio"),
            format: item.outputFormat,
            bitrate: item.outputFormat === "mp3" ? (item.outputBitrate ?? 192) : undefined,
            metadata: {
              comment: "Converted with yTwin (yt.axshy.xyz)",
            },
            onProgress: (progress) => {
              const phaseLabel =
                progress.phase === "inspecting"
                  ? "Inspecting"
                  : progress.phase === "verifying"
                    ? "Verifying"
                    : item.outputFormat === "mp3"
                      ? `Encoding ${item.outputBitrate ?? 192}k`
                      : "Encoding WAV";
              setQueue((prev) =>
                prev.map((q) =>
                  q.id === item.id ? { ...q, phase: phaseLabel, percent: progress.percent } : q,
                ),
              );
              setStatus({
                phase: progress.phase === "inspecting" ? "inspecting" : "converting",
                label: `${phaseLabel} (${completedCount + 1} of ${pendingItems.length})`,
                detail: item.file.name,
                percent: progress.percent,
                transferredBytes: null,
                totalBytes: null,
                error: null,
              });
            },
          });

          completedCount += 1;
          lastCompleted = converted;
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    status: "done",
                    phase: "Ready",
                    percent: 100,
                    result: converted,
                    error: null,
                  }
                : q,
            ),
          );
        } catch (err) {
          if (cancelledRef.current || (err instanceof AppError && err.code === "ABORTED")) {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id
                  ? { ...q, status: "cancelled", phase: "Cancelled", percent: null }
                  : q,
              ),
            );
            break;
          }
          hadError = true;
          const msg = errorMessage(err, "Conversion failed.");
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? { ...q, status: "error", phase: "Failed", percent: null, error: msg }
                : q,
            ),
          );
        } finally {
          activeConvJobIdRef.current = null;
        }
      }

      if (cancelledRef.current) {
        setStatus({
          phase: "cancelled",
          label: "Cancelled",
          detail: "Batch processing stopped. Remaining items remain queued.",
          percent: null,
          transferredBytes: null,
          totalBytes: null,
          error: null,
        });
      } else if (pendingItems.length === 1 && lastCompleted && !hadError) {
        setResult(lastCompleted);
        setStatus({
          phase: "completed",
          label: "Complete",
          detail: `${lastCompleted.fileName} is ready to preview and download.`,
          percent: 100,
          transferredBytes: lastCompleted.outputBytes,
          totalBytes: lastCompleted.outputBytes,
          error: null,
        });
      } else if (completedCount > 0) {
        setStatus({
          phase: hadError ? "error" : "completed",
          label: hadError ? "Finished with errors" : "Queue complete",
          detail: `${completedCount} of ${pendingItems.length} file${pendingItems.length === 1 ? "" : "s"} converted.`,
          percent: 100,
          transferredBytes: null,
          totalBytes: null,
          error: hadError ? "One or more files failed to convert. Check the queue above." : null,
        });
      } else {
        setStatus({
          phase: "error",
          label: "Conversion failed",
          detail: "No files in the queue could be converted.",
          percent: null,
          transferredBytes: null,
          totalBytes: null,
          error: "No files in the queue could be converted.",
        });
      }
    } finally {
      activeConvJobIdRef.current = null;
      setBusy(false);
    }
  }, [engine, queue]);

  const handleCancel = useCallback(() => {
    cancelledRef.current = true;
    abortRef.current?.abort();
    if (activeConvJobIdRef.current) {
      engine.cancelConversion(activeConvJobIdRef.current);
      activeConvJobIdRef.current = null;
    }
    void cleanupActiveStage();
    setStatus({
      phase: "cancelled",
      label: "Cancelled",
      detail: "Stopping operation and clearing temporary buffers.",
      percent: null,
      transferredBytes: null,
      totalBytes: null,
      error: null,
    });
  }, [cleanupActiveStage, engine]);

  const handleReset = () => {
    setResult(null);
    if (sourceMode === "youtube") {
      setUrl("");
      setUrlError(null);
      setYoutubeMeta(null);
    } else {
      setQueue([]);
    }
    setStatus(INITIAL_STATUS);
  };

  const queuedLocalCount = queue.filter((item) => item.status === "queued").length;
  const canStart =
    !busy &&
    !inspecting &&
    (sourceMode === "youtube"
      ? Boolean(url.trim()) && (!youtubeMeta || youtubeMeta.withinLimits)
      : queuedLocalCount > 0);

  const handleStart = useCallback(() => {
    if (!canStart) return;
    if (sourceMode === "youtube") {
      void runYouTubeConversion();
    } else {
      void runLocalQueue();
    }
  }, [canStart, runLocalQueue, runYouTubeConversion, sourceMode]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        handleStart();
      } else if (event.key === "Escape" && busy) {
        event.preventDefault();
        handleCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, handleCancel, handleStart]);

  const primaryLabel =
    sourceMode === "local" && queuedLocalCount > 1
      ? `Convert ${queuedLocalCount} files`
      : `Convert to ${format.toUpperCase()}`;

  const displayedStatus: StatusSnapshot =
    busy && engine.isLoadingEngine && engine.loadProgress
      ? (() => {
          const { phase, loadedBytes, totalBytes } = engine.loadProgress;
          const percent =
            loadedBytes !== undefined && totalBytes && totalBytes > 0
              ? Math.min(100, Math.round((loadedBytes / totalBytes) * 1000) / 10)
              : null;
          return {
            phase: "engine_loading",
            label: "Loading FFmpeg engine",
            detail:
              loadedBytes !== undefined
                ? `${phase} (${formatBytes(loadedBytes)}${totalBytes ? ` of ${formatBytes(totalBytes)}` : ""})`
                : phase,
            percent,
            transferredBytes: loadedBytes ?? null,
            totalBytes: totalBytes ?? null,
            error: null,
          };
        })()
      : status;

  const isWorking =
    busy ||
    displayedStatus.phase === "validating" ||
    displayedStatus.phase === "acquiring" ||
    displayedStatus.phase === "transferring" ||
    displayedStatus.phase === "engine_loading" ||
    displayedStatus.phase === "inspecting" ||
    displayedStatus.phase === "converting";

  const dotClass =
    displayedStatus.phase === "completed"
      ? "status-mark status-mark-done"
      : displayedStatus.phase === "error"
        ? "status-mark status-mark-error"
        : isWorking
          ? "status-mark status-mark-active"
          : "status-mark status-mark-idle";

  return (
    <AppShell capabilities={engine.capabilities}>
      <section id="top" className="hero">
        <h1 className="hero-title">Convert media to audio.</h1>
        <p className="hero-lead">
          Extract MP3 or WAV from YouTube links or local files inside your browser. Local media
          never leaves your device.
        </p>
        <p className="hero-meta mono">
          <span className="meta-part">MP3 &amp; WAV</span>
          <span className="meta-part">FFmpeg WASM</span>
          <span className="meta-part">{SITE.license}</span>
          <span className="meta-part">
            by{" "}
            <a
              href={SITE.creatorUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-link"
            >
              {SITE.creatorLabel}
            </a>
          </span>
          <span className="meta-part">
            <a href={SITE.repoUrl} target="_blank" rel="noopener noreferrer" className="text-link">
              GitHub
            </a>
          </span>
        </p>
      </section>

      <div className="workbench">
        <SourceSwitcher mode={sourceMode} disabled={busy} onChange={handleModeChange} />

        <section className="workbench-section" aria-label="Source input">
          {sourceMode === "youtube" ? (
            <YouTubeSourcePanel
              url={url}
              urlError={urlError}
              inspecting={inspecting}
              busy={busy}
              metadata={youtubeMeta}
              onUrlChange={handleUrlChange}
              onInspect={() => void handleInspect()}
              onClear={() => handleUrlChange("")}
            />
          ) : (
            <>
              <LocalFilePicker disabled={busy} onAddFiles={handleAddFiles} />
              <BatchQueue
                items={queue}
                busy={busy}
                onRemove={handleRemoveQueueItem}
                onClearFinished={() =>
                  setQueue((prev) =>
                    prev.filter((item) => item.status === "queued" || item.status === "running"),
                  )
                }
                onClearAll={() => setQueue([])}
                onDownload={triggerDownload}
              />
            </>
          )}
        </section>

        <section className="workbench-section workbench-ruled" aria-label="Output format settings">
          <FormatSettings
            format={format}
            bitrate={bitrate}
            disabled={busy}
            onFormatChange={handleFormatChange}
            onBitrateChange={handleBitrateChange}
          />
        </section>

        <section className="workbench-section workbench-ruled" aria-label="Actions">
          <div className="action-row">
            <div className="action-left">
              {busy ? (
                <button
                  type="button"
                  className="btn btn-danger action-primary"
                  onClick={handleCancel}
                >
                  Cancel
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary action-primary"
                  disabled={!canStart}
                  onClick={handleStart}
                >
                  {primaryLabel}
                </button>
              )}
            </div>
            <span className="shortcut-hint">
              {busy ? "Esc to cancel" : "Ctrl+Enter to convert"}
            </span>
          </div>
        </section>

        <section className="workbench-status" aria-live="polite" aria-label="Conversion status">
          <div className="status-head">
            <div className="status-title">
              <span className={dotClass} aria-hidden="true" />
              <span>{displayedStatus.label}</span>
            </div>
            <div className="status-metrics">
              {displayedStatus.percent !== null && (
                <span>{Math.round(displayedStatus.percent)}%</span>
              )}
              {busy && (
                <span>
                  {displayedStatus.percent !== null ? " · " : ""}
                  {formatElapsed(elapsedMs)}
                </span>
              )}
            </div>
          </div>

          {(isWorking ||
            displayedStatus.phase === "completed" ||
            displayedStatus.phase === "error") && (
            <ProgressBar
              percent={displayedStatus.percent}
              indeterminate={isWorking && displayedStatus.percent === null}
              tone={
                displayedStatus.phase === "completed"
                  ? "done"
                  : displayedStatus.phase === "error"
                    ? "error"
                    : "active"
              }
              label={displayedStatus.label}
            />
          )}

          {displayedStatus.error ? (
            <p className="status-error-box" role="alert">
              {displayedStatus.error}
            </p>
          ) : (
            <p className="status-detail">{displayedStatus.detail}</p>
          )}
        </section>
      </div>

      {result && (
        <ConversionOutput result={result} onDownload={triggerDownload} onReset={handleReset} />
      )}
    </AppShell>
  );
}
