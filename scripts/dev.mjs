import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const isWin = process.platform === "win32";

function start(name, command, args, cwd) {
  const child = spawn(command, args, {
    cwd,
    stdio: "pipe",
    shell: isWin,
    env: { ...process.env },
  });

  const prefix = `[${name}]`;
  child.stdout.on("data", (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line) process.stdout.write(`${prefix} ${line}\n`);
    }
  });
  child.stderr.on("data", (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line) process.stderr.write(`${prefix} ${line}\n`);
    }
  });
  child.on("exit", (code) => {
    if (code && code !== 0) {
      process.stderr.write(`${prefix} exited with code ${code}\n`);
    }
  });
  return child;
}

const api = start(
  "api",
  "uv",
  [
    "run",
    "--directory",
    "apps/api",
    "uvicorn",
    "app.main:app",
    "--reload",
    "--host",
    "127.0.0.1",
    "--port",
    "8000",
  ],
  repoRoot,
);

const web = start("web", "bun", ["--filter", "@ytwin/web", "dev"], repoRoot);

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of [api, web]) {
    if (!child.killed) {
      if (isWin && child.pid) {
        spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
      } else {
        child.kill("SIGTERM");
      }
    }
  }
  setTimeout(() => process.exit(0), 250);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
api.on("exit", (code) => {
  if (!shuttingDown && code !== 0) shutdown();
});
web.on("exit", (code) => {
  if (!shuttingDown && code !== 0) shutdown();
});
