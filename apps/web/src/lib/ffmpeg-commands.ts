import type { AudioMetadata, Mp3Bitrate, OutputFormat } from "@ytwin/shared-types";
import { sanitizeMetadataValue } from "./filename.ts";

export interface BuildConversionArgsInput {
  inputPath: string;
  outputPath: string;
  format: OutputFormat;
  bitrate?: Mp3Bitrate;
  metadata?: AudioMetadata;
}

export function buildConversionArgs(input: BuildConversionArgsInput): string[] {
  const args: string[] = [
    "-hide_banner",
    "-y",
    "-i",
    input.inputPath,
    "-vn",
    "-sn",
    "-dn",
    "-map",
    "0:a:0",
  ];

  if (input.format === "mp3") {
    const bitrate: Mp3Bitrate = input.bitrate ?? 192;
    const rate = `${bitrate}k`;
    const bufsize = `${bitrate * 2}k`;
    args.push(
      "-c:a",
      "libmp3lame",
      "-b:a",
      rate,
      "-minrate",
      rate,
      "-maxrate",
      rate,
      "-bufsize",
      bufsize,
      "-id3v2_version",
      "3",
    );
  } else {
    // Signed 16-bit little-endian PCM WAV preserving source sample rate and channel count.
    args.push("-c:a", "pcm_s16le");
  }

  const title = sanitizeMetadataValue(input.metadata?.title);
  const artist = sanitizeMetadataValue(input.metadata?.artist);
  const album = sanitizeMetadataValue(input.metadata?.album);
  const comment = sanitizeMetadataValue(input.metadata?.comment);

  if (title) args.push("-metadata", `title=${title}`);
  if (artist) args.push("-metadata", `artist=${artist}`);
  if (album) args.push("-metadata", `album=${album}`);
  if (comment && input.format === "mp3") args.push("-metadata", `comment=${comment}`);

  args.push(input.outputPath);
  return args;
}

export function outputMimeType(format: OutputFormat): string {
  return format === "mp3" ? "audio/mpeg" : "audio/wav";
}
