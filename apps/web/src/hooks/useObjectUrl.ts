import { useEffect, useState } from "react";

interface UrlEntry {
  blob: Blob;
  url: string;
}

export function useObjectUrl(blob: Blob | null): string | null {
  const [entry, setEntry] = useState<UrlEntry | null>(null);

  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const frame = window.requestAnimationFrame(() => {
      setEntry({ blob, url });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      URL.revokeObjectURL(url);
    };
  }, [blob]);

  return blob && entry?.blob === blob ? entry.url : null;
}
