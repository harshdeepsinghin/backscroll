/**
 * Timestamp normalisation.
 *
 * Instagram uses epoch seconds almost everywhere and epoch milliseconds in
 * messages. Store UTC ISO strings so the store, SQL and JSON export agree, and
 * render in the user's chosen timezone at the edge.
 */

const MAX_SECONDS = 4_102_444_800; // year 2100
const MAX_MILLIS = MAX_SECONDS * 1000;

export function toUtc(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && Number.isFinite(value)) return fromEpoch(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    if (/^\d+(\.\d+)?$/.test(trimmed)) return fromEpoch(Number(trimmed));
    // ISO-ish or locale-ish dates. Date.parse handles both "2025-03-01T..." and
    // "Mar 01, 2025 10:22:11pm".
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
    return null;
  }
  return null;
}

function fromEpoch(value: number): string | null {
  let ms: number;
  if (value <= 0) return null;
  if (value > MAX_MILLIS) return null;
  if (value > MAX_SECONDS) ms = value;
  else ms = value * 1000;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function isoTimestamp(date: Date): string {
  return date.toISOString();
}

/** "2026-11-27" for grouping; UTC-based and stable across locales. */
export function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

export function yearOf(iso: string): number {
  return Number(iso.slice(0, 4));
}
