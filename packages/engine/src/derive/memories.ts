import type { MessagesSummary } from "./messages.ts";
import { dayOf, type DeriveContext } from "./shared.ts";

export interface MemoryItem {
  kind: "first" | "anniversary" | "peak" | "longest";
  title: string;
  detail: string;
  ts: string;
}

/**
 * Firsts, anniversaries and peaks. Facts only: these are records, not
 * interpretations, and they are the most revisit-worthy part of an archive.
 */
export function deriveMemories(
  ctx: DeriveContext,
  messages: MessagesSummary,
  options: { today?: string } = {},
): MemoryItem[] {
  const items: MemoryItem[] = [];
  const today = options.today ?? new Date().toISOString().slice(0, 10);
  const todayMonthDay = today.slice(5);

  const firstOf = (predicate: (kind: string) => boolean, title: string, detail: string) => {
    const event = ctx.events.find((e) => e.ts_utc && predicate(e.kind));
    if (!event?.ts_utc) return;
    items.push({ kind: "first", title, detail, ts: event.ts_utc });
  };

  firstOf((k) => k === "post", "First post", "The earliest post still present in your export.");
  firstOf((k) => k === "like_post", "First like", "The earliest like Meta still records.");
  firstOf((k) => k === "save_post", "First save", "The earliest save Meta still records.");
  firstOf((k) => k.startsWith("search_"), "First search", "The earliest search in your export.");

  const earliest = ctx.events.find((e) => e.ts_utc);
  if (earliest?.ts_utc) {
    items.push({
      kind: "first",
      title: "Earliest record",
      detail: "The oldest timestamp anywhere in your export.",
      ts: earliest.ts_utc,
    });
  }

  for (const thread of messages.topThreads.slice(0, 3)) {
    if (!thread.first) continue;
    items.push({
      kind: "first",
      title: `First message with ${thread.title}`,
      detail: `${thread.messages.toLocaleString()} messages since.`,
      ts: thread.first,
    });
  }

  const longest = messages.topThreads
    .filter((t) => t.first && t.last)
    .sort((a, b) => (b.last as string).localeCompare(a.last as string))[0];
  if (longest?.first && longest.last) {
    const days = Math.round(
      (new Date(longest.last).getTime() - new Date(longest.first).getTime()) / 86_400_000,
    );
    items.push({
      kind: "longest",
      title: `Longest-running conversation: ${longest.title}`,
      detail: `${days.toLocaleString()} days between the first and last message.`,
      ts: longest.first,
    });
  }

  if (messages.busiestDay) {
    items.push({
      kind: "peak",
      title: "Busiest messaging day",
      detail: `${messages.busiestDay.count} messages in one day.`,
      ts: `${messages.busiestDay.day}T00:00:00.000Z`,
    });
  }

  const onThisDay = ctx.events
    .filter((e) => e.ts_utc && e.ts_utc.slice(5, 10) === todayMonthDay)
    .filter((e) => e.kind !== "login" && e.kind !== "other")
    .sort((a, b) => (b.ts_utc as string).localeCompare(a.ts_utc as string))
    .slice(0, 6);

  for (const event of onThisDay) {
    if (!event.ts_utc) continue;
    const year = event.ts_utc.slice(0, 4);
    items.push({
      kind: "anniversary",
      title: describeEvent(event.kind, event.target_label ?? event.text),
      detail: `${year} — on this day.`,
      ts: event.ts_utc,
    });
  }

  return items.sort((a, b) => b.ts.localeCompare(a.ts));
}

function describeEvent(kind: string, subject: string | null): string {
  const noun: Record<string, string> = {
    like_post: "Liked a post",
    save_post: "Saved a post",
    post: "Posted",
    story_post: "Posted a story",
    comment: "Commented",
    story_like: "Liked a story",
    story_reaction: "Reacted to a story",
    follow: "Followed",
    message_sent: "Messaged",
  };
  const base = noun[kind] ?? "Activity";
  return subject ? `${base} — ${subject}` : base;
}

export function dayKeyOf(iso: string): string {
  return dayOf(iso);
}
