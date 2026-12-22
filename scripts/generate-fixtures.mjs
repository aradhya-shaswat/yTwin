import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const outDir = path.join(repoRoot, "test-fixtures", "generated");
fs.mkdirSync(outDir, { recursive: true });

const coreDir = path.join(repoRoot, "apps", "web", "node_modules", "@ffmpeg", "core");
const coreJs = path.join(coreDir, "dist", "esm", "ffmpeg-core.js");
const coreWasm = path.join(coreDir, "dist", "esm", "ffmpeg-core.wasm");

const { default: createFFmpegCore } = await import(pathToFileURL(coreJs).href);
const core = await createFFmpegCore({ wasmBinary: fs.readFileSync(coreWasm) });
core.setLogger(() => {});

function run(args) {
  try {
    core.exec(...args);
  } catch {
    // Emscripten throws on exit().
  }
  const ret = core.ret;
  core.reset();
  if (ret !== 0) {
    throw new Error(`ffmpeg failed (${ret}): ${args.join(" ")}`);
  }
}

function makeSineWav(durationSec, sampleRate, channels, freqHz) {
  const numFrames = Math.floor(durationSec * sampleRate);
  const dataBytes = numFrames * channels * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * channels * 2, 28);
  buf.writeUInt16LE(channels * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < numFrames; i++) {
    const t = i / sampleRate;
    const env = Math.min(1, i / 500, (numFrames - i) / 500);
    const sample = Math.round(env * 0.45 * 32767 * Math.sin(2 * Math.PI * freqHz * t));
    for (let ch = 0; ch < channels; ch++) {
      buf.writeInt16LE(sample, 44 + (i * channels + ch) * 2);
    }
  }
  return buf;
}

const wavBytes = makeSineWav(2.5, 44100, 2, 440);
fs.writeFileSync(path.join(outDir, "sample.wav"), wavBytes);
core.FS.writeFile("/sample.wav", wavBytes);

const targets = [
  ["sample.mp3", ["-y", "-i", "/sample.wav", "-c:a", "libmp3lame", "-b:a", "192k", "/sample.mp3"]],
  ["sample.m4a", ["-y", "-i", "/sample.wav", "-c:a", "aac", "-b:a", "128k", "/sample.m4a"]],
  ["sample.webm", ["-y", "-i", "/sample.wav", "-c:a", "libopus", "-b:a", "96k", "/sample.webm"]],
  [
    "sample.mp4",
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=black:s=160x120:r=10:d=2.5",
      "-i",
      "/sample.wav",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-shortest",
      "/sample.mp4",
    ],
  ],
  ["sample.flac", ["-y", "-i", "/sample.wav", "-c:a", "flac", "/sample.flac"]],
  [
    "silent-video.mp4",
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=gray:s=64x64:r=5:d=1",
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "/silent-video.mp4",
    ],
  ],
];

for (const [name, args] of targets) {
  run(args);
  const out = core.FS.readFile(`/${name}`);
  fs.writeFileSync(path.join(outDir, name), out);
  core.FS.unlink(`/${name}`);
  console.log(`[fixtures] generated ${name} (${out.length} bytes)`);
}

fs.writeFileSync(path.join(outDir, "corrupt.mp4"), Buffer.from("not a valid media file"));
console.log(`[fixtures] generated corrupt.mp4 (22 bytes)`);
