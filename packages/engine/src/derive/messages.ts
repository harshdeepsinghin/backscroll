import type { MessageRow, ThreadRow } from "@backscroll/schema";
import { distinctiveTerms, median, type LogOddsTerm } from "../stats.ts";
import { termCounts, tokenize, typeTokenRatio, capsRatio, emojiCount, isQuestion } from "../text.ts";
import { countBy, monthOf, share, type DeriveContext } from "./shared.ts";

export interface StyleStats {
  messages: number;
  averageChars: number | null;
  averageWords: number | null;
  questionRate: number | null;
  exclamationRate: number | null;
  emojiPerMessage: number | null;
  capsRate: number | null;
  linkShare: number | null;
  voiceShare: number | null;
  typeTokenRatio: number | null;
}

export interface ThreadStats {
  thread_id: string;
  title: string;
  is_group: boolean;
  messages: number;
  sent: number;
  received: number;
  unknownSender: number;
  first: string | null;
  last: string | null;
  activeDays: number;
  balance: number | null;
  medianReplyMinutes: number | null;
  initiations: number;
  doubleTexts: number;
  sharesSent: number;
  sharesReceived: number;
  monthly: Array<{ month: string; sent: number; received: number }>;
  distinctive: LogOddsTerm[];
}

export interface MessagesSummary {
  threadCount: number;
  groupCount: number;
  messageCount: number;
  textMessageCount: number;
  sent: number;
  received: number;
  unknownSender: number;
  medianReplyMinutes: number | null;
  replyBuckets: Array<{ label: string; count: number }>;
  initiationShare: number | null;
  initiations: number;
  doubleTextRate: number | null;
  topThreads: ThreadStats[];
  threads: ThreadStats[];
  monthly: Array<{ month: string; sent: number; received: number }>;
  shares: {
    sent: number;
    received: number;
    topCounterparts: Array<{ title: string; sent: number; received: number }>;
  };
  style: StyleStats;
  styleByYear: Array<{ year: number } & StyleStats>;
  styleByThread: Array<{
    title: string;
    messages: number;
    averageChars: number | null;
    questionRate: number | null;
    emojiPerMessage: number | null;
    relativeLength: number | null;
  }>;
  languageMix: Array<{ lang: string; count: number; share: number }>;
  scriptMix: Array<{ script: string; count: number; share: number }>;
  monthlyNonLatinShare: Array<{ month: string; share: number | null; messages: number }>;
  busiestDay: { day: string; count: number } | null;
}

interface HydratedMessage {
  row: MessageRow;
  ts: string | null;
}

