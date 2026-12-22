/// <reference lib="webworker" />

import type {
  CodecCapabilities,
  ConversionCommand,
  ConversionWorkerMessage,
  MediaInspection,
} from "@ytwin/shared-types";
import { buildConversionArgs, outputMimeType } from "../lib/ffmpeg-commands.ts";
import { buildOutputFileName, safeMountFileName } from "../lib/filename.ts";
import { parseFfprobeJson } from "../lib/ffprobe-parse.ts";

interface EmscriptenFS {
  filesystems?: Record<string, unknown>;
  mkdir: (path: string) => void;
  rmdir: (path: string) => void;
  mount: (type: unknown, opts: { files: File[] }, mountpoint: string) => void;
  unmount: (mountpoint: string) => void;
  writeFile: (path: string, data: Uint8Array) => void;
  readFile: (path: string) => Uint8Array;
  unlink: (path: string) => void;
}

interface FFmpegCoreInstance {
  ret: number;
  exec: (...args: string[]) => void;
  ffprobe: (...args: string[]) => void;
  reset: () => void;
  setLogger: (cb: (event: { type: string; message: string }) => void) => void;
  setProgress: (cb: (event: { progress: number; time: number }) => void) => void;
  FS: EmscriptenFS;
}

type CreateFFmpegCoreFn = (options: {
  mainScriptUrlOrBlob?: string;
  wasmBinary?: ArrayBuffer;
}) => Promise<FFmpegCoreInstance>;

const REQUIRED_DECODERS = ["aac", "opus", "mp3", "flac", "vorbis", "pcm_s16le"];
const REQUIRED_DEMUXERS = ["mov,mp4,m4a", "matroska,webm", "mp3", "wav", "flac", "ogg"];

let core: FFmpegCoreInstance | null = null;
let logBuffer: string[] = [];
let activeProgressCallback: ((percent: number | null) => void) | null = null;
const cancelledJobs = new Set<string>();

function post(message: ConversionWorkerMessage, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) {
    self.postMessage(message, transfer);
  } else {
    self.postMessage(message);
  }
}

function runCoreCommand(kind: "exec" | "ffprobe", args: string[]): { ret: number; logs: string } {
  if (!core) {
    throw new Error("Conversion engine is not initialized.");
  }
  logBuffer = [];
  try {
    if (kind === "exec") {
      core.exec(...args);
    } else {
      core.ffprobe(...args);
    }
  } catch {
    // Emscripten exits by throwing ExitStatus.
  }
  const ret = core.ret;
  const logs = logBuffer.join("\n");
  logBuffer = [];
  core.reset();
  return { ret, logs };
}

