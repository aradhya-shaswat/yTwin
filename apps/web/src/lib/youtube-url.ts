export interface ParsedYouTubeUrl {
  videoId: string;
  canonicalUrl: string;
  originalHost: string;
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const ALLOWED_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
]);

const ALLOWED_PORTS = new Set(["", "80", "443"]);

export type YouTubeUrlValidationResult =
  | { ok: true; value: ParsedYouTubeUrl }
  | {
      ok: false;
      code: "EMPTY_SOURCE" | "INVALID_URL" | "UNSUPPORTED_HOST" | "UNSUPPORTED_SOURCE";
      message: string;
    };

export function validateYouTubeUrl(raw: string): YouTubeUrlValidationResult {
  const value = raw.trim();
  if (!value) {
    return {
      ok: false,
      code: "EMPTY_SOURCE",
      message: "Paste a YouTube video link to inspect.",
    };
  }

  if (
    /[\r\n\0]/.test(value) ||
    value.startsWith("/") ||
    value.startsWith("\\") ||
    value.includes("\\")
  ) {
    return {
      ok: false,
      code: "INVALID_URL",
      message: "Only http or https YouTube video URLs are supported.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return {
      ok: false,
      code: "INVALID_URL",
      message: "Enter a complete URL starting with https://",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      code: "INVALID_URL",
      message: "Only http or https YouTube video URLs are supported.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      code: "INVALID_URL",
      message: "URLs containing credentials are not accepted.",
    };
  }

  if (!ALLOWED_PORTS.has(parsed.port)) {
    return {
      ok: false,
      code: "INVALID_URL",
      message: "Non-standard URL ports are not supported.",
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!ALLOWED_HOSTS.has(host)) {
    return {
      ok: false,
      code: "UNSUPPORTED_HOST",
      message: "Only official YouTube video URLs are supported.",
    };
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  let candidateId: string | null;

  if (host === "youtu.be") {
    if (segments.length !== 1) {
      return {
        ok: false,
        code: "INVALID_URL",
        message: "Short YouTube links must point to a single video.",
      };
    }
    candidateId = segments[0] ?? null;
  } else if (parsed.pathname === "/watch" || parsed.pathname === "/watch/") {
    candidateId = parsed.searchParams.get("v");
    if (!candidateId) {
      return {
        ok: false,
        code: "INVALID_URL",
        message: "This YouTube watch link is missing the video ID (v=...).",
      };
    }
  } else if (
    segments.length >= 2 &&
    (segments[0] === "shorts" ||
      segments[0] === "embed" ||
      segments[0] === "v" ||
      segments[0] === "live")
  ) {
    candidateId = segments[1] ?? null;
  } else if (segments[0] === "playlist") {
    return {
      ok: false,
      code: "UNSUPPORTED_SOURCE",
      message: "Playlists are not supported yet. Paste a single video link.",
    };
  } else {
    return {
      ok: false,
      code: "INVALID_URL",
      message: "Unrecognized YouTube video URL format.",
    };
  }

  if (!candidateId || !VIDEO_ID_RE.test(candidateId.trim())) {
    return {
      ok: false,
      code: "INVALID_URL",
      message: "The YouTube video identifier looks incomplete or invalid.",
    };
  }

  const videoId = candidateId.trim();
  return {
    ok: true,
    value: {
      videoId,
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      originalHost: host,
    },
  };
}
