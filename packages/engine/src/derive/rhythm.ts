import { circularHour } from "../stats.ts";
import { localParts, type DeriveContext } from "./shared.ts";

export interface RhythmSummary {
  cells: Array<{ weekday: number; hour: number; count: number }>;
  total: number;
  peakWeekday: number | null;
  peakHour: number | null;
  lateNightShare: number | null;
  meanHour: number | null;
  hourVariance: number | null;
  weekdayTotals: number[];
  hourTotals: number[];
  byKind: Array<{ kind: string; cells: Array<{ weekday: number; hour: number; count: number }> }>;
  yearlyMeanHour: Array<{ year: number; meanHour: number | null; variance: number | null }>;
  /** Difference in hours between search activity and messaging. */
  searchVsMessageShift: number | null;
}

const WEEKDAYS = 7;
const HOURS = 24;

function emptyGrid(): number[] {
  return new Array<number>(WEEKDAYS * HOURS).fill(0);
}

export function deriveRhythm(ctx: DeriveContext): RhythmSummary {
  const grid = emptyGrid();
  const hourTotals = new Array<number>(HOURS).fill(0);
  const weekdayTotals = new Array<number>(WEEKDAYS).fill(0);
  const hours: number[] = [];
  const byKindGrids = new Map<string, number[]>();
  const yearlyHours = new Map<number, number[]>();

  for (const event of ctx.events) {
    if (!event.ts_utc) continue;
    const parts = localParts(event.ts_utc, ctx.offsetMinutes);
    const index = parts.weekday * HOURS + parts.hour;
    grid[index] = (grid[index] ?? 0) + 1;
    hourTotals[parts.hour] = (hourTotals[parts.hour] ?? 0) + 1;
    weekdayTotals[parts.weekday] = (weekdayTotals[parts.weekday] ?? 0) + 1;
    hours.push(parts.hour);

    if (!yearlyHours.has(parts.year)) yearlyHours.set(parts.year, []);
    yearlyHours.get(parts.year)?.push(parts.hour);

    const kindKey = kindGroup(event.kind);
    if (kindKey) {
      const kg = byKindGrids.get(kindKey) ?? emptyGrid();
      kg[index] = (kg[index] ?? 0) + 1;
      byKindGrids.set(kindKey, kg);
    }
  }

  const cells = grid.map((count, i) => ({
    weekday: Math.floor(i / HOURS),
    hour: i % HOURS,
    count,
  }));

  const lateNight = hours.filter((h) => h < 6).length;
  const circular = circularHour(hours);

  const searchHours = hoursForKinds(ctx, ["search_keyword", "search_profile", "search_hashtag"]);
  const messageHours = hoursForKinds(ctx, ["message_sent", "message_received"]);
  const searchMean = circularHour(searchHours).meanHour;
  const messageMean = circularHour(messageHours).meanHour;

  const yearlyMeanHour = [...yearlyHours.entries()]
    .map(([year, values]) => {
      const c = circularHour(values);
      return { year, meanHour: c.meanHour, variance: c.variance };
    })
    .sort((a, b) => a.year - b.year);

  return {
    cells,
    total: hours.length,
    peakWeekday: argmax(weekdayTotals),
    peakHour: argmax(hourTotals),
    lateNightShare: hours.length === 0 ? null : lateNight / hours.length,
    meanHour: circular.meanHour,
    hourVariance: circular.variance,
    weekdayTotals,
    hourTotals,
    byKind: [...byKindGrids.entries()]
      .sort((a, b) => sumGrid(b[1]) - sumGrid(a[1]))
      .slice(0, 6)
      .map(([kind, g]) => ({
        kind,
        cells: g.map((count, i) => ({ weekday: Math.floor(i / HOURS), hour: i % HOURS, count })),
      })),
    yearlyMeanHour,
    searchVsMessageShift:
      searchMean !== null && messageMean !== null ? circularDifference(searchMean, messageMean) : null,
  };
}

function hoursForKinds(ctx: DeriveContext, kinds: string[]): number[] {
  const wanted = new Set(kinds);
  const out: number[] = [];
  for (const event of ctx.events) {
    if (!event.ts_utc || !wanted.has(event.kind)) continue;
    out.push(localParts(event.ts_utc, ctx.offsetMinutes).hour);
  }
  return out;
}

function kindGroup(kind: string): string | null {
  if (kind.startsWith("message_")) return "messages";
  if (kind.startsWith("search_")) return "searches";
  if (kind === "like_post" || kind === "save_post" || kind === "view_post" || kind === "watch_video")
    return "consumption";
  if (kind === "post" || kind === "story_post") return "creation";
  return null;
}

/** Shortest signed distance between two clock hours, in (-12, 12]. */
function circularDifference(a: number, b: number): number {
  let diff = a - b;
  while (diff > 12) diff -= 24;
  while (diff <= -12) diff += 24;
  return Math.round(diff * 100) / 100;
}

function argmax(values: number[]): number | null {
  let best = -1;
  let bestValue = 0;
  values.forEach((v, i) => {
    if (v > bestValue) {
      bestValue = v;
      best = i;
    }
  });
  return best >= 0 ? best : null;
}

function sumGrid(values: number[]): number {
  let total = 0;
  for (const v of values) total += v;
  return total;
}
