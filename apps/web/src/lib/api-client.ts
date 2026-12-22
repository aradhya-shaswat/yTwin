import type { ApiErrorResponse, YouTubeInspectResponse } from "@ytwin/shared-types";
import { AppError } from "./errors.ts";

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").replace(
  /\/$/,
  "",
);

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

async function parseErrorResponse(response: Response): Promise<AppError> {
  try {
    const body = (await response.json()) as Partial<ApiErrorResponse>;
    if (body.error?.code && body.error?.message) {
      return new AppError(body.error.code, body.error.message, Boolean(body.error.retryable));
    }
  } catch {
    // Non-JSON error response.
  }
  if (response.status === 429) {
    return new AppError("RATE_LIMITED", "Too many requests. Try again shortly.", true);
  }
  if (response.status === 504) {
    return new AppError(
      "STREAM_TIMEOUT",
      "The serverless function timed out while fetching this stream.",
      true,
    );
  }
  return new AppError(
    "NETWORK_ERROR",
    `Acquisition service returned HTTP ${response.status}.`,
    response.status >= 500,
  );
}

export async function inspectYouTubeUrl(
  url: string,
  signal?: AbortSignal,
): Promise<YouTubeInspectResponse> {
  let response: Response;
  try {
    response = await fetch(apiUrl("/api/v1/youtube/inspect"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ url }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new AppError("NETWORK_ERROR", "Unable to reach the acquisition service.", true);
  }
  if (!response.ok) throw await parseErrorResponse(response);
  return (await response.json()) as YouTubeInspectResponse;
}

/**
 * Request-scoped streaming acquisition endpoint compatible with Vercel Python Functions.
 * Progress is measured directly from the ReadableStream bytes and Content-Length header.
 * Cancelling via AbortSignal closes the HTTP connection cleanly.
 */
export async function streamYouTubeAudio(url: string, signal?: AbortSignal): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(apiUrl("/api/v1/youtube/stream"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new AppError("NETWORK_ERROR", "Failed to connect to the audio acquisition stream.", true);
  }
  if (!response.ok) throw await parseErrorResponse(response);
  if (!response.body) {
    throw new AppError("NETWORK_ERROR", "Acquired audio stream returned an empty body.", true);
  }
  return response;
}
