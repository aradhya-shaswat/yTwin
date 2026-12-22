import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AudioMetadata,
  CodecCapabilities,
  ConversionProgress,
  ConversionResult,
  ConversionWorkerMessage,
  MediaInspection,
  Mp3Bitrate,
  OutputFormat,
} from "@ytwin/shared-types";
import { AppError } from "../lib/errors.ts";

export interface EngineLoadProgress {
  phase: string;
  loadedBytes?: number;
  totalBytes?: number;
}

export interface ConvertOptions {
  jobId: string;
  file: File;
  outputBaseName: string;
  format: OutputFormat;
  bitrate?: Mp3Bitrate;
  metadata?: AudioMetadata;
  onProgress?: (progress: ConversionProgress) => void;
}

interface PendingRequest<T> {
  resolve: (value: T) => void;
  reject: (reason: AppError) => void;
  onProgress?: (progress: ConversionProgress) => void;
}

export function useConversionEngine() {
  const workerRef = useRef<Worker | null>(null);
  const initPromiseRef = useRef<Promise<CodecCapabilities> | null>(null);
  const capabilitiesRef = useRef<CodecCapabilities | null>(null);
  const pendingInitRef = useRef<PendingRequest<CodecCapabilities> | null>(null);
  const pendingInspectRef = useRef<Map<string, PendingRequest<MediaInspection>>>(new Map());
  const pendingConvertRef = useRef<Map<string, PendingRequest<ConversionResult>>>(new Map());

  const [capabilities, setCapabilities] = useState<CodecCapabilities | null>(null);
  const [loadProgress, setLoadProgress] = useState<EngineLoadProgress | null>(null);
  const [isLoadingEngine, setIsLoadingEngine] = useState(false);

  const rejectAllPending = useCallback(
    (code: "ABORTED" | "ENGINE_INIT_FAILED", message: string) => {
      const err = new AppError(code, message, code === "ENGINE_INIT_FAILED");
      if (pendingInitRef.current) {
        pendingInitRef.current.reject(err);
        pendingInitRef.current = null;
      }
      for (const pending of pendingInspectRef.current.values()) {
        pending.reject(err);
      }
      pendingInspectRef.current.clear();
      for (const pending of pendingConvertRef.current.values()) {
        pending.reject(err);
      }
      pendingConvertRef.current.clear();
    },
    [],
  );

  const disposeWorker = useCallback(
    (reason = "Conversion cancelled.") => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      initPromiseRef.current = null;
      capabilitiesRef.current = null;
      setIsLoadingEngine(false);
      setLoadProgress(null);
      rejectAllPending("ABORTED", reason);
    },
    [rejectAllPending],
  );

  const attachWorker = useCallback((): Worker => {
    if (workerRef.current) return workerRef.current;
    const worker = new Worker(new URL("../workers/conversion.worker.ts", import.meta.url), {
      type: "module",
    });

    worker.addEventListener("message", (event: MessageEvent<ConversionWorkerMessage>) => {
      const msg = event.data;
      switch (msg.type) {
        case "INITIALIZE_PROGRESS":
          setLoadProgress({
            phase: msg.phase,
            loadedBytes: msg.loadedBytes,
            totalBytes: msg.totalBytes,
          });
          break;
        case "INITIALIZED":
          capabilitiesRef.current = msg.capabilities;
          setCapabilities(msg.capabilities);
          setIsLoadingEngine(false);
          setLoadProgress(null);
          pendingInitRef.current?.resolve(msg.capabilities);
          pendingInitRef.current = null;
          break;
        case "INSPECTED": {
          const pending = pendingInspectRef.current.get(msg.jobId);
          if (pending) {
            pendingInspectRef.current.delete(msg.jobId);
            pending.resolve(msg.inspection);
          }
          break;
        }
        case "PROGRESS": {
          const pending = pendingConvertRef.current.get(msg.progress.jobId);
          pending?.onProgress?.(msg.progress);
          break;
        }
        case "COMPLETED": {
          const pending = pendingConvertRef.current.get(msg.result.jobId);
          if (pending) {
            pendingConvertRef.current.delete(msg.result.jobId);
            pending.resolve(msg.result);
          }
          break;
        }
        case "CANCELLED": {
          const pending = pendingConvertRef.current.get(msg.jobId);
          if (pending) {
            pendingConvertRef.current.delete(msg.jobId);
            pending.reject(new AppError("ABORTED", "Conversion cancelled."));
          }
          break;
        }
        case "ERROR": {
          const err = new AppError(msg.code, msg.message, msg.code === "ENGINE_INIT_FAILED");
          if (msg.requestId && pendingInitRef.current) {
            setIsLoadingEngine(false);
            setLoadProgress(null);
            initPromiseRef.current = null;
            pendingInitRef.current.reject(err);
            pendingInitRef.current = null;
          } else if (msg.jobId) {
            const pInspect = pendingInspectRef.current.get(msg.jobId);
            if (pInspect) {
              pendingInspectRef.current.delete(msg.jobId);
              pInspect.reject(err);
            }
            const pConvert = pendingConvertRef.current.get(msg.jobId);
            if (pConvert) {
              pendingConvertRef.current.delete(msg.jobId);
              pConvert.reject(err);
            }
          }
          break;
        }
      }
    });

    worker.addEventListener("error", () => {
      disposeWorker("The conversion worker stopped unexpectedly. Try again.");
    });

    workerRef.current = worker;
    return worker;
  }, [disposeWorker]);

  const ensureInitialized = useCallback(async (): Promise<CodecCapabilities> => {
    if (capabilitiesRef.current && workerRef.current) {
      return capabilitiesRef.current;
    }
    if (initPromiseRef.current) {
      return initPromiseRef.current;
    }
    const worker = attachWorker();
    const requestId = `init-${Date.now()}`;
    setIsLoadingEngine(true);
    setLoadProgress({ phase: "Preparing FFmpeg engine" });

    const promise = new Promise<CodecCapabilities>((resolve, reject) => {
      pendingInitRef.current = { resolve, reject };
      const baseUrl = new URL("/ffmpeg", window.location.origin).href;
      worker.postMessage({
        type: "INITIALIZE",
        requestId,
        coreBaseUrl: baseUrl,
      });
    });

    initPromiseRef.current = promise;
    return promise;
  }, [attachWorker]);

  const inspectFile = useCallback(
    async (jobId: string, file: File): Promise<MediaInspection> => {
      await ensureInitialized();
      const worker = attachWorker();
      return new Promise<MediaInspection>((resolve, reject) => {
        pendingInspectRef.current.set(jobId, { resolve, reject });
        worker.postMessage({ type: "INSPECT", jobId, file });
      });
    },
    [attachWorker, ensureInitialized],
  );

  const convertFile = useCallback(
    async (options: ConvertOptions): Promise<ConversionResult> => {
      await ensureInitialized();
      const worker = attachWorker();
      return new Promise<ConversionResult>((resolve, reject) => {
        pendingConvertRef.current.set(options.jobId, {
          resolve,
          reject,
          onProgress: options.onProgress,
        });
        worker.postMessage({
          type: "CONVERT",
          jobId: options.jobId,
          file: options.file,
          outputBaseName: options.outputBaseName,
          format: options.format,
          bitrate: options.bitrate,
          metadata: options.metadata,
        });
      });
    },
    [attachWorker, ensureInitialized],
  );

  const cancelConversion = useCallback(
    (jobId: string) => {
      const worker = workerRef.current;
      if (worker && pendingConvertRef.current.has(jobId)) {
        // Single-threaded WASM exec() blocks the worker event loop, so terminate and
        // recreate lazily on next run for immediate, reliable cancellation.
        disposeWorker("Conversion cancelled.");
      }
    },
    [disposeWorker],
  );

  useEffect(() => {
    return () => {
      disposeWorker("Workspace closed.");
    };
  }, [disposeWorker]);

  return {
    capabilities,
    isLoadingEngine,
    loadProgress,
    ensureInitialized,
    inspectFile,
    convertFile,
    cancelConversion,
    resetEngine: disposeWorker,
  };
}
