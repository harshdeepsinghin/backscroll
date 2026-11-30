import type { DatasetId, Direction, EventKind, EventRow } from "@backscroll/schema";

/**
 * Stable, dependency-free hashing.
 *
 * Event ids must be identical across re-imports of overlapping exports, so the
 * id is derived from content (kind, target, timestamp, dataset) instead of a
 * counter. Two FNV-1a passes with different offsets give a 64-bit id, which is
 * plenty for personal-scale archives.
 */
export function hash64(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0xc2b2ae3d;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

export function normalizeName(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function entityId(kind: "person" | "brand" | "group" | "self" | "unknown", name: string): string {
  const norm = normalizeName(name);
  return `${kind[0]}_${hash64(`${kind}:${norm}`)}`;
}

export function selfEntityId(): string {
  return "self";
}

export function mediaIdForPath(importId: string, path: string): string {
  return `m_${hash64(`${importId}:${path}`)}`;
}

export interface EventInput {
  import_id: string;
  kind: EventKind;
  direction?: Direction;
  ts_utc: string | null;
  actor_entity?: string | null;
  target_entity?: string | null;
  target_label?: string | null;
  url?: string | null;
  text?: string | null;
  dataset: DatasetId;
  source_path: string;
  source_pointer?: string | null;
  payload?: Record<string, unknown> | null;
}

export function makeEvent(input: EventInput): EventRow {
  // Deliberately excludes source_pointer: the same like appears at a different
  // array index in every export, and overlapping imports must dedupe.
  const signature = [
    input.kind,
    input.direction ?? "out",
    input.ts_utc ?? "",
    input.target_entity ?? input.target_label ?? "",
    input.url ?? "",
    input.text ?? "",
    input.dataset,
  ].join("|");
  return {
    event_id: `e_${hash64(signature)}`,
    import_id: input.import_id,
    kind: input.kind,
    direction: input.direction ?? "out",
    ts_utc: input.ts_utc,
    actor_entity: input.actor_entity ?? null,
    target_entity: input.target_entity ?? null,
    target_label: input.target_label ?? null,
    url: input.url ?? null,
    text: input.text ?? null,
    dataset: input.dataset,
    source_path: input.source_path,
    source_pointer: input.source_pointer ?? null,
    payload: input.payload ?? null,
  };
}

/** Only http(s) URLs are ever passed through to the UI or exports. */
export function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function domainOf(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}
