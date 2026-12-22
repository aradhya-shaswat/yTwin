import type { MediaInspection } from "@ytwin/shared-types";

interface RawProbeStream {
  codec_type?: string;
  codec_name?: string;
  sample_rate?: string | number;
  channels?: number;
  channel_layout?: string;
  bit_rate?: string | number;
  duration?: string | number;
}

interface RawProbeFormat {
  format_name?: string;
  duration?: string | number;
  size?: string | number;
  bit_rate?: string | number;
  tags?: Record<string, string | undefined>;
}

interface RawProbeOutput {
  streams?: RawProbeStream[];
  format?: RawProbeFormat;
}

function toFiniteNumber(val: string | number | undefined): number | null {
  if (val === undefined) return null;
  const parsed = typeof val === "number" ? val : Number(val);
  return Number.isFinite(parsed) ? parsed : null;
}

function readTag(tags: Record<string, string | undefined> | undefined, key: string): string | null {
  if (!tags) return null;
  for (const [k, v] of Object.entries(tags)) {
    if (k.toLowerCase() === key.toLowerCase() && typeof v === "string" && v.trim()) {
      return v.trim();
    }
  }
  return null;
}

export function parseFfprobeJson(
  rawText: string,
  fallbackSizeBytes: number,
): MediaInspection | null {
  const start = rawText.indexOf("{");
  const end = rawText.lastIndexOf("}");
  if (start === -1 || end <= start) return null;

  let parsed: RawProbeOutput;
  try {
    parsed = JSON.parse(rawText.slice(start, end + 1)) as RawProbeOutput;
  } catch {
    return null;
  }

  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const audioStream = streams.find((s) => s.codec_type === "audio") ?? null;
  const format = parsed.format;

  const duration =
    toFiniteNumber(format?.duration) ?? toFiniteNumber(audioStream?.duration) ?? null;
  const sizeBytes = toFiniteNumber(format?.size) ?? fallbackSizeBytes;
  const rawBitrate =
    toFiniteNumber(audioStream?.bit_rate) ?? toFiniteNumber(format?.bit_rate) ?? null;
  const bitrateKbps = rawBitrate && rawBitrate > 0 ? Math.round(rawBitrate / 1000) : null;

  return {
    container: format?.format_name?.split(",")[0] ?? null,
    durationSeconds: duration,
    sizeBytes,
    hasAudio: Boolean(audioStream),
    audioCodec: audioStream?.codec_name ?? null,
    sampleRateHz: toFiniteNumber(audioStream?.sample_rate),
    channels: typeof audioStream?.channels === "number" ? audioStream.channels : null,
    channelLayout: audioStream?.channel_layout ?? null,
    bitrateKbps,
    title: readTag(format?.tags, "title"),
    artist: readTag(format?.tags, "artist") ?? readTag(format?.tags, "album_artist"),
    album: readTag(format?.tags, "album"),
  };
}
