import type { ApiErrorCode, FrontendErrorCode } from "@ytwin/shared-types";

export class AppError extends Error {
  readonly code: ApiErrorCode | FrontendErrorCode;
  readonly retryable: boolean;

  constructor(code: ApiErrorCode | FrontendErrorCode, message: string, retryable = false) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.retryable = retryable;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function errorMessage(error: unknown, fallback = "Something went wrong."): string {
  if (error instanceof AppError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export const LOCAL_MAX_FILE_BYTES = 500 * 1024 * 1024; // 500 MB default browser safety bound

export const ACCEPTED_MEDIA_EXTENSIONS = [
  ".mp4",
  ".mov",
  ".mkv",
  ".webm",
  ".m4a",
  ".aac",
  ".mp3",
  ".wav",
  ".flac",
  ".ogg",
  ".opus",
] as const;

export const ACCEPTED_FILE_INPUT = ["audio/*", "video/*", ...ACCEPTED_MEDIA_EXTENSIONS].join(",");
