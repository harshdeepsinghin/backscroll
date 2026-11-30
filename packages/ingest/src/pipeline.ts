import type {
  EntityRow,
  EventRow,
  IdentityRow,
  ImportMeta,
  ImportResult,
  LabelRow,
  MediaRow,
  MessageRow,
  SourceFileRow,
  ThreadRow,
} from "@backscroll/schema";
import type { Adapter, AdapterOutput, ParseContext } from "@backscroll/sdk";
import type { Archive, ArchiveEntry } from "./archive.ts";
import { asArray, parseAndRepair } from "./json.ts";
import { hash64 } from "./ids.ts";
import {
  detectWrapper,
  exportDateFromPath,
  isHtmlPath,
  isJsonPath,
  stripWrapper,
} from "./paths.ts";

export type ImportPhase = "scan" | "read" | "parse" | "done";

export interface ImportProgress {
  phase: ImportPhase;
  file: string | null;
  index: number;
  total: number;
  records: number;
}

export interface RunImportOptions {
  archive: Archive;
  adapters: Adapter[];
  import_id?: string;
  self_name?: string | null;
  self_handle?: string | null;
  onProgress?: (progress: ImportProgress) => void;
  signal?: AbortSignal;
}

/**
 * Import an archive.
 *
 * Contract:
 *  - one adapter failing never fails the import (the file is marked unreadable)
 *  - every adapter-carrying dataset ends up in the coverage report, present or
 *    absent, so the UI can distinguish "no data" from "we didn't look"
 *  - events are deduped by content hash for overlapping multi-export imports
 */