export function deriveMessages(ctx: DeriveContext): MessagesSummary {
  const byThread = new Map<string, HydratedMessage[]>();

  for (const message of ctx.data.messages) {
    const event = ctx.eventById.get(message.event_id);
    const ts = event?.ts_utc ?? null;
    const list = byThread.get(message.thread_id) ?? [];
    list.push({ row: message, ts });
    byThread.set(message.thread_id, list);
  }

  const allMessages = [...byThread.values()].flat();
  const sent = allMessages.filter((m) => m.row.is_self).length;
  const received = allMessages.filter((m) => !m.row.is_self).length;

  const replyMinutes: number[] = [];
  const threadStats: ThreadStats[] = [];
  const selfTextsAll: string[] = [];
  const selfTokensAll = new Map<string, number>();
  let totalSelfTokens = 0;
  let initiations = 0;
  let selfInitiations = 0;
  let doubleTexts = 0;
  let sharesSent = 0;
  let sharesReceived = 0;
  const shareCounterparts = new Map<string, { sent: number; received: number }>();
  const dayCounts = new Map<string, number>();
  const monthly = new Map<string, { sent: number; received: number }>();
  const languageCounts = new Map<string, number>();
  const scriptCounts = new Map<string, number>();
  const monthlyScript = new Map<string, { nonLatin: number; total: number }>();
  const threadTokens = new Map<string, { counts: Map<string, number>; total: number }>();

  for (const [threadId, list] of byThread) {
    const thread = ctx.threads.get(threadId);
    const sorted = list
      .filter((m) => m.ts !== null)
      .sort((a, b) => (a.ts as string).localeCompare(b.ts as string));

    const threadSent = sorted.filter((m) => m.row.is_self).length;
    const threadReceived = sorted.filter((m) => !m.row.is_self).length;
    const monthlyThread = new Map<string, { sent: number; received: number }>();
    const threadSelfTexts: string[] = [];
    const threadSelfTokens = new Map<string, number>();
    let threadSelfTokenTotal = 0;
    let threadInitiations = 0;
    let threadDoubleTexts = 0;
    const days = new Set<string>();
    let lastTs: number | null = null;
    let lastWasSelf: boolean | null = null;

    sorted.forEach((message, index) => {
      const ts = new Date(message.ts as string).getTime();
      const month = monthOf(message.ts as string);
      const bucket = monthly.get(month) ?? { sent: 0, received: 0 };
      const threadBucket = monthlyThread.get(month) ?? { sent: 0, received: 0 };
      if (message.row.is_self) {
        bucket.sent += 1;
        threadBucket.sent += 1;
      } else {
        bucket.received += 1;
        threadBucket.received += 1;
      }
      monthly.set(month, bucket);
      monthlyThread.set(month, threadBucket);
      days.add((message.ts as string).slice(0, 10));
      dayCounts.set((message.ts as string).slice(0, 10), (dayCounts.get((message.ts as string).slice(0, 10)) ?? 0) + 1);

      if (lastTs !== null) {
        const gapMinutes = (ts - lastTs) / 60_000;
        if (gapMinutes >= ctx.initiationGapHours * 60) {
          threadInitiations += 1;
          if (message.row.is_self) selfInitiations += 1;
        } else if (lastWasSelf !== null && lastWasSelf !== message.row.is_self && gapMinutes <= 7 * 24 * 60) {
          replyMinutes.push(gapMinutes);
        }
        if (lastWasSelf === true && message.row.is_self) threadDoubleTexts += 1;
      } else {
        // The first message in a thread opens the conversation.
        threadInitiations += 1;
        if (message.row.is_self) selfInitiations += 1;
      }
      lastTs = ts;
      lastWasSelf = message.row.is_self;
    });

    initiations += threadInitiations;
    doubleTexts += threadDoubleTexts;

    const selfRows = sorted.filter((m) => m.row.is_self && m.row.text && m.row.text.trim() !== "");
    for (const message of sorted) {
      if (message.row.msg_type === "share") {
        if (message.row.is_self) sharesSent += 1;
        else sharesReceived += 1;
        const title = thread?.title ?? "Unknown";
        const entry = shareCounterparts.get(title) ?? { sent: 0, received: 0 };
        if (message.row.is_self) entry.sent += 1;
        else entry.received += 1;
        shareCounterparts.set(title, entry);
      }
      const text = message.row.text;
      if (text && message.row.is_self) {
        selfTextsAll.push(text);
        threadSelfTexts.push(text);
        for (const token of tokenize(text)) {
          threadSelfTokens.set(token, (threadSelfTokens.get(token) ?? 0) + 1);
          threadSelfTokenTotal += 1;
          selfTokensAll.set(token, (selfTokensAll.get(token) ?? 0) + 1);
          totalSelfTokens += 1;
        }
      }
      if (text !== null) {
        const lang = message.row.lang ?? "und";
        languageCounts.set(lang, (languageCounts.get(lang) ?? 0) + 1);
        const script = message.row.script ?? "latin";
        scriptCounts.set(script, (scriptCounts.get(script) ?? 0) + 1);
        const monthKey = monthOf(message.ts as string);
        const bucket = monthlyScript.get(monthKey) ?? { nonLatin: 0, total: 0 };
        bucket.total += 1;
        if (script !== "latin") bucket.nonLatin += 1;
        monthlyScript.set(monthKey, bucket);
      }
    }

    threadTokens.set(threadId, { counts: threadSelfTokens, total: threadSelfTokenTotal });

    const replyStats = replyLatencies(sorted);
    threadStats.push({
      thread_id: threadId,
      title: thread?.title ?? "Unknown",
      is_group: thread?.is_group ?? false,
      messages: sorted.length,
      sent: threadSent,
      received: threadReceived,
      unknownSender: sorted.filter((m) => !m.row.is_self && m.row.sender_entity === null).length,
      first: sorted[0]?.ts ?? null,
      last: sorted[sorted.length - 1]?.ts ?? null,
      activeDays: days.size,
      balance: share(threadSent, threadSent + threadReceived),
      medianReplyMinutes: replyStats.medianReplyMinutes,
      initiations: threadInitiations,
      doubleTexts: threadDoubleTexts,
      sharesSent: sorted.filter((m) => m.row.msg_type === "share" && m.row.is_self).length,
      sharesReceived: sorted.filter((m) => m.row.msg_type === "share" && !m.row.is_self).length,
      monthly: [...monthlyThread.entries()]
        .map(([month, counts]) => ({ month, ...counts }))
        .sort((a, b) => a.month.localeCompare(b.month)),
      distinctive: [],
    });
    void selfRows;
  }

  // Distinctive vocabulary needs the global totals, so it is a second pass.
  for (const thread of threadStats) {
    const own = threadTokens.get(thread.thread_id);
    if (!own || own.total === 0) continue;
    const other = new Map<string, number>();
    for (const [token, count] of selfTokensAll) {
      const rest = count - (own.counts.get(token) ?? 0);
      if (rest > 0) other.set(token, rest);
    }
    thread.distinctive = distinctiveTerms(
      own.counts,
      own.total,
      other,
      Math.max(1, totalSelfTokens - own.total),
      { limit: 12, minCount: 1 },
    );
  }

  threadStats.sort((a, b) => b.messages - a.messages);
  const totalMessages = allMessages.length;
  const selfStyle = styleOf(selfTextsAll);
  const styleByYear = styleByYearOf(ctx);
  const baselineChars = selfStyle.averageChars;

  const styleByThread = threadStats.slice(0, 10).map((thread) => {
    const hydrated = byThread.get(thread.thread_id) ?? [];
    const texts = hydrated.filter((m) => m.row.is_self && m.row.text).map((m) => m.row.text as string);
    const style = styleOf(texts);
    return {
      title: thread.title,
      messages: thread.messages,
      averageChars: style.averageChars,
      questionRate: style.questionRate,
      emojiPerMessage: style.emojiPerMessage,
      relativeLength:
        baselineChars && style.averageChars !== null ? style.averageChars / baselineChars : null,
    };
  });

  const languageTotal = [...languageCounts.values()].reduce((a, b) => a + b, 0);
  const languageMix = [...languageCounts.entries()]
    .map(([lang, count]) => ({ lang, count, share: share(count, languageTotal) ?? 0 }))
    .sort((a, b) => b.count - a.count);
  const scriptTotal = [...scriptCounts.values()].reduce((a, b) => a + b, 0);
  const scriptMix = [...scriptCounts.entries()]
    .map(([script, count]) => ({ script, count, share: share(count, scriptTotal) ?? 0 }))
    .sort((a, b) => b.count - a.count);

  const busiest = [...dayCounts.entries()].sort((a, b) => b[1] - a[1])[0];

  return {
    threadCount: byThread.size,
    groupCount: ctx.data.threads.filter((t) => t.is_group).length,
    messageCount: totalMessages,
    textMessageCount: allMessages.filter((m) => m.row.text !== null).length,
    sent,
    received,
    unknownSender: allMessages.filter((m) => !m.row.is_self && m.row.sender_entity === null).length,
    medianReplyMinutes: median(replyMinutes),
    replyBuckets: bucketise(replyMinutes),
    initiationShare: share(selfInitiations, initiations),
    initiations,
    doubleTextRate: share(doubleTexts, sent),
    topThreads: threadStats.slice(0, 20),
    threads: threadStats,
    monthly: [...monthly.entries()]
      .map(([month, counts]) => ({ month, ...counts }))
      .sort((a, b) => a.month.localeCompare(b.month)),
    shares: {
      sent: sharesSent,
      received: sharesReceived,
      topCounterparts: [...shareCounterparts.entries()]
        .map(([title, counts]) => ({ title, ...counts }))
        .sort((a, b) => b.sent + b.received - (a.sent + a.received))
        .slice(0, 10),
    },
    style: selfStyle,
    styleByYear,
    styleByThread,
    languageMix,
    scriptMix,
    monthlyNonLatinShare: [...monthlyScript.entries()]
      .map(([month, counts]) => ({
        month,
        messages: counts.total,
        share: share(counts.nonLatin, counts.total),
      }))
      .sort((a, b) => a.month.localeCompare(b.month)),
    busiestDay: busiest ? { day: busiest[0], count: busiest[1] } : null,
  };
}

