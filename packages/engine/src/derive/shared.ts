import type { EventRow, ImportResult, ThreadRow } from "@backscroll/schema";

export interface DeriveOptions {
  /** Minutes east of UTC, for rhythm and weekday rendering. */
  timezone_offset_minutes?: number;
  /** Weights for the attention score. */
  weights?: Partial<AttentionWeights>;
  /** Gap that separates two recorded activity bursts. */
  session_gap_minutes?: number;
  /** Gap after which a message counts as starting a new conversation. */
  initiation_gap_hours?: number;
}

export interface AttentionWeights {
  view: number;
  watch: number;
  like: number;
  save: number;
  comment: number;
  story: number;
  profile_search: number;
}

export const DEFAULT_WEIGHTS: AttentionWeights = {
  view: 0.5,
  watch: 0.5,
  like: 1,
  save: 2,
  comment: 3,
  story: 1,
  profile_search: 1.5,
};

export interface DeriveContext {
  data: ImportResult;
  events: EventRow[];
  eventById: Map<string, EventRow>;
  threads: Map<string, ThreadRow>;
  offsetMinutes: number;
  weights: AttentionWeights;
  sessionGapMinutes: number;
  initiationGapHours: number;
}

export function makeContext(data: ImportResult, options: DeriveOptions = {}): DeriveContext {
  const eventById = new Map<string, EventRow>();
  for (const event of data.events) eventById.set(event.event_id, event);
  return {
    data,
    events: data.events,
    eventById,
    threads: new Map(data.threads.map((t) => [t.thread_id, t])),
    offsetMinutes: options.timezone_offset_minutes ?? 0,
    weights: { ...DEFAULT_WEIGHTS, ...options.weights },
    sessionGapMinutes: options.session_gap_minutes ?? 10,
    initiationGapHours: options.initiation_gap_hours ?? 6,
  };
}

export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

export function dayOf(iso: string): string {
  return iso.slice(0, 10);
}

export function yearOf(iso: string): number {
  return Number(iso.slice(0, 4));
}

/** Local wall-clock parts for rhythm analysis. */
export function localParts(
  iso: string,
  offsetMinutes: number,
): { hour: number; weekday: number; year: number; month: number; day: number } {
  const date = new Date(new Date(iso).getTime() + offsetMinutes * 60_000);
  return {
    hour: date.getUTCHours(),
    weekday: date.getUTCDay(),
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

export function sortByTs<T extends { ts_utc: string | null }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.ts_utc ?? "").localeCompare(b.ts_utc ?? ""));
}

export function countBy<T>(rows: T[], key: (row: T) => string | null | undefined): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    const k = key(row);
    if (k === null || k === undefined || k === "") continue;
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  return map;
}

export function monthsBetween(start: string, end: string): string[] {
  if (!start || !end) return [];
  const out: string[] = [];
  const cursor = new Date(`${monthOf(start)}-01T00:00:00.000Z`);
  const last = new Date(`${monthOf(end)}-01T00:00:00.000Z`);
  let guard = 0;
  while (cursor <= last && guard < 600) {
    out.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    guard += 1;
  }
  return out;
}

export function share(numerator: number, denominator: number): number | null {
  if (denominator === 0) return null;
  return numerator / denominator;
}

export function round(value: number | null, digits = 2): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function withEnd(data: ImportResult): string {
  return data.meta.window_end ?? new Date().toISOString();
}
