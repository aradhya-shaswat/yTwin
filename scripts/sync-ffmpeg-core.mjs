import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const targetDir = path.join(repoRoot, "apps", "web", "public", "ffmpeg");
const coreDir = path.join(repoRoot, "apps", "web", "node_modules", "@ffmpeg", "core");
const corePkgPath = path.join(coreDir, "package.json");

if (!fs.existsSync(corePkgPath)) {
  console.warn("[sync-ffmpeg-core] @ffmpeg/core is not installed yet; skipping copy.");
  process.exit(0);
}

const corePkg = JSON.parse(fs.readFileSync(corePkgPath, "utf8"));
const esmDir = path.join(coreDir, "dist", "esm");

const assets = ["ffmpeg-core.js", "ffmpeg-core.wasm"];
fs.mkdirSync(targetDir, { recursive: true });

for (const name of assets) {
  const src = path.join(esmDir, name);
  const dst = path.join(targetDir, name);
  if (!fs.existsSync(src)) {
    throw new Error(`[sync-ffmpeg-core] Missing expected asset: ${src}`);
  }
  const srcStat = fs.statSync(src);
  if (fs.existsSync(dst) && fs.statSync(dst).size === srcStat.size) {
    continue;
  }
  fs.copyFileSync(src, dst);
}

const manifest = {
  package: "@ffmpeg/core",
  version: corePkg.version,
  license: corePkg.license ?? "GPL-2.0-or-later",
  assets,
};
fs.writeFileSync(path.join(targetDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`[sync-ffmpeg-core] Synced @ffmpeg/core@${corePkg.version} ESM assets to ${targetDir}`);
