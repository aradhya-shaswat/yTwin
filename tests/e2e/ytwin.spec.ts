import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..");
const fixtureMp4 = path.join(repoRoot, "test-fixtures", "generated", "sample.mp4");
const fixtureWebm = path.join(repoRoot, "test-fixtures", "generated", "sample.webm");

test("lazy-loads FFmpeg WASM only on conversion and converts local MP4 to MP3 320 kbps", async ({
  page,
}) => {
  const ffmpegRequests: string[] = [];
  const apiRequests: string[] = [];

  page.on("request", (req) => {
    const url = req.url();
    if (url.includes("/ffmpeg/")) ffmpegRequests.push(url);
    if (url.includes("/api/")) apiRequests.push(url);
  });

  await page.goto("/");
  await expect(page.getByText("yTwin", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Convert media to audio." })).toBeVisible();

  // WASM core must NOT load on initial page view.
  expect(ffmpegRequests).toHaveLength(0);

  await page.getByRole("tab", { name: /Local file/i }).click();
  await page.getByRole("button", { name: "320" }).click();

  const fileInput = page.getByLabel("Choose local media files");
  await fileInput.setInputFiles(fixtureMp4);
  await expect(page.getByText("sample.mp4")).toBeVisible();

  await page.getByRole("button", { name: "Convert to MP3" }).click();

  await expect(page.getByRole("region", { name: "Conversion output" })).toBeVisible({
    timeout: 45_000,
  });
  await expect(page.getByRole("heading", { name: "sample.mp3" })).toBeVisible();
  await expect(page.getByText("320 kbps")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download MP3" })).toBeVisible();

  // Verify WASM loaded strictly from local origin and local file never hit the API.
  expect(ffmpegRequests.length).toBeGreaterThan(0);
  expect(ffmpegRequests.every((u) => u.startsWith("http://127.0.0.1:4173/ffmpeg/"))).toBe(true);
  expect(apiRequests).toHaveLength(0);
});

test("converts multiple queued local files sequentially to WAV", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: /Local file/i }).click();
  await page.getByRole("button", { name: "WAV" }).click();

  const fileInput = page.getByLabel("Choose local media files");
  await fileInput.setInputFiles([fixtureMp4, fixtureWebm]);

  await expect(page.getByText("Queue (2)")).toBeVisible();
  await page.getByRole("button", { name: "Convert 2 files" }).click();

  await expect(page.getByText("Queue complete")).toBeVisible({ timeout: 45_000 });
  await expect(page.getByRole("button", { name: /Download sample\.wav/i }).first()).toBeVisible();
});

test("executes stateless YouTube streaming workflow against mocked API in browser", async ({
  page,
}) => {
  const sampleWebmBytes = fs.readFileSync(fixtureWebm);

  await page.route("**/api/v1/youtube/inspect", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        videoId: "jNQXAC9IVRw",
        canonicalUrl: "https://www.youtube.com/watch?v=jNQXAC9IVRw",
        title: "Fixture Video",
        uploader: "yTwin Tester",
        durationSeconds: 2.5,
        thumbnailUrl: null,
        sourceStatus: "available",
        audio: {
          container: "webm",
          codec: "opus",
          bitrateKbps: 96,
          sampleRateHz: 48000,
          channels: 2,
          estimatedBytes: sampleWebmBytes.length,
        },
        withinLimits: true,
        limitWarning: null,
      }),
    });
  });

  await page.route("**/api/v1/youtube/stream", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "audio/webm",
      headers: {
        "Content-Length": String(sampleWebmBytes.length),
        "X-yTwin-Video-Id": "jNQXAC9IVRw",
        "X-yTwin-Container": "webm",
        "X-yTwin-Codec": "opus",
      },
      body: sampleWebmBytes,
    });
  });

  await page.goto("/");
  await page.getByLabel("Video URL").fill("https://youtu.be/jNQXAC9IVRw");
  await page.getByRole("button", { name: "Inspect" }).click();
  await expect(page.getByRole("heading", { name: "Fixture Video" })).toBeVisible();

  await page.getByRole("button", { name: "Convert to MP3" }).click();
  await expect(page.getByRole("region", { name: "Conversion output" })).toBeVisible({
    timeout: 45_000,
  });
  await expect(page.getByRole("heading", { name: "Fixture Video.mp3" })).toBeVisible();
});