function replyLatencies(sorted: HydratedMessage[]): { medianReplyMinutes: number | null } {
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const previous = sorted[i - 1];
    const current = sorted[i];
    if (!previous?.ts || !current?.ts) continue;
    if (previous.row.is_self === current.row.is_self) continue;
    const minutes = (new Date(current.ts).getTime() - new Date(previous.ts).getTime()) / 60_000;
    if (minutes >= 0 && minutes <= 7 * 24 * 60) gaps.push(minutes);
  }
  return { medianReplyMinutes: median(gaps) };
}

function bucketise(minutes: number[]): Array<{ label: string; count: number }> {
  const buckets = [
    { label: "under 5 min", max: 5, count: 0 },
    { label: "5–30 min", max: 30, count: 0 },
    { label: "30 min – 2 h", max: 120, count: 0 },
    { label: "2 – 12 h", max: 720, count: 0 },
    { label: "12 h – 7 d", max: 10_080, count: 0 },
  ];
  for (const m of minutes) {
    const bucket = buckets.find((b) => m < b.max);
    if (bucket) bucket.count += 1;
  }
  return buckets.map(({ label, count }) => ({ label, count }));
}

export function styleOf(texts: string[]): StyleStats {
  if (texts.length === 0) {
    return {
      messages: 0,
      averageChars: null,
      averageWords: null,
      questionRate: null,
      exclamationRate: null,
      emojiPerMessage: null,
      capsRate: null,
      linkShare: null,
      voiceShare: null,
      typeTokenRatio: null,
    };
  }
  let chars = 0;
  let words = 0;
  let questions = 0;
  let exclamations = 0;
  let emojis = 0;
  let links = 0;
  let caps = 0;
  const allTokens: string[] = [];

  for (const text of texts) {
    chars += text.length;
    const tokenList = tokenize(text);
    words += text.trim().split(/\s+/).filter(Boolean).length;
    allTokens.push(...tokenList);
    if (isQuestion(text)) questions += 1;
    if (text.includes("!")) exclamations += 1;
    emojis += emojiCount(text);
    if (/https?:\/\//i.test(text)) links += 1;
    caps += capsRatio(text);
  }

  const n = texts.length;
  return {
    messages: n,
    averageChars: chars / n,
    averageWords: words / n,
    questionRate: questions / n,
    exclamationRate: exclamations / n,
    emojiPerMessage: emojis / n,
    capsRate: caps / n,
    linkShare: links / n,
    voiceShare: null,
    typeTokenRatio: typeTokenRatio(allTokens),
  };
}

function styleByYearOf(ctx: DeriveContext): Array<{ year: number } & StyleStats> {
  const byYear = new Map<number, string[]>();
  for (const message of ctx.data.messages) {
    if (!message.is_self || !message.text) continue;
    const event = ctx.eventById.get(message.event_id);
    if (!event?.ts_utc) continue;
    const year = Number(event.ts_utc.slice(0, 4));
    const list = byYear.get(year) ?? [];
    list.push(message.text);
    byYear.set(year, list);
  }
  return [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, texts]) => ({ year, ...styleOf(texts) }));
}

export function threadTitleIndex(ctx: DeriveContext): Map<string, ThreadRow> {
  return ctx.threads;
}

export function countMessagesByThread(messages: MessageRow[]): Map<string, number> {
  return countBy(messages, (m) => m.thread_id);
}
