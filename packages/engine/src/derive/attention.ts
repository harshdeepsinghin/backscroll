import { gini, hhi, jaccard, median, topKShare } from "../stats.ts";
import { countBy, monthOf, share, type DeriveContext } from "./shared.ts";

export type Signal = "view" | "watch" | "like" | "save" | "comment" | "story" | "profile_search";

export interface CreatorAttention {
  name: string;
  score: number;
  counts: Partial<Record<Signal, number>>;
  total: number;
  first: string | null;
  last: string | null;
  peakMonth: string | null;
}

export interface SessionSummary {
  count: number;
  medianMinutes: number | null;
  averageMinutes: number | null;
  longestMinutes: number | null;
  activeDays: number;
}

export interface AttentionSummary {
  creators: CreatorAttention[];
  creatorCount: number;
  totalSignals: number;
  weights: Record<Signal, number>;
  concentration: { gini: number | null; top10Share: number | null; hhi: number | null } | null;
  monthly: Array<{ month: string } & Partial<Record<Signal, number>>>;
  faded: CreatorAttention[];
  sessions: SessionSummary;
  messagesOverlap: number | null;
  topCreatorShare: number | null;
}

const SIGNAL_BY_KIND: Partial<Record<string, Signal>> = {
  view_post: "view",
  watch_video: "watch",
  like_post: "like",
  save_post: "save",
  comment: "comment",
  story_like: "story",
  story_reaction: "story",
  search_profile: "profile_search",
};

export function deriveAttention(ctx: DeriveContext): AttentionSummary {
  const creators = new Map<string, CreatorAttention>();
  const monthly = new Map<string, Partial<Record<Signal, number>>>();
  const monthBuckets = new Map<string, number>();

  for (const event of ctx.events) {
    const signal = SIGNAL_BY_KIND[event.kind];
    if (!signal) continue;
    const name = event.target_label?.trim();
    if (!name) continue;

    const entry = creators.get(name) ?? {
      name,
      score: 0,
      counts: {},
      total: 0,
      first: null,
      last: null,
      peakMonth: null,
    };
    entry.counts[signal] = (entry.counts[signal] ?? 0) + 1;
    entry.total += 1;

    if (event.ts_utc) {
      if (!entry.first || event.ts_utc < entry.first) entry.first = event.ts_utc;
      if (!entry.last || event.ts_utc > entry.last) entry.last = event.ts_utc;
      const month = monthOf(event.ts_utc);
      monthBuckets.set(`${name}|${month}`, (monthBuckets.get(`${name}|${month}`) ?? 0) + 1);
      const bucket = monthly.get(month) ?? {};
      bucket[signal] = (bucket[signal] ?? 0) + 1;
      monthly.set(month, bucket);
    }
    creators.set(name, entry);
  }

  for (const entry of creators.values()) {
    let score = 0;
    for (const [signal, count] of Object.entries(entry.counts) as Array<[Signal, number]>) {
      score += count * ctx.weights[signal];
    }
    entry.score = Math.round(score * 100) / 100;
  }

  // Peak month per creator.
  const bestMonth = new Map<string, { month: string; count: number }>();
  for (const [key, count] of monthBuckets) {
    const [name, month] = key.split("|");
    if (!name || !month) continue;
    const current = bestMonth.get(name);
    if (!current || count > current.count) bestMonth.set(name, { month, count });
  }
  for (const [name, best] of bestMonth) {
    const entry = creators.get(name);
    if (entry) entry.peakMonth = best.month;
  }

  const ranked = [...creators.values()].sort((a, b) => b.score - a.score);
  const scores = ranked.map((c) => c.score);
  const totalSignals = ranked.reduce((n, c) => n + c.total, 0);
  const end = ctx.data.meta.window_end;
  const cutoff = end ? new Date(new Date(end).getTime() - 90 * 86_400_000).toISOString() : null;

  const faded = ranked.filter((c) => c.score >= 3 && cutoff !== null && c.last !== null && c.last < cutoff);

  const threadTitles = new Set(
    [...ctx.threads.values()].filter((t) => !t.is_group).map((t) => t.title),
  );
  const creatorNames = new Set(ranked.map((c) => c.name));

  return {
    creators: ranked,
    creatorCount: ranked.length,
    totalSignals,
    weights: { ...ctx.weights },
    concentration:
      scores.length > 0
        ? { gini: gini(scores), top10Share: topKShare(scores, 10), hhi: hhi(scores) }
        : null,
    monthly: [...monthly.entries()]
      .map(([month, counts]) => ({ month, ...counts }))
      .sort((a, b) => a.month.localeCompare(b.month)),
    faded,
    sessions: sessionise(ctx),
    messagesOverlap: jaccard(threadTitles, creatorNames),
    topCreatorShare: share(ranked[0]?.total ?? 0, totalSignals),
  };
}

/**
 * Recorded activity bursts, not screen time.
 *
 * We can only see gaps between recorded actions. A 20-minute gap may be a break
 * or a conversation that produced no recorded action, so the UI must present
 * this as "bursts" and never as time spent.
 */
function sessionise(ctx: DeriveContext): SessionSummary {
  const times = ctx.events
    .map((e) => e.ts_utc)
    .filter((t): t is string => Boolean(t))
    .map((t) => new Date(t).getTime())
    .sort((a, b) => a - b);

  if (times.length === 0) {
    return { count: 0, medianMinutes: null, averageMinutes: null, longestMinutes: null, activeDays: 0 };
  }

  const gap = ctx.sessionGapMinutes * 60_000;
  const durations: number[] = [];
  const days = new Set<string>();
  let start = times[0] as number;
  let previous = start;

  for (let i = 1; i < times.length; i += 1) {
    const current = times[i] as number;
    if (current - previous > gap) {
      durations.push((previous - start) / 60_000);
      start = current;
    }
    previous = current;
  }
  durations.push((previous - start) / 60_000);

  for (const t of times) days.add(new Date(t).toISOString().slice(0, 10));

  return {
    count: durations.length,
    medianMinutes: median(durations),
    averageMinutes: durations.reduce((a, b) => a + b, 0) / durations.length,
    longestMinutes: Math.max(...durations),
    activeDays: days.size,
  };
}

export function attentionMonthly(ctx: DeriveContext): Array<{ month: string; count: number }> {
  const counts = countBy(
    ctx.events.filter((e) => SIGNAL_BY_KIND[e.kind] !== undefined && e.ts_utc),
    (e) => monthOf(e.ts_utc as string),
  );
  return [...counts.entries()].map(([month, count]) => ({ month, count })).sort((a, b) => a.month.localeCompare(b.month));
}
