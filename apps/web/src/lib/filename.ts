import type { OutputFormat } from "@ytwin/shared-types";

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]+/g;
const ILLEGAL_FILENAME_CHARS_RE = /[<>:"/\\|?*]+/g;
const RESERVED_WINDOWS_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function stripExtension(fileName: string): string {
  const idx = fileName.lastIndexOf(".");
  if (idx <= 0) return fileName;
  return fileName.slice(0, idx);
}

export function sanitizeBaseName(raw: string, fallback = "ytwin-audio"): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  // Avoid putting raw URLs directly into downloaded filenames.
  if (/^https?:\/\//i.test(trimmed)) {
    return fallback;
  }

  let cleaned = trimmed
    .replace(CONTROL_CHARS_RE, " ")
    .replace(ILLEGAL_FILENAME_CHARS_RE, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Trim leading/trailing dots and spaces that break downloads on Windows.
  cleaned = cleaned.replace(/^[.\s]+|[.\s]+$/g, "");

  if (!cleaned) return fallback;

  if (cleaned.length > 100) {
    cleaned = cleaned
      .slice(0, 100)
      .trim()
      .replace(/[.\s]+$/g, "");
  }

  if (RESERVED_WINDOWS_NAMES.test(cleaned)) {
    cleaned = `${cleaned}-audio`;
  }

  return cleaned || fallback;
}

export function buildOutputFileName(baseName: string, format: OutputFormat): string {
  const safe = sanitizeBaseName(baseName);
  return `${safe}.${format}`;
}

export function sanitizeMetadataValue(
  raw: string | undefined,
  maxLength = 200,
): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(CONTROL_CHARS_RE, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return undefined;
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength).trim() : cleaned;
}

export function safeMountFileName(originalName: string): string {
  const extMatch = /\.([A-Za-z0-9]{1,8})$/.exec(originalName);
  const ext = extMatch?.[1]?.toLowerCase() ?? "media";
  return `input.${ext}`;
}
