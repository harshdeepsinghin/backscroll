import type { Analysis } from "@backscroll/engine";

/**
 * Narration providers.
 *
 * The assistant may explain findings and answer questions about them, but it is
 * never allowed to compute statistics. Every number it can see comes from a
 * tool call over the already-computed analysis, which is why the prompts below
 * are strict about quoting rather than estimating.
 */

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiStatus {
  ok: boolean;
  detail: string;
}

export interface ChatOptions {
  signal?: AbortSignal;
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
}

export interface AiProvider {
  id: string;
  label: string;
  /** True when the provider needs no network at all. */
  local: boolean;
  endpoint?: string;
  status(): Promise<AiStatus>;
  chat(messages: ChatMessage[], options?: ChatOptions): Promise<string>;
}

export interface ToolResult {
  tool: string;
  data: unknown;
  /** Rows or fields the assistant is allowed to quote. */
  numericFields: string[];
}

/** Runs a whitelisted query. Unknown names throw; there is no SQL injection surface. */
export function callTool(analysis: Analysis, name: string, args: Record<string, unknown> = {}): ToolResult {
  switch (name) {
    case "overview":
      return wrap(name, {
        events: analysis.totals.events,
        active_days: analysis.totals.activeDays,
        span_days: analysis.totals.spanDays,
        messages: analysis.totals.messages,
        threads: analysis.totals.threads,
        posts: analysis.totals.posts,
        window_start: analysis.meta.window_start,
        window_end: analysis.meta.window_end,
      }, ["events", "active_days", "span_days", "messages", "threads", "posts"]);

    case "top_creators": {
      const limit = clampNumber(args["limit"], 1, 50, 10);
      return wrap(
        name,
        analysis.attention.creators.slice(0, limit).map((c) => ({
          name: c.name,
          score: c.score,
          signals: c.total,
          first_seen: c.first,
          last_seen: c.last,
        })),
        ["score", "signals"],
      );
    }

    case "thread_stats": {
      const limit = clampNumber(args["limit"], 1, 50, 10);
      return wrap(
        name,
        analysis.messages.topThreads.slice(0, limit).map((t) => ({
          title: t.title,
          messages: t.messages,
          sent: t.sent,
          received: t.received,
          first: t.first,
          last: t.last,
          median_reply_minutes: t.medianReplyMinutes,
        })),
        ["messages", "sent", "received", "median_reply_minutes"],
      );
    }

    case "topic_trend": {
      const term = typeof args["term"] === "string" ? args["term"].toLowerCase() : "";
      const topic = analysis.interests.inferredTopics.find((t) => t.topic.toLowerCase().includes(term));
      return wrap(name, topic ?? null, ["count", "share"]);
    }

    case "mirror_labels":
      return wrap(
        name,
        {
          labels: analysis.mirror.labels.map((l) => ({
            label: l.label,
            source: l.source,
            supported: l.supported,
            evidence: l.evidence,
          })),
          overlap: analysis.mirror.overlap,
          unexplained: analysis.mirror.unexplainedCount,
        },
        ["overlap", "unexplained"],
      );

    case "ad_exposure":
      return wrap(
        name,
        {
          advertisers: analysis.ads.advertisers,
          ads_viewed: analysis.ads.adsViewed,
          ads_clicked: analysis.ads.adsClicked,
          with_contact: analysis.ads.withContact.slice(0, 20),
          off_meta: analysis.ads.offMeta.slice(0, 20),
        },
        ["advertisers", "ads_viewed", "ads_clicked"],
      );

    case "rhythm":
      return wrap(
        name,
        {
          mean_hour: analysis.rhythm.meanHour,
          peak_hour: analysis.rhythm.peakHour,
          peak_weekday: analysis.rhythm.peakWeekday,
          late_night_share: analysis.rhythm.lateNightShare,
          search_vs_message_shift: analysis.rhythm.searchVsMessageShift,
        },
        ["mean_hour", "peak_hour", "late_night_share", "search_vs_message_shift"],
      );

    case "coverage":
      return wrap(
        name,
        {
          present: analysis.coverage.present,
          absent: analysis.coverage.absent,
          partial: analysis.coverage.partial,
          datasets: analysis.coverage.entries.map((e) => ({
            dataset: e.dataset,
            status: e.status,
            records: e.records,
          })),
        },
        ["present", "absent", "partial", "records"],
      );

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function wrap(tool: string, data: unknown, numericFields: string[]): ToolResult {
  return { tool, data, numericFields };
}

function clampNumber(value: unknown, low: number, high: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(low, Math.min(high, Math.floor(n)));
}

/** A compact context assembled from tools, never from raw message content. */
export function buildContext(analysis: Analysis, question: string): ToolResult[] {
  const q = question.toLowerCase();
  const tools = new Set<string>(["overview"]);
  if (/attention|creator|account|follow|watch|like/.test(q)) tools.add("top_creators");
  if (/message|chat|reply|conversation|talk/.test(q)) tools.add("thread_stats");
  if (/topic|interest|search|link/.test(q)) tools.add("topic_trend");
  if (/meta|algorithm|label|target/.test(q)) tools.add("mirror_labels");
  if (/ad|track|privacy|contact/.test(q)) tools.add("ad_exposure");
  if (/time|hour|night|rhythm|when/.test(q)) tools.add("rhythm");
  if (/missing|export|coverage|data/.test(q)) tools.add("coverage");
  return [...tools].map((tool) => callTool(analysis, tool));
}

export const SYSTEM_PROMPT = `You are the narrator inside BackScroll, a local-first tool that analyses a person's Instagram export.

Rules, in order of importance:
1. Only state numbers that appear in the provided tool results. Never estimate, extrapolate, round from memory, or invent a figure. If a number is not present, say it is not in the available data.
2. Distinguish facts (direct records) from patterns (computed statistics) from inferences (models or heuristics). Use those words when the distinction matters.
3. Describe behaviour, never character. Do not use motive words about people: no "ghosting", "toxic", "fake friend", "narcissist".
4. Do not diagnose mental health, personality, attachment or relationships.
5. Be concise and specific. Two short paragraphs at most unless asked for detail.
6. If the data cannot support the question, say so plainly and name what is missing.
7. Never ask for or repeat message content beyond what is needed to answer.`;

export async function narrate(
  provider: AiProvider,
  analysis: Analysis,
  question: string,
  options: { signal?: AbortSignal } = {},
): Promise<{ answer: string; tools: string[] }> {
  const results = buildContext(analysis, question);
  const context = JSON.stringify(results.map((r) => ({ tool: r.tool, data: r.data })));
  const answer = await provider.chat(
    [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: `Tool results (the only numbers you may use):\n${context}\n\nQuestion: ${question}`,
      },
    ],
    options,
  );
  return { answer, tools: results.map((r) => r.tool) };
}

/** Exactly what would leave the device, for the consent screen. */
export function redactionPreview(analysis: Analysis, question: string): string {
  return JSON.stringify(
    {
      note: "Only aggregate statistics are sent. Message text and other people's names are excluded.",
      question,
      tools: buildContext(analysis, question).map((r) => r.tool),
    },
    null,
    2,
  );
}
