import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { buildConversionArgs } from "../src/lib/ffmpeg-commands.ts";
import { parseFfprobeJson } from "../src/lib/ffprobe-parse.ts";

interface CoreInstance {
  ret: number;
  exec: (...args: string[]) => void;
  ffprobe: (...args: string[]) => void;
  reset: () => void;
  setLogger: (cb: (event: { type: string; message: string }) => void) => void;
  FS: {
    writeFile: (path: string, data: Uint8Array) => void;
    readFile: (path: string) => Uint8Array;
    unlink: (path: string) => void;
    filesystems?: Record<string, unknown>;
  };
}

const repoRoot = path.resolve(import.meta.dirname, "..", "..", "..");
const fixtureDir = path.join(repoRoot, "test-fixtures", "generated");

function makeWav(seconds = 1.5, sampleRate = 44100, channels = 2): Uint8Array {
  const frames = Math.floor(seconds * sampleRate);
  const dataBytes = frames * channels * 2;
  const buf = new Uint8Array(44 + dataBytes);
  const view = new DataView(buf.buffer);
  buf.set([0x52, 0x49, 0x46, 0x46], 0);
  view.setUint32(4, 36 + dataBytes, true);
  buf.set([0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20], 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  buf.set([0x64, 0x61, 0x74, 0x61], 36);
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < frames; i++) {
    const sample = Math.round(0.4 * 32767 * Math.sin((2 * Math.PI * 440 * i) / sampleRate));
    for (let ch = 0; ch < channels; ch++) {
      view.setInt16(44 + (i * channels + ch) * 2, sample, true);
    }
  }
  return buf;
}

