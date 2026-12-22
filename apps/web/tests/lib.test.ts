import { describe, expect, it } from "vitest";
import { buildConversionArgs, outputMimeType } from "../src/lib/ffmpeg-commands.ts";
import {
  buildOutputFileName,
  safeMountFileName,
  sanitizeBaseName,
  sanitizeMetadataValue,
  stripExtension,
} from "../src/lib/filename.ts";
import { parseFfprobeJson } from "../src/lib/ffprobe-parse.ts";
import {
  formatBitrate,
  formatBytes,
  formatChannels,
  formatDuration,
  formatSampleRate,
} from "../src/lib/format.ts";

describe("filename helpers", () => {
  it("sanitizes illegal characters, raw URLs, and Windows reserved names", () => {
    expect(sanitizeBaseName('Track: "Live" / 2026?')).toBe("Track Live 2026");
    expect(sanitizeBaseName("https://www.youtube.com/watch?v=abc")).toBe("ytwin-audio");
    expect(sanitizeBaseName("CON")).toBe("CON-audio");
    expect(sanitizeBaseName("   ...   ")).toBe("ytwin-audio");
    expect(buildOutputFileName("demo track", "mp3")).toBe("demo track.mp3");
    expect(stripExtension("video.final.mp4")).toBe("video.final");
    expect(safeMountFileName("my song (live).WEBM")).toBe("input.webm");
    expect(sanitizeMetadataValue("  Hello\nWorld  ")).toBe("Hello World");
  });
});

describe("format helpers", () => {
  it("formats durations, sizes, sample rates, channels, and bitrates", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(10 * 1024 * 1024)).toBe("10.0 MB");
    expect(formatDuration(19)).toBe("0:19");
    expect(formatDuration(3661)).toBe("1:01:01");
    expect(formatSampleRate(48000)).toBe("48 kHz");
    expect(formatSampleRate(44100)).toBe("44.1 kHz");
    expect(formatChannels(1)).toBe("Mono");
    expect(formatChannels(2)).toBe("Stereo");
    expect(formatBitrate(320)).toBe("320 kbps");
  });
});

describe("ffmpeg command builder", () => {
  it("builds constant-bitrate MP3 args with libmp3lame and sanitized metadata", () => {
    const args = buildConversionArgs({
      inputPath: "/in/input.webm",
      outputPath: "/out.mp3",
      format: "mp3",
      bitrate: 320,
      metadata: { title: "Me at the zoo", artist: "jawed" },
    });
    expect(args).toContain("libmp3lame");
    expect(args).toContain("320k");
    expect(args).toContain("-minrate");
    expect(args).toContain("-maxrate");
    expect(args).toContain("title=Me at the zoo");
    expect(args).toContain("artist=jawed");
    expect(args[args.length - 1]).toBe("/out.mp3");
    expect(outputMimeType("mp3")).toBe("audio/mpeg");
  });

  it("builds 16-bit PCM WAV args preserving source sample rate and channels", () => {
    const args = buildConversionArgs({
      inputPath: "/in/input.mp4",
      outputPath: "/out.wav",
      format: "wav",
    });
    expect(args).toContain("pcm_s16le");
    expect(args).not.toContain("-ar");
    expect(args).not.toContain("-ac");
    expect(args).not.toContain("-b:a");
    expect(outputMimeType("wav")).toBe("audio/wav");
  });
});

describe("parseFfprobeJson", () => {
  it("extracts audio stream details and tags", () => {
    const raw = `warning prefix\n${JSON.stringify({
      streams: [
        { codec_type: "video", codec_name: "h264" },
        {
          codec_type: "audio",
          codec_name: "mp3",
          sample_rate: "48000",
          channels: 2,
          channel_layout: "stereo",
          bit_rate: "256000",
          duration: "19.0",
        },
      ],
      format: {
        format_name: "mp3",
        duration: "19.0",
        size: "609878",
        tags: { TITLE: "Sample", artist: "Author" },
      },
    })}`;
    const info = parseFfprobeJson(raw, 0);
    expect(info).not.toBeNull();
    expect(info?.hasAudio).toBe(true);
    expect(info?.audioCodec).toBe("mp3");
    expect(info?.sampleRateHz).toBe(48000);
    expect(info?.channels).toBe(2);
    expect(info?.bitrateKbps).toBe(256);
    expect(info?.title).toBe("Sample");
    expect(info?.artist).toBe("Author");
  });

  it("returns null for invalid JSON", () => {
    expect(parseFfprobeJson("not json", 10)).toBeNull();
  });
});