async function fetchWasmWithProgress(wasmUrl: string, requestId: string): Promise<ArrayBuffer> {
  const response = await fetch(wasmUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch FFmpeg WebAssembly core (HTTP ${response.status}).`);
  }
  const totalHeader = response.headers.get("content-length");
  const totalBytes = totalHeader ? Number(totalHeader) : undefined;

  if (!response.body) {
    return response.arrayBuffer();
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  let lastReport = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    chunks.push(value);
    loaded += value.byteLength;
    const now = performance.now();
    if (now - lastReport > 100) {
      lastReport = now;
      post({
        type: "INITIALIZE_PROGRESS",
        requestId,
        phase: "Downloading FFmpeg engine",
        loadedBytes: loaded,
        totalBytes: totalBytes && Number.isFinite(totalBytes) ? totalBytes : undefined,
      });
    }
  }

  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged.buffer;
}

async function loadCore(requestId: string, coreBaseUrl: string): Promise<void> {
  if (core) {
    const capabilities = inspectCapabilities();
    post({ type: "INITIALIZED", requestId, capabilities, loadTimeMs: 0 });
    return;
  }

  const t0 = performance.now();
  const base = coreBaseUrl.replace(/\/$/, "");
  const coreJsUrl = `${base}/ffmpeg-core.js`;
  const coreWasmUrl = `${base}/ffmpeg-core.wasm`;

  post({
    type: "INITIALIZE_PROGRESS",
    requestId,
    phase: "Downloading FFmpeg engine",
  });

  const [jsResponse, wasmBinary] = await Promise.all([
    fetch(coreJsUrl),
    fetchWasmWithProgress(coreWasmUrl, requestId),
  ]);

  if (!jsResponse.ok) {
    throw new Error(`Failed to fetch FFmpeg loader script (HTTP ${jsResponse.status}).`);
  }

  post({
    type: "INITIALIZE_PROGRESS",
    requestId,
    phase: "Starting FFmpeg WebAssembly",
  });

  // Load fetched same-origin ESM loader via a short-lived Blob URL so Vite dev/build
  // never attempts to bundle public/ assets while keeping network origin strictly local.
  const jsText = await jsResponse.text();
  const blobUrl = URL.createObjectURL(new Blob([jsText], { type: "text/javascript" }));
  let createFFmpegCore: CreateFFmpegCoreFn;
  try {
    const mod = (await import(/* @vite-ignore */ blobUrl)) as { default: CreateFFmpegCoreFn };
    createFFmpegCore = mod.default;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }

  const wasmBlobUrl = URL.createObjectURL(new Blob([wasmBinary], { type: "application/wasm" }));
  const configHash = btoa(JSON.stringify({ wasmURL: wasmBlobUrl }));
  let instance: FFmpegCoreInstance;
  try {
    instance = await createFFmpegCore({
      mainScriptUrlOrBlob: `${coreJsUrl}#${configHash}`,
      wasmBinary,
    });
  } finally {
    URL.revokeObjectURL(wasmBlobUrl);
  }
  instance.setLogger(({ message }) => {
    logBuffer.push(message);
  });
  instance.setProgress(({ progress }) => {
    if (!activeProgressCallback) return;
    if (Number.isFinite(progress) && progress >= 0 && progress <= 1.05) {
      activeProgressCallback(Math.min(99, Math.round(progress * 1000) / 10));
    } else {
      activeProgressCallback(null);
    }
  });
  core = instance;

  const capabilities = inspectCapabilities();
  if (!capabilities.hasLibmp3lame || !capabilities.hasPcmS16le) {
    core = null;
    post({
      type: "ERROR",
      jobId: null,
      requestId,
      code: "UNSUPPORTED_CODEC",
      message: "The loaded FFmpeg WebAssembly core is missing required MP3 or WAV encoders.",
    });
    return;
  }

  post({
    type: "INITIALIZED",
    requestId,
    capabilities,
    loadTimeMs: Math.round(performance.now() - t0),
  });
}

function inspectCapabilities(): CodecCapabilities {
  const versionRes = runCoreCommand("exec", ["-version"]);
  const firstLine = versionRes.logs.split("\n")[0]?.trim() ?? "ffmpeg wasm";

  const encodersOut = runCoreCommand("exec", ["-encoders"]).logs;
  const decodersOut = runCoreCommand("exec", ["-decoders"]).logs;
  const demuxersOut = runCoreCommand("exec", ["-demuxers"]).logs;

  const hasLibmp3lame = /\blibmp3lame\b/.test(encodersOut);
  const hasPcmS16le = /\bpcm_s16le\b/.test(encodersOut);

  const decoders = REQUIRED_DECODERS.filter((d) => new RegExp(`\\s${d}\\s`).test(decodersOut));
  const demuxers = REQUIRED_DEMUXERS.filter((d) => demuxersOut.includes(d));
  const hasWorkerFs = Boolean(core?.FS.filesystems?.WORKERFS);

  return {
    ffmpegVersion: firstLine,
    hasLibmp3lame,
    hasPcmS16le,
    decoders,
    demuxers,
    hasWorkerFs,
  };
}

interface MountedInput {
  inputPath: string;
  cleanup: () => void;
}

