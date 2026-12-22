import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/App.tsx";

describe("yTwin App UI", () => {
  it("renders wordmark, author and GitHub attribution, source tabs, theme switcher, and hides bitrate when WAV is selected", () => {
    render(<App />);
    expect(screen.getByText("yTwin")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /aradhya\.xyz/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("link", { name: /GitHub/i }).length).toBeGreaterThanOrEqual(2);
    for (const link of screen.getAllByRole("link", { name: /aradhya\.xyz/i })) {
      expect(link).toHaveAttribute("href", "https://aradhya.xyz");
    }
    for (const link of screen.getAllByRole("link", { name: /GitHub/i })) {
      expect(link).toHaveAttribute("href", "https://github.com/aradhya-shaswat/yTwin");
    }

    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(document.documentElement.dataset.theme).toBe("light");

    expect(screen.getByRole("tab", { name: /YouTube URL/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("button", { name: "320" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "WAV" }));
    expect(screen.queryByRole("button", { name: "320" })).not.toBeInTheDocument();
    expect(screen.getByText(/16-bit PCM LE/i)).toBeInTheDocument();
  });

  it("validates YouTube URL locally and reports invalid host", () => {
    render(<App />);
    const input = screen.getByLabelText("Video URL");
    fireEvent.change(input, { target: { value: "https://evil.example/watch?v=jNQXAC9IVRw" } });
    fireEvent.click(screen.getByRole("button", { name: "Inspect" }));
    expect(screen.getAllByText(/Only official YouTube video URLs/i).length).toBeGreaterThanOrEqual(
      1,
    );
    expect(input).toHaveAttribute("aria-invalid", "true");
  });

  it("switches to Local file mode, adds files to queue, and allows removal", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<App />);
    fireEvent.click(screen.getByRole("tab", { name: /Local file/i }));
    const fileInput = screen.getByLabelText("Choose local media files") as HTMLInputElement;
    const f1 = new File([new Uint8Array(1024)], "clip-one.mp4", { type: "video/mp4" });
    const f2 = new File([new Uint8Array(2048)], "clip-two.webm", { type: "audio/webm" });
    fireEvent.change(fileInput, { target: { files: [f1, f2] } });

    expect(screen.getByText("Queue (2)")).toBeInTheDocument();
    expect(screen.getByText("clip-one.mp4")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Convert 2 files" })).toBeEnabled();

    fireEvent.click(screen.getByLabelText("Remove clip-one.mp4"));
    expect(screen.getByText("Queue (1)")).toBeInTheDocument();
    expect(screen.queryByText("clip-one.mp4")).not.toBeInTheDocument();

    // Local file operations must never contact any backend endpoint.
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