export async function runImport(options: RunImportOptions): Promise<ImportResult> {
  const { archive, adapters, signal } = options;
  const now = new Date().toISOString();

  const allPaths = archive.entries.map((e) => e.path);
  const wrapper = detectWrapper(allPaths);
  const entries: ArchiveEntry[] = archive.entries.map((entry) => ({
    ...entry,
    path: stripWrapper(entry.path, wrapper),
  }));

  const importId = options.import_id ?? `imp_${hash64(entries.map((e) => `${e.path}:${e.size}`).join("|"))}`;
  const baseCtx: Omit<ParseContext, "source_path"> = {
    import_id: importId,
    locale: null,
    self_name: options.self_name ?? null,
    self_handle: options.self_handle ?? null,
  };

  const jsonEntries = entries.filter((e) => isJsonPath(e.path));
  const htmlEntries = entries.filter((e) => isHtmlPath(e.path));

  // Natural sort already applied by the archive; group per adapter preserving it.
  const claims = new Map<string, ArchiveEntry[]>();
  const unsupported: ArchiveEntry[] = [];
  for (const entry of entries) {
    if (!isJsonPath(entry.path) && !isHtmlPath(entry.path)) continue;
    const adapter = adapters.find((a) => a.match(entry.path));
    if (!adapter) {
      if (isHtmlPath(entry.path)) unsupported.push(entry);
      continue;
    }
    const list = claims.get(adapter.id) ?? [];
    list.push(entry);
    claims.set(adapter.id, list);
  }

  // Learn who "you" are before parsing messages, so sent/received is correct.
  if (!baseCtx.self_name || !baseCtx.self_handle) {
    for (const adapter of adapters) {
      if (!adapter.detectIdentity) continue;
      const file = (claims.get(adapter.id) ?? [])[0];
      if (!file || isHtmlPath(file.path)) continue;
      try {
        const identity = adapter.detectIdentity(parseAndRepair(await file.readText(), file.path));
        if (identity) {
          baseCtx.self_name = baseCtx.self_name ?? identity.display_name;
          baseCtx.self_handle = baseCtx.self_handle ?? identity.handle;
          if (baseCtx.self_name && baseCtx.self_handle) break;
        }
      } catch {
        // Identity is a convenience, never a reason to fail an import.
      }
    }
  }

  const sources: SourceFileRow[] = [];
  const events: EventRow[] = [];
  const messages: MessageRow[] = [];
  const threads: ThreadRow[] = [];
  const entities: EntityRow[] = [];
  const identities: IdentityRow[] = [];
  const labels: LabelRow[] = [];
  const media: MediaRow[] = [];

  const pushOutput = (output: AdapterOutput) => {
    if (output.events) events.push(...output.events);
    if (output.messages) messages.push(...output.messages);
    if (output.threads) threads.push(...output.threads);
    if (output.entities) entities.push(...output.entities);
    if (output.identities) identities.push(...output.identities);
    if (output.labels) labels.push(...output.labels);
    if (output.media) media.push(...output.media);
  };

  const total = [...claims.values()].reduce((n, list) => n + list.length, 0);
  let index = 0;

  for (const adapter of adapters) {
    const files = claims.get(adapter.id) ?? [];
    if (files.length === 0) {
      sources.push(absentRow(importId, adapter));
      continue;
    }
    for (const entry of files) {
      index += 1;
      if (signal?.aborted) throw new Error("Import cancelled");
      options.onProgress?.({ phase: "read", file: entry.path, index, total, records: 0 });

      if (isHtmlPath(entry.path)) {
        sources.push({
          import_id: importId,
          path: entry.path,
          dataset: adapter.dataset,
          adapter: adapter.id,
          adapter_version: adapter.version,
          status: "unsupported",
          records: 0,
          error: "HTML export carries a reduced dataset — re-export as JSON for this analysis",
        });
        continue;
      }

      try {
        const text = await entry.readText();
        options.onProgress?.({ phase: "parse", file: entry.path, index, total, records: 0 });
        const raw = parseAndRepair(text, entry.path);
        const output = adapter.parse(raw, { ...baseCtx, source_path: entry.path });
        pushOutput(output);
        sources.push({
          import_id: importId,
          path: entry.path,
          dataset: adapter.dataset,
          adapter: adapter.id,
          adapter_version: adapter.version,
          status: output.records > 0 ? "ok" : "empty",
          records: output.records,
          error: output.notes?.length ? output.notes.join("; ") : null,
        });
      } catch (error) {
        sources.push({
          import_id: importId,
          path: entry.path,
          dataset: adapter.dataset,
          adapter: adapter.id,
          adapter_version: adapter.version,
          status: "unreadable",
          records: 0,
          error: describeError(error),
        });
      }
    }
  }

  for (const entry of unsupported.slice(0, 200)) {
    const adapter = adapters.find((a) => a.match(entry.path));
    sources.push({
      import_id: importId,
      path: entry.path,
      dataset: adapter?.dataset ?? null,
      adapter: adapter?.id ?? null,
      adapter_version: adapter?.version ?? null,
      status: "unsupported",
      records: 0,
      error: "Only JSON exports are analysed for this dataset",
    });
  }

  const uniqueEvents = dedupe(events, (e) => e.event_id);
  uniqueEvents.sort((a, b) => (a.ts_utc ?? "").localeCompare(b.ts_utc ?? ""));

  const timestamps = uniqueEvents.map((e) => e.ts_utc).filter((t): t is string => Boolean(t)).sort();
  const exportDate = wrapper ? exportDateFromPath(wrapper) : null;

  const format: ImportMeta["format"] =
    jsonEntries.length > 0 && htmlEntries.length > 0
      ? "mixed"
      : jsonEntries.length > 0
        ? "json"
        : htmlEntries.length > 0
          ? "html"
          : "unknown";

  const meta: ImportMeta = {
    import_id: importId,
    export_date: exportDate,
    window_start: timestamps[0] ?? null,
    window_end: timestamps[timestamps.length - 1] ?? null,
    format,
    locale: baseCtx.locale,
    file_count: entries.length,
    bytes: archive.bytes,
    imported_at: now,
  };

  options.onProgress?.({ phase: "done", file: null, index: total, total, records: uniqueEvents.length });

  return {
    meta,
    sources,
    events: uniqueEvents,
    entities: dedupe(entities, (e) => e.entity_id),
    identities: dedupe(identities, (i) => i.identity_id),
    messages: dedupe(messages, (m) => m.event_id),
    threads: mergeThreads(threads),
    media: dedupe(media, (m) => m.media_id),
    labels: dedupe(labels, (l) => l.label_id),
  };
}

function absentRow(importId: string, adapter: Adapter): SourceFileRow {
  return {
    import_id: importId,
    path: `${adapter.id}#absent`,
    dataset: adapter.dataset,
    adapter: adapter.id,
    adapter_version: adapter.version,
    status: "absent",
    records: 0,
    error: null,
  };
}

function dedupe<T>(rows: T[], key: (row: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    const k = key(row);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(row);
  }
  return out;
}

/** Split thread files each carry a partial thread row; combine them. */
function mergeThreads(rows: ThreadRow[]): ThreadRow[] {
  const merged = new Map<string, ThreadRow>();
  for (const row of rows) {
    const existing = merged.get(row.thread_id);
    if (!existing) {
      merged.set(row.thread_id, { ...row, participants: [...row.participants] });
      continue;
    }
    existing.message_count += row.message_count;
    existing.is_group = existing.is_group || row.is_group;
    for (const p of row.participants) if (!existing.participants.includes(p)) existing.participants.push(p);
    if (row.first_ts && (!existing.first_ts || row.first_ts < existing.first_ts)) existing.first_ts = row.first_ts;
    if (row.last_ts && (!existing.last_ts || row.last_ts > existing.last_ts)) existing.last_ts = row.last_ts;
  }
  return [...merged.values()];
}

function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.length > 500 ? `${message.slice(0, 500)}…` : message;
}

export { asArray };
