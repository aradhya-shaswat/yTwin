/**
 * Temporary browser storage helper.
 *
 * Prefers Origin Private File System (OPFS) so streamed YouTube audio can be written
 * incrementally to disk rather than buffered as a single large Uint8Array in JS heap.
 * Falls back cleanly to Blob chunks when OPFS is unavailable (e.g., restricted contexts).
 */

export interface StagedMediaHandle {
  file: File;
  mode: "opfs" | "memory";
  cleanup: () => Promise<void>;
}

const OPFS_DIR_NAME = "ytwin-staging";

function canUseOpfs(): boolean {
  return (
    typeof navigator !== "undefined" &&
    "storage" in navigator &&
    typeof navigator.storage.getDirectory === "function"
  );
}

export async function stageReadableStream(
  stream: ReadableStream<Uint8Array>,
  options: {
    fileName: string;
    mimeType: string;
    totalBytes: number | null;
    maxBytes: number;
    signal?: AbortSignal;
    onProgress?: (loadedBytes: number, totalBytes: number | null, percent: number | null) => void;
  },
): Promise<StagedMediaHandle> {
  const reader = stream.getReader();
  let loaded = 0;

  const report = () => {
    const percent =
      options.totalBytes && options.totalBytes > 0
        ? Math.min(100, Math.round((loaded / options.totalBytes) * 1000) / 10)
        : null;
    options.onProgress?.(loaded, options.totalBytes, percent);
  };

  if (canUseOpfs()) {
    let dirHandle: FileSystemDirectoryHandle;
    const tempName = `${Date.now()}-${Math.random().toString(36).slice(2)}-${options.fileName}`;
    try {
      const root = await navigator.storage.getDirectory();
      dirHandle = await root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });
      const fileHandle = await dirHandle.getFileHandle(tempName, { create: true });
      const writable = await fileHandle.createWritable();
      try {
        while (true) {
          if (options.signal?.aborted) {
            await reader.cancel();
            await writable.abort();
            throw new DOMException("Transfer cancelled.", "AbortError");
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          loaded += value.byteLength;
          if (loaded > options.maxBytes) {
            await reader.cancel();
            await writable.abort();
            throw new Error("Acquired audio exceeded the maximum allowed browser size.");
          }
          await writable.write(value as BufferSource);
          report();
        }
        await writable.close();
      } catch (err) {
        try {
          await dirHandle.removeEntry(tempName);
        } catch {
          // Ignore cleanup errors.
        }
        throw err;
      }

      const rawFile = await fileHandle.getFile();
      const typedFile =
        rawFile.type === options.mimeType
          ? rawFile
          : new File([rawFile], options.fileName, { type: options.mimeType });
      const capturedDir = dirHandle;
      return {
        file: typedFile,
        mode: "opfs",
        cleanup: async () => {
          try {
            await capturedDir.removeEntry(tempName);
          } catch {
            // Entry already deleted.
          }
        },
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      if (err instanceof Error && err.message.includes("exceeded the maximum")) throw err;
      // Only fall back to in-memory Blob chunks if no bytes have been consumed yet.
      if (loaded > 0) throw err;
    }
  }

  const chunks: BlobPart[] = [];
  while (true) {
    if (options.signal?.aborted) {
      await reader.cancel();
      throw new DOMException("Transfer cancelled.", "AbortError");
    }
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    loaded += value.byteLength;
    if (loaded > options.maxBytes) {
      await reader.cancel();
      throw new Error("Acquired audio exceeded the maximum allowed browser size.");
    }
    chunks.push(value.slice());
    report();
  }

  const file = new File(chunks, options.fileName, { type: options.mimeType });
  return {
    file,
    mode: "memory",
    cleanup: async () => {
      chunks.length = 0;
    },
  };
}
