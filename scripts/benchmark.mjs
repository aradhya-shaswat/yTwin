import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const coreDir = path.join(repoRoot, "apps", "web", "node_modules", "@ffmpeg", "core");
const coreJs = path.join(coreDir, "dist", "esm", "ffmpeg-core.js");
const coreWasm = path.join(coreDir, "dist", "esm", "ffmpeg-core.wasm");

const { default: createFFmpegCore } = await import(pathToFileURL(coreJs).href);

const initStart = performance.now();
const core = await createFFmpegCore({ wasmBinary: fs.readFileSync(coreWasm) });
const initMs = Math.round(performance.now() - initStart);
core.setLogger(() => {});

function run(args) {
  try {
    core.exec(...args);
  } catch {
    // Emscripten exit.
  }
  const ret = core.ret;
  core.reset();
  if (ret !== 0) throw new Error(`ffmpeg exited with ${ret}`);
}

function makeToneWavBytes(targetBytes, sampleRate = 44100, channels = 2) {
  const bytesPerFrame = channels * 2;
  const dataBytes = Math.floor((targetBytes - 44) / bytesPerFrame) * bytesPerFrame;
  const buf = new Uint8Array(44 + dataBytes);
  const view = new DataView(buf.buffer);
  buf.set([0x52, 0x49, 0x46, 0x46], 0);
  view.setUint32(4, 36 + dataBytes, true);
  buf.set([0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20], 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerFrame, true);
  view.setUint16(32, bytesPerFrame, true);
  view.setUint16(34, 16, true);
  buf.set([0x64, 0x61, 0x74, 0x61], 36);
  view.setUint32(40, dataBytes, true);

  // Fill with low-cost periodic waveform to avoid zero-only compression bias.
  const samples = new Int16Array(buf.buffer, 44, dataBytes / 2);
  const period = Math.floor(sampleRate / 440);
  for (let i = 0; i < samples.length; i += 2) {
    const val = Math.round(12000 * Math.sin(((i / 2) % period) * ((2 * Math.PI) / period)));
    samples[i] = val;
    samples[i + 1] = val;
  }
  return buf;
}

const scenarios = [
  { label: "10 MB WAV -> MP3 192k", bytes: 10 * 1024 * 1024, format: "mp3", bitrate: 192 },
  { label: "50 MB WAV -> MP3 320k", bytes: 50 * 1024 * 1024, format: "mp3", bitrate: 320 },
  { label: "100 MB WAV -> MP3 128k", bytes: 100 * 1024 * 1024, format: "mp3", bitrate: 128 },
  { label: "10 MB WAV -> WAV PCM", bytes: 10 * 1024 * 1024, format: "wav" },
  {
    label: "10 min (106 MB WAV @ 44.1kHz stereo) -> MP3 192k",
    bytes: 600 * 44100 * 4 + 44,
    format: "mp3",
    bitrate: 192,
  },
];

console.log(`yTwin @ffmpeg/core Node benchmark (engine init: ${initMs} ms)`);
console.log(`Heap at start: ${(process.memoryUsage().rss / 1048576).toFixed(1)} MB RSS`);

for (const s of scenarios) {
  const input = makeToneWavBytes(s.bytes);
  core.FS.writeFile("/bench_in.wav", input);
  const outPath = s.format === "mp3" ? "/bench_out.mp3" : "/bench_out.wav";
  const args =
    s.format === "mp3"
      ? [
          "-y",
          "-i",
          "/bench_in.wav",
          "-vn",
          "-c:a",
          "libmp3lame",
          "-b:a",
          `${s.bitrate}k`,
          "-minrate",
          `${s.bitrate}k`,
          "-maxrate",
          `${s.bitrate}k`,
          "-bufsize",
          `${s.bitrate * 2}k`,
          outPath,
        ]
      : ["-y", "-i", "/bench_in.wav", "-vn", "-c:a", "pcm_s16le", outPath];

  const t0 = performance.now();
  run(args);
  const elapsedMs = Math.round(performance.now() - t0);
  const outSize = core.FS.readFile(outPath).length;
  core.FS.unlink("/bench_in.wav");
  core.FS.unlink(outPath);
  const rssMb = (process.memoryUsage().rss / 1048576).toFixed(1);
  console.log(
    `- ${s.label}: ${elapsedMs} ms | output ${(outSize / 1048576).toFixed(2)} MB | RSS ${rssMb} MB`,
  );
}

// 60-minute Opus/WebM benchmark would exceed a few seconds if synthesized from raw PCM;
// synthesize a compressed 60-min Ogg/Opus or MP3 source (57 MB @ 128k) via lavfi anullsrc/sine?
// Using 10s sine looped via -stream_loop keeps generation fast and measures real decode+encode cost.
{
  const tenSec = makeToneWavBytes(10 * 44100 * 4 + 44);
  core.FS.writeFile("/seg.wav", tenSec);
  const t0 = performance.now();
  run([
    "-y",
    "-stream_loop",
    "359",
    "-i",
    "/seg.wav",
    "-t",
    "3600",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "128k",
    "/60m_in.mp3",
  ]);
  const synthMs = Math.round(performance.now() - t0);
  const inSize = core.FS.readFile("/60m_in.mp3").length;
  core.FS.unlink("/seg.wav");
  core.FS.unlink("/60m_in.mp3");
  console.log(
    `- 60 min (3600s stereo) -> MP3 128k: ${synthMs} ms | output ${(inSize / 1048576).toFixed(2)} MB | RSS ${(process.memoryUsage().rss / 1048576).toFixed(1)} MB`,
  );
}