async function mountInputFile(jobId: string, file: File): Promise<MountedInput> {
  if (!core) throw new Error("Conversion engine is not initialized.");
  const workerFs = core.FS.filesystems?.WORKERFS;
  if (workerFs) {
    const mountDir = `/in_${jobId}`;
    const aliasName = safeMountFileName(file.name);
    const aliasedFile =
      file.name === aliasName ? file : new File([file], aliasName, { type: file.type });
    try {
      core.FS.mkdir(mountDir);
      core.FS.mount(workerFs, { files: [aliasedFile] }, mountDir);
      return {
        inputPath: `${mountDir}/${aliasName}`,
        cleanup: () => {
          try {
            core?.FS.unmount(mountDir);
          } catch {
            // Already unmounted.
          }
          try {
            core?.FS.rmdir(mountDir);
          } catch {
            // Already removed.
          }
        },
      };
    } catch {
      try {
        core.FS.rmdir(mountDir);
      } catch {
        // Ignore.
      }
      // Fall through to MEMFS copy.
    }
  }

  const memPath = `/mem_${jobId}_${safeMountFileName(file.name)}`;
  const buffer = await file.arrayBuffer();
  core.FS.writeFile(memPath, new Uint8Array(buffer));
  return {
    inputPath: memPath,
    cleanup: () => {
      try {
        core?.FS.unlink(memPath);
      } catch {
        // Already removed.
      }
    },
  };
}

