import type { EventKind, ImportMeta } from "@backscroll/schema";
import type { ImportResult } from "@backscroll/schema";
import { deriveAds, type AdsSummary } from "./ads.ts";
import { deriveAttention, type AttentionSummary } from "./attention.ts";
import { deriveCoverage, type CoverageSummary } from "./coverage.ts";
import { deriveCreation, type CreationSummary } from "./creation.ts";
import { deriveGraph, type GraphSummary } from "./graph.ts";
import { deriveInterests, type InterestsSummary } from "./interests.ts";
import { deriveMemories, type MemoryItem } from "./memories.ts";
import { deriveMessages, type MessagesSummary } from "./messages.ts";
import { deriveMirror, type MirrorSummary } from "./mirror.ts";
import { deriveRhythm, type RhythmSummary } from "./rhythm.ts";
import { deriveSecurity, type SecuritySummary } from "./security.ts";
import { countBy, makeContext, monthOf, type DeriveOptions } from "./shared.ts";

export interface Totals {
  events: number;
  byKind: Array<{ kind: EventKind; count: number }>;
  byMonth: Array<{ month: string; count: number }>;
  activeDays: number;
  spanDays: number | null;
  firstRecord: string | null;
  lastRecord: string | null;
  undatedEvents: number;
  messages: number;
  threads: number;
  posts: number;
}

export interface LanguageSummary {
  messages: MessagesSummary["languageMix"];
  scripts: MessagesSummary["scriptMix"];
  monthlyNonLatinShare: MessagesSummary["monthlyNonLatinShare"];
  captions: CreationSummary["captionLanguage"];
}

export interface Analysis {
  meta: ImportMeta;
  totals: Totals;
  coverage: CoverageSummary;
  graph: GraphSummary;
  attention: AttentionSummary;
  messages: MessagesSummary;
  interests: InterestsSummary;
  mirror: MirrorSummary;
  ads: AdsSummary;
  security: SecuritySummary;
  rhythm: RhythmSummary;
  creation: CreationSummary;
  language: LanguageSummary;
  memories: MemoryItem[];
}

export function analyse(data: ImportResult, options: DeriveOptions = {}): Analysis {
  const ctx = makeContext(data, options);

  const coverage = deriveCoverage(ctx);
  const attention = deriveAttention(ctx);
  const graph = deriveGraph(ctx);
  const messages = deriveMessages(ctx);
  const interests = deriveInterests(ctx);
  const mirror = deriveMirror(ctx, interests);
  const ads = deriveAds(ctx);
  const rhythm = deriveRhythm(ctx);
  const security = deriveSecurity(ctx, rhythm.meanHour);
  const creation = deriveCreation(ctx, interests);
  const memories = deriveMemories(ctx, messages, { today: new Date().toISOString().slice(0, 10) });

  return {
    meta: data.meta,
    totals: deriveTotals(ctx),
    coverage,
    graph,
    attention,
    messages,
    interests,
    mirror,
    ads,
    security,
    rhythm,
    creation,
    language: {
      messages: messages.languageMix,
      scripts: messages.scriptMix,
      monthlyNonLatinShare: messages.monthlyNonLatinShare,
      captions: creation.captionLanguage,
    },
    memories,
  };
}

function deriveTotals(ctx: ReturnType<typeof makeContext>): Totals {
  const dated = ctx.events.filter((e) => e.ts_utc);
  const byKind = [...countBy(ctx.events, (e) => e.kind).entries()]
    .map(([kind, count]) => ({ kind: kind as EventKind, count }))
    .sort((a, b) => b.count - a.count);
  const byMonth = [...countBy(dated, (e) => monthOf(e.ts_utc as string)).entries()]
    .map(([month, count]) => ({ month, count }))
    .sort((a, b) => a.month.localeCompare(b.month));

  const start = ctx.data.meta.window_start;
  const end = ctx.data.meta.window_end;
  const spanDays =
    start && end ? Math.round((new Date(end).getTime() - new Date(start).getTime()) / 86_400_000) + 1 : null;

  return {
    events: ctx.events.length,
    byKind,
    byMonth,
    activeDays: new Set(dated.map((e) => e.ts_utc?.slice(0, 10))).size,
    spanDays,
    firstRecord: start,
    lastRecord: end,
    undatedEvents: ctx.events.length - dated.length,
    messages: ctx.data.messages.length,
    threads: ctx.data.threads.length,
    posts: ctx.data.events.filter((e) => e.kind === "post").length,
  };
}

export * from "./shared.ts";
export * from "./coverage.ts";
export * from "./attention.ts";
export * from "./graph.ts";
export * from "./messages.ts";
export * from "./interests.ts";
export * from "./mirror.ts";
export * from "./ads.ts";
export * from "./security.ts";
export * from "./rhythm.ts";
export * from "./creation.ts";
export * from "./memories.ts";
export type { AdsSummary, AttentionSummary, CoverageSummary, CreationSummary, GraphSummary, InterestsSummary, MemoryItem, MessagesSummary, MirrorSummary, RhythmSummary, SecuritySummary };
