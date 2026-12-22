/**
 * Shared typed contracts between the yTwin frontend, conversion worker,
 * and serverless FastAPI YouTube acquisition API.
 */

export const SUPPORTED_MP3_BITRATES = [128, 160, 192, 256, 320] as const;

export type Mp3Bitrate = (typeof SUPPORTED_MP3_BITRATES)[number];

export type OutputFormat = "mp3" | "wav";

export type SourceMode = "youtube" | "local";

export type ApiErrorCode =
  | "INVALID_URL"
  | "UNSUPPORTED_HOST"
  | "UNSUPPORTED_SOURCE"
  | "VIDEO_UNAVAILABLE"
  | "ACQUISITION_FAILED"
  | "DURATION_LIMIT_EXCEEDED"
  | "SIZE_LIMIT_EXCEEDED"
  | "RATE_LIMITED"
  | "STREAM_TIMEOUT"
  | "INTERNAL_ERROR";

export type FrontendErrorCode =
  | "EMPTY_SOURCE"
  | "INVALID_FILE_TYPE"
  | "FILE_TOO_LARGE"
  | "STORAGE_UNAVAILABLE"
  | "UNSUPPORTED_CODEC"
  | "NO_AUDIO_STREAM"
  | "ENGINE_INIT_FAILED"
  | "CONVERSION_FAILED"
  | "OUT_OF_MEMORY"
  | "DOWNLOAD_FAILED"
  | "NETWORK_ERROR"
  | "ABORTED";

export type ErrorCode = ApiErrorCode | FrontendErrorCode;

export interface ApiErrorPayload {
  code: ApiErrorCode;
  message: string;
  retryable: boolean;
}

export interface ApiErrorResponse {
  error: ApiErrorPayload;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  service: string;
  version: string;
  deploymentMode: "serverless";
  ytDlpVersion: string;
  jsRuntimeAvailable: boolean;
  jsRuntimeName: string | null;
  maxDurationSeconds: number;
  maxMediaBytes: number;
  functionMaxDurationSeconds: number;
  streamTimeoutSeconds: number;
}

export interface AudioStreamSummary {
  container: string;
  codec: string | null;
  bitrateKbps: number | null;
  sampleRateHz: number | null;
  channels: number | null;
  estimatedBytes: number | null;
}

export interface YouTubeInspectRequest {
  url: string;
}

export interface YouTubeInspectResponse {
  videoId: string;
  canonicalUrl: string;
  title: string;
  uploader: string | null;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  sourceStatus: "available" | "live" | "unavailable";
  audio: AudioStreamSummary | null;
  withinLimits: boolean;
  limitWarning: string | null;
}

export interface YouTubeStreamRequest {
  url: string;
}

export interface AudioMetadata {
  title?: string;
  artist?: string;
  album?: string;
  comment?: string;
}

export interface MediaInspection {
  container: string | null;
  durationSeconds: number | null;
  sizeBytes: number;
  hasAudio: boolean;
  audioCodec: string | null;
  sampleRateHz: number | null;
  channels: number | null;
  channelLayout: string | null;
  bitrateKbps: number | null;
  title: string | null;
  artist: string | null;
  album: string | null;
}

export interface CodecCapabilities {
  ffmpegVersion: string;
  hasLibmp3lame: boolean;
  hasPcmS16le: boolean;
  decoders: string[];
  demuxers: string[];
  hasWorkerFs: boolean;
}

export interface ConversionResult {
  jobId: string;
  fileName: string;
  mimeType: string;
  format: OutputFormat;
  bitrateKbps: Mp3Bitrate | null;
  sampleRateHz: number | null;
  channels: number | null;
  durationSeconds: number | null;
  outputBytes: number;
  blob: Blob;
  verifiedCodec: string | null;
  verifiedBitrateKbps: number | null;
  elapsedMs: number;
}

export interface ConversionProgress {
  jobId: string;
  phase: "loading" | "inspecting" | "encoding" | "verifying" | "finalizing";
  percent: number | null;
  elapsedMs: number;
  outputBytes?: number;
}

export type ConversionCommand =
  | {
      type: "INITIALIZE";
      requestId: string;
      coreBaseUrl: string;
    }
  | {
      type: "INSPECT";
      jobId: string;
      file: File;
    }
  | {
      type: "CONVERT";
      jobId: string;
      file: File;
      outputBaseName: string;
      format: OutputFormat;
      bitrate?: Mp3Bitrate;
      metadata?: AudioMetadata;
    }
  | {
      type: "CANCEL";
      jobId: string;
    };

export type ConversionWorkerMessage =
  | {
      type: "INITIALIZE_PROGRESS";
      requestId: string;
      phase: string;
      loadedBytes?: number;
      totalBytes?: number;
    }
  | {
      type: "INITIALIZED";
      requestId: string;
      capabilities: CodecCapabilities;
      loadTimeMs: number;
    }
  | {
      type: "PROGRESS";
      progress: ConversionProgress;
    }
  | {
      type: "INSPECTED";
      jobId: string;
      inspection: MediaInspection;
    }
  | {
      type: "COMPLETED";
      result: ConversionResult;
    }
  | {
      type: "CANCELLED";
      jobId: string;
    }
  | {
      type: "ERROR";
      jobId: string | null;
      requestId: string | null;
      code: FrontendErrorCode;
      message: string;
      details?: string;
    };