function probePath(filePath: string, fallbackSize: number): MediaInspection | null {
  const res = runCoreCommand("ffprobe", [
    "-v",
    "quiet",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);
  if (res.ret !== 0) return null;
  return parseFfprobeJson(res.logs, fallbackSize);
}

function safeUnlink(path: string): void {
  try {
    core?.FS.unlink(path);
  } catch {
    // Already removed.
  }
}

async function handleInspect(jobId: string, file: File): Promise<void> {
  if (!core) {
    post({
      type: "ERROR",
      jobId,
      requestId: null,
      code: "ENGINE_INIT_FAILED",
      message: "Conversion engine is not ready.",
    });
    return;
  }

  const mounted = await mountInputFile(jobId, file);
  try {
    const inspection = probePath(mounted.inputPath, file.size);
    if (!inspection) {
      post({
        type: "ERROR",
        jobId,
        requestId: null,
        code: "INVALID_FILE_TYPE",
        message: "This file could not be read as a supported media container.",
      });
      return;
    }
    post({ type: "INSPECTED", jobId, inspection });
  } finally {
    mounted.cleanup();
  }
}

async function handleConvert(
  command: Extract<ConversionCommand, { type: "CONVERT" }>,
): Promise<void> {
  const { jobId, file, outputBaseName, format, bitrate, metadata } = command;
  if (!core) {
    post({
      type: "ERROR",
      jobId,
      requestId: null,
      code: "ENGINE_INIT_FAILED",
      message: "Conversion engine is not ready.",
    });
    return;
  }

  cancelledJobs.delete(jobId);
  const startTime = performance.now();

  post({
    type: "PROGRESS",
    progress: {
      jobId,
      phase: "inspecting",
      percent: null,
      elapsedMs: 0,
    },
  });

  const mounted = await mountInputFile(jobId, file);
  const outputPath = `/out_${jobId}.${format}`;

  try {
    const inspection = probePath(mounted.inputPath, file.size);
    if (!inspection) {
      post({
        type: "ERROR",
        jobId,
        requestId: null,
        code: "INVALID_FILE_TYPE",
        message: "Could not read this media file. It may be corrupted or unsupported.",
      });
      return;
    }

    if (!inspection.hasAudio) {
      post({
        type: "ERROR",
        jobId,
        requestId: null,
        code: "NO_AUDIO_STREAM",
        message: "This file does not contain an audio stream.",
      });
      return;
    }

    if (cancelledJobs.has(jobId)) {
      post({ type: "CANCELLED", jobId });
      return;
    }

    const args = buildConversionArgs({
      inputPath: mounted.inputPath,
      outputPath,
      format,
      bitrate,
      metadata: {
        title: metadata?.title ?? inspection.title ?? undefined,
        artist: metadata?.artist ?? inspection.artist ?? undefined,
        album: metadata?.album ?? inspection.album ?? undefined,
        comment: metadata?.comment,
      },
    });

    let lastProgressSent = 0;
    activeProgressCallback = (percent) => {
      const now = performance.now();
      if (now - lastProgressSent < 100 && percent !== null && percent < 99) return;
      lastProgressSent = now;
      post({
        type: "PROGRESS",
        progress: {
          jobId,
          phase: "encoding",
          percent: inspection.durationSeconds && inspection.durationSeconds > 0 ? percent : null,
          elapsedMs: Math.round(now - startTime),
        },
      });
    };

    post({
      type: "PROGRESS",
      progress: {
        jobId,
        phase: "encoding",
        percent: inspection.durationSeconds && inspection.durationSeconds > 0 ? 0 : null,
        elapsedMs: Math.round(performance.now() - startTime),
      },
    });

    const execRes = runCoreCommand("exec", args);
    activeProgressCallback = null;

    if (cancelledJobs.has(jobId)) {
      post({ type: "CANCELLED", jobId });
      return;
    }

    if (execRes.ret !== 0) {
      const lowerLogs = execRes.logs.toLowerCase();
      const isOom = lowerLogs.includes("out of memory") || lowerLogs.includes("cannot allocate");
      const isCodec =
        lowerLogs.includes("unknown decoder") || lowerLogs.includes("decoder not found");
      post({
        type: "ERROR",
        jobId,
        requestId: null,
        code: isOom ? "OUT_OF_MEMORY" : isCodec ? "UNSUPPORTED_CODEC" : "CONVERSION_FAILED",
        message: isOom
          ? "Browser memory limit was reached while encoding this file."
          : isCodec
            ? "This file uses an audio codec that is not supported by the browser engine."
            : "FFmpeg could not convert this media file.",
        details: execRes.logs.slice(-600),
      });
      return;
    }

    post({
      type: "PROGRESS",
      progress: {
        jobId,
        phase: "verifying",
        percent: 99,
        elapsedMs: Math.round(performance.now() - startTime),
      },
    });

    const outputProbe = probePath(outputPath, 0);
    if (!outputProbe || !outputProbe.hasAudio) {
      post({
        type: "ERROR",
        jobId,
        requestId: null,
        code: "CONVERSION_FAILED",
        message: "The generated file did not contain a valid audio stream.",
      });
      return;
    }

    const rawBytes = core.FS.readFile(outputPath);
    const copied = rawBytes.slice();
    const mimeType = outputMimeType(format);
    const blob = new Blob([copied], { type: mimeType });
    const fileName = buildOutputFileName(outputBaseName, format);

    post({
      type: "COMPLETED",
      result: {
        jobId,
        fileName,
        mimeType,
        format,
        bitrateKbps: format === "mp3" ? (bitrate ?? 192) : null,
        sampleRateHz: outputProbe.sampleRateHz,
        channels: outputProbe.channels,
        durationSeconds: outputProbe.durationSeconds ?? inspection.durationSeconds,
        outputBytes: blob.size,
        blob,
        verifiedCodec: outputProbe.audioCodec,
        verifiedBitrateKbps: outputProbe.bitrateKbps,
        elapsedMs: Math.round(performance.now() - startTime),
      },
    });
  } catch (err) {
    activeProgressCallback = null;
    const msg = err instanceof Error ? err.message : "Unexpected conversion error.";
    const isOom = /memory|allocation/i.test(msg);
    post({
      type: "ERROR",
      jobId,
      requestId: null,
      code: isOom ? "OUT_OF_MEMORY" : "CONVERSION_FAILED",
      message: isOom ? "Browser memory limit was reached while processing this file." : msg,
    });
  } finally {
    activeProgressCallback = null;
    safeUnlink(outputPath);
    mounted.cleanup();
    cancelledJobs.delete(jobId);
  }
}

self.addEventListener("message", async (event: MessageEvent<ConversionCommand>) => {
  const command = event.data;
  try {
    if (command.type === "INITIALIZE") {
      await loadCore(command.requestId, command.coreBaseUrl);
    } else if (command.type === "INSPECT") {
      await handleInspect(command.jobId, command.file);
    } else if (command.type === "CONVERT") {
      await handleConvert(command);
    } else if (command.type === "CANCEL") {
      cancelledJobs.add(command.jobId);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Worker operation failed.";
    post({
      type: "ERROR",
      jobId: command.type === "INITIALIZE" ? null : command.jobId,
      requestId: command.type === "INITIALIZE" ? command.requestId : null,
      code: command.type === "INITIALIZE" ? "ENGINE_INIT_FAILED" : "CONVERSION_FAILED",
      message,
    });
  }
});
