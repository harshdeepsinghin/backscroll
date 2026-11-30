import { isIgnoredPath, normalizePath } from "./paths.ts";

/**
 * Archive access.
 *
 * Entries are opened lazily: only files an adapter actually claims are ever
 * decompressed, so a 2 GB export with 1.9 GB of media stays flat in memory.
 */

export interface ArchiveEntry {
  path: string;
  size: number;
  readText(): Promise<string>;
}

export interface Archive {
  entries: ArchiveEntry[];
  /** Total bytes of all entries, compressed or not depending on source. */
  bytes: number;
  close(): Promise<void>;
}

export interface OpenZipOptions {
  /** Refuse single files larger than this (default 512 MB). */
  maxEntryBytes?: number;
  signal?: AbortSignal;
}

const DEFAULT_MAX_ENTRY_BYTES = 512 * 1024 * 1024;

export async function openZip(blob: Blob, options: OpenZipOptions = {}): Promise<Archive> {
  const { BlobReader, ZipReader, TextWriter } = await import("@zip.js/zip.js");
  const reader = new ZipReader(new BlobReader(blob), { useWebWorkers: true });
  const raw = await reader.getEntries();
  const maxBytes = options.maxEntryBytes ?? DEFAULT_MAX_ENTRY_BYTES;

  const entries: ArchiveEntry[] = [];
  let bytes = 0;
  for (const entry of raw) {
    if (entry.directory) continue;
    const path = normalizePath(entry.filename);
    if (isIgnoredPath(path)) continue;
    bytes += entry.uncompressedSize ?? 0;
    entries.push({
      path,
      size: entry.uncompressedSize ?? 0,
      readText: async () => {
        if (options.signal?.aborted) throw new Error("Import cancelled");
        if ((entry.uncompressedSize ?? 0) > maxBytes) {
          throw new Error(
            `File is ${Math.round((entry.uncompressedSize ?? 0) / 1e6)} MB, above the ${Math.round(
              maxBytes / 1e6,
            )} MB text limit`,
          );
        }
        return entry.getData(new TextWriter());
      },
    });
  }

  entries.sort((a, b) => a.path.localeCompare(b.path, "en", { numeric: true }));

  return {
    entries,
    bytes,
    close: async () => {
      await reader.close();
    },
  };
}

/** In-memory archive for tests and the fixture generator. */
export function memoryArchive(files: Record<string, string>): Archive {
  const entries: ArchiveEntry[] = Object.entries(files).map(([path, text]) => ({
    path: normalizePath(path),
    size: new TextEncoder().encode(text).length,
    readText: async () => text,
  }));
  entries.sort((a, b) => a.path.localeCompare(b.path, "en", { numeric: true }));
  return {
    entries,
    bytes: entries.reduce((sum, e) => sum + e.size, 0),
    close: async () => {},
  };
}