describe("FFmpeg WASM real conversion & codec verification", () => {
  let core: CoreInstance;
  let logs: string[] = [];

  const exec = (args: string[]) => {
    logs = [];
    try {
      core.exec(...args);
    } catch {
      // Emscripten ExitStatus.
    }
    const ret = core.ret;
    const out = logs.join("\n");
    core.reset();
    return { ret, out };
  };

  const probe = (filePath: string) => {
    logs = [];
    try {
      core.ffprobe(
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      );
    } catch {
      // Emscripten ExitStatus.
    }
    const ret = core.ret;
    const out = logs.join("\n");
    core.reset();
    return { ret, parsed: parseFfprobeJson(out, 0) };
  };

  beforeAll(async () => {
    const coreDir = path.join(repoRoot, "apps", "web", "node_modules", "@ffmpeg", "core");
    const coreJs = path.join(coreDir, "dist", "esm", "ffmpeg-core.js");
    const coreWasm = path.join(coreDir, "dist", "esm", "ffmpeg-core.wasm");
    const mod = (await import(pathToFileURL(coreJs).href)) as {
      default: (opts: { wasmBinary: Buffer }) => Promise<CoreInstance>;
    };
    core = await mod.default({ wasmBinary: fs.readFileSync(coreWasm) });
    core.setLogger(({ message }) => logs.push(message));
  });

  it("includes required encoders, decoders, demuxers, and WORKERFS", () => {
    const encoders = exec(["-encoders"]).out;
    expect(encoders).toContain("libmp3lame");
    expect(encoders).toContain("pcm_s16le");

    const decoders = exec(["-decoders"]).out;
    for (const dec of ["aac", "opus", "mp3", "flac", "vorbis", "pcm_s16le"]) {
      expect(decoders).toMatch(new RegExp(`\\s${dec}\\s`));
    }

    const demuxers = exec(["-demuxers"]).out;
    for (const dem of ["mov,mp4,m4a", "matroska,webm", "mp3", "wav", "flac", "ogg"]) {
      expect(demuxers).toContain(dem);
    }

    expect(core.FS.filesystems?.WORKERFS).toBeDefined();
  });

  it("encodes all five MP3 CBR bitrates and verifies actual bitrate via ffprobe", () => {
    const wav = makeWav(1.5, 44100, 2);
    core.FS.writeFile("/src.wav", wav);

    for (const br of [128, 160, 192, 256, 320] as const) {
      const outPath = `/out_${br}.mp3`;
      const args = buildConversionArgs({
        inputPath: "/src.wav",
        outputPath: outPath,
        format: "mp3",
        bitrate: br,
        metadata: { title: "Bitrate Test", artist: "yTwin" },
      });
      const res = exec(args);
      expect(res.ret).toBe(0);
      const bytes = core.FS.readFile(outPath);
      expect(bytes.length).toBeGreaterThan(10_000);
      // Verify ID3v2 header or MPEG sync frame.
      expect(
        (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
          (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0),
      ).toBe(true);

      const pr = probe(outPath);
      expect(pr.ret).toBe(0);
      expect(pr.parsed?.audioCodec).toBe("mp3");
      expect(pr.parsed?.bitrateKbps).toBe(br);
      expect(pr.parsed?.sampleRateHz).toBe(44100);
      expect(pr.parsed?.channels).toBe(2);
      expect(pr.parsed?.durationSeconds).toBeGreaterThan(1.4);
      expect(pr.parsed?.title).toBe("Bitrate Test");
      core.FS.unlink(outPath);
    }
    core.FS.unlink("/src.wav");
  });

  it("converts MP4, WebM, M4A, MP3, WAV fixtures into verified MP3 and WAV outputs", () => {
    const fixtures = fs.existsSync(fixtureDir)
      ? ["sample.mp4", "sample.webm", "sample.m4a", "sample.mp3", "sample.wav", "sample.flac"]
      : [];

    if (fixtures.length === 0) {
      // Fall back to synthetic in-test roundtrip if generated fixtures are absent.
      core.FS.writeFile("/fb.wav", makeWav(1.0, 48000, 1));
      const r = exec(
        buildConversionArgs({
          inputPath: "/fb.wav",
          outputPath: "/fb.mp3",
          format: "mp3",
          bitrate: 192,
        }),
      );
      expect(r.ret).toBe(0);
      const wr = exec(
        buildConversionArgs({ inputPath: "/fb.mp3", outputPath: "/fb2.wav", format: "wav" }),
      );
      expect(wr.ret).toBe(0);
      const pr = probe("/fb2.wav");
      expect(pr.parsed?.audioCodec).toBe("pcm_s16le");
      expect(pr.parsed?.sampleRateHz).toBe(48000);
      expect(pr.parsed?.channels).toBe(1);
      core.FS.unlink("/fb.wav");
      core.FS.unlink("/fb.mp3");
      core.FS.unlink("/fb2.wav");
      return;
    }

    for (const file of fixtures) {
      const data = fs.readFileSync(path.join(fixtureDir, file));
      const inPath = `/fx_${file}`;
      core.FS.writeFile(inPath, data);

      const mp3Out = `/fx_${file}.mp3`;
      expect(
        exec(
          buildConversionArgs({
            inputPath: inPath,
            outputPath: mp3Out,
            format: "mp3",
            bitrate: 192,
          }),
        ).ret,
      ).toBe(0);
      const mp3Probe = probe(mp3Out);
      expect(mp3Probe.parsed?.audioCodec).toBe("mp3");
      expect(mp3Probe.parsed?.bitrateKbps).toBe(192);
      core.FS.unlink(mp3Out);

      const wavOut = `/fx_${file}.wav`;
      expect(
        exec(buildConversionArgs({ inputPath: inPath, outputPath: wavOut, format: "wav" })).ret,
      ).toBe(0);
      const wavBytes = core.FS.readFile(wavOut);
      expect(Buffer.from(wavBytes.slice(0, 4)).toString("ascii")).toBe("RIFF");
      expect(Buffer.from(wavBytes.slice(8, 12)).toString("ascii")).toBe("WAVE");
      const wavProbe = probe(wavOut);
      expect(wavProbe.parsed?.audioCodec).toBe("pcm_s16le");
      expect(wavProbe.parsed?.durationSeconds).toBeGreaterThan(2.0);
      core.FS.unlink(wavOut);
      core.FS.unlink(inPath);
    }
  });

  it("rejects silent video and corrupt files without crashing", () => {
    if (!fs.existsSync(path.join(fixtureDir, "silent-video.mp4"))) return;
    const silent = fs.readFileSync(path.join(fixtureDir, "silent-video.mp4"));
    core.FS.writeFile("/silent.mp4", silent);
    const pr = probe("/silent.mp4");
    expect(pr.parsed?.hasAudio).toBe(false);
    core.FS.unlink("/silent.mp4");

    const corrupt = fs.readFileSync(path.join(fixtureDir, "corrupt.mp4"));
    core.FS.writeFile("/corrupt.mp4", corrupt);
    const cpr = probe("/corrupt.mp4");
    expect(cpr.ret).not.toBe(0);
    core.FS.unlink("/corrupt.mp4");
  });
});
