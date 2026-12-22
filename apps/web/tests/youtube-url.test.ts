import { describe, expect, it } from "vitest";
import { validateYouTubeUrl } from "../src/lib/youtube-url.ts";

describe("validateYouTubeUrl", () => {
  it("normalizes supported YouTube URL forms to canonical watch URL", () => {
    const cases = [
      "https://www.youtube.com/watch?v=jNQXAC9IVRw",
      "http://youtube.com/watch?v=jNQXAC9IVRw&t=5s",
      "https://m.youtube.com/watch?v=jNQXAC9IVRw",
      "https://music.youtube.com/watch?v=jNQXAC9IVRw",
      "https://youtu.be/jNQXAC9IVRw?si=xyz",
      "https://www.youtube.com/shorts/jNQXAC9IVRw",
      "https://www.youtube.com/embed/jNQXAC9IVRw",
    ];
    for (const raw of cases) {
      const res = validateYouTubeUrl(raw);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.videoId).toBe("jNQXAC9IVRw");
        expect(res.value.canonicalUrl).toBe("https://www.youtube.com/watch?v=jNQXAC9IVRw");
      }
    }
  });

  it("rejects empty, invalid, non-YouTube, and playlist URLs", () => {
    expect(validateYouTubeUrl("").ok).toBe(false);
    expect(validateYouTubeUrl("/etc/passwd").ok).toBe(false);
    expect(validateYouTubeUrl("ftp://youtube.com/watch?v=jNQXAC9IVRw").ok).toBe(false);
    expect(validateYouTubeUrl("https://evil.example/watch?v=jNQXAC9IVRw").ok).toBe(false);
    expect(validateYouTubeUrl("https://user:pass@youtube.com/watch?v=jNQXAC9IVRw").ok).toBe(false);
    expect(validateYouTubeUrl("https://www.youtube.com/watch?v=bad").ok).toBe(false);
    expect(validateYouTubeUrl("https://www.youtube.com/playlist?list=PL123").ok).toBe(false);
    expect(validateYouTubeUrl("https://youtu.be/jNQXAC9IVRw/extra").ok).toBe(false);
  });
});
