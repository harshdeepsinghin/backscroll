import { domainOf } from "@backscroll/ingest";
import type { EventRow } from "@backscroll/schema";
import { categoriseDomain } from "../taxonomy.ts";
import { normaliseQuery, tokenize, termCounts } from "../text.ts";
import { monthOf, share, type DeriveContext } from "./shared.ts";

export interface TopicSignal {
  topic: string;
  source: "links" | "searches" | "own_text";
  count: number;
  share: number | null;
  first: string | null;
  last: string | null;
  monthly: Array<{ month: string; count: number }>;
  examples: string[];
}

export interface InterestsSummary {
  searches: {
    total: number;
    distinct: number;
    top: Array<{ query: string; count: number; first: string | null; last: string | null }>;
    monthly: Array<{ month: string; count: number }>;
    topTerms: Array<{ term: string; count: number }>;
    questionRate: number | null;
  };
  links: {
    total: number;
    distinctDomains: number;
    topDomains: Array<{ domain: string; category: string; count: number; first: string | null; last: string | null }>;
    categories: Array<{ category: string; count: number; share: number | null; examples: string[] }>;
    monthlyCategories: Array<{ month: string; counts: Record<string, number> }>;
  };
  metaLabels: Array<{ label: string; source: string; ts: string | null }>;
  inferredTopics: TopicSignal[];
  ownText: { tokens: Array<{ term: string; count: number }>; items: number };
  creatorLadder: Array<{
    name: string;
    search: number;
    view: number;
    watch: number;
    like: number;
    save: number;
    comment: number;
    story: number;
    total: number;
  }>;
}

const SEARCH_KINDS = new Set<EventRow["kind"]>(["search_keyword", "search_profile", "search_hashtag"]);

export function deriveInterests(ctx: DeriveContext): InterestsSummary {
  const searchEvents = ctx.events.filter((e) => SEARCH_KINDS.has(e.kind) && e.text);
  const queryCounts = new Map<string, { display: string; count: number; first: string | null; last: string | null }>();
  const searchTokens = new Map<string, number>();
  const searchMonthly = new Map<string, number>();
  let questions = 0;

  for (const event of searchEvents) {
    const display = (event.text ?? "").trim();
    if (!display) continue;
    const key = normaliseQuery(display);
    const entry = queryCounts.get(key) ?? { display, count: 0, first: null, last: null };
    entry.count += 1;
    if (event.ts_utc) {
      if (!entry.first || event.ts_utc < entry.first) entry.first = event.ts_utc;
      if (!entry.last || event.ts_utc > entry.last) entry.last = event.ts_utc;
      const month = monthOf(event.ts_utc);
      searchMonthly.set(month, (searchMonthly.get(month) ?? 0) + 1);
    }
    queryCounts.set(key, entry);
    if (/\?$/.test(display) || /^(how|what|why|when|where|who|which|kya|kaise|kyun|kab|kahan|kaun)\b/i.test(display)) {
      questions += 1;
    }
    for (const token of tokenize(display)) searchTokens.set(token, (searchTokens.get(token) ?? 0) + 1);
  }

  const links = ctx.events.filter((e) => e.kind === "link_open" && e.url);
  const domainCounts = new Map<
    string,
    { domain: string; category: string; count: number; first: string | null; last: string | null }
  >();
  const categoryCounts = new Map<string, { count: number; examples: Set<string> }>();
  const monthlyCategory = new Map<string, Map<string, number>>();

  for (const event of links) {
    const domain = domainOf(event.url);
    if (!domain) continue;
    const category = categoriseDomain(domain);
    const entry = domainCounts.get(domain) ?? { domain, category, count: 0, first: null, last: null };
    entry.count += 1;
    if (event.ts_utc) {
      if (!entry.first || event.ts_utc < entry.first) entry.first = event.ts_utc;
      if (!entry.last || event.ts_utc > entry.last) entry.last = event.ts_utc;
      const month = monthOf(event.ts_utc);
      const bucket = monthlyCategory.get(month) ?? new Map<string, number>();
      bucket.set(category, (bucket.get(category) ?? 0) + 1);
      monthlyCategory.set(month, bucket);
    }
    domainCounts.set(domain, entry);

    const cat = categoryCounts.get(category) ?? { count: 0, examples: new Set<string>() };
    cat.count += 1;
    if (cat.examples.size < 4) cat.examples.add(domain);
    categoryCounts.set(category, cat);
  }

  const ownTexts: string[] = [];
  for (const event of ctx.events) {
    if ((event.kind === "post" || event.kind === "story_post" || event.kind === "comment" || event.kind === "note") && event.text) {
      ownTexts.push(event.text);
    }
  }
  for (const label of ctx.data.labels) {
    if (label.source === "user" && label.label.startsWith("bio: ")) ownTexts.push(label.label.slice(5));
  }
  const ownTerms = termCounts(ownTexts);
  const ownTotal = [...ownTerms.values()].reduce((a, b) => a + b, 0);

  const linkTotal = [...categoryCounts.values()].reduce((a, b) => a + b.count, 0);
  const inferred: TopicSignal[] = [];

  for (const [category, data] of categoryCounts) {
    inferred.push({
      topic: category,
      source: "links",
      count: data.count,
      share: share(data.count, linkTotal),
      first: null,
      last: null,
      monthly: [],
      examples: [...data.examples],
    });
  }

  const searchTop = [...searchTokens.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const searchTotal = [...searchTokens.values()].reduce((a, b) => a + b, 0);
  for (const [term, count] of searchTop) {
    inferred.push({
      topic: term,
      source: "searches",
      count,
      share: share(count, searchTotal),
      first: null,
      last: null,
      monthly: [],
      examples: [...queryCounts.values()]
        .filter((q) => normaliseQuery(q.display).includes(term))
        .slice(0, 3)
        .map((q) => q.display),
    });
  }

  const ownTop = [...ownTerms.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  for (const [term, count] of ownTop) {
    inferred.push({
      topic: term,
      source: "own_text",
      count,
      share: share(count, ownTotal),
      first: null,
      last: null,
      monthly: [],
      examples: ownTexts.filter((t) => normaliseQuery(t).includes(term)).slice(0, 3),
    });
  }

  inferred.sort((a, b) => b.count - a.count);

  const searchDisplayTop = [...queryCounts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 50)
    .map((q) => ({ query: q.display, count: q.count, first: q.first, last: q.last }));

  return {
    searches: {
      total: searchEvents.length,
      distinct: queryCounts.size,
      top: searchDisplayTop,
      monthly: [...searchMonthly.entries()]
        .map(([month, count]) => ({ month, count }))
        .sort((a, b) => a.month.localeCompare(b.month)),
      topTerms: [...searchTokens.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 30)
        .map(([term, count]) => ({ term, count })),
      questionRate: share(questions, searchEvents.length),
    },
    links: {
      total: links.length,
      distinctDomains: domainCounts.size,
      topDomains: [...domainCounts.values()]
        .sort((a, b) => b.count - a.count)
        .slice(0, 30),
      categories: [...categoryCounts.entries()]
        .map(([category, data]) => ({
          category,
          count: data.count,
          share: share(data.count, linkTotal),
          examples: [...data.examples],
        }))
        .sort((a, b) => b.count - a.count),
      monthlyCategories: [...monthlyCategory.entries()]
        .map(([month, counts]) => ({ month, counts: Object.fromEntries(counts) }))
        .sort((a, b) => a.month.localeCompare(b.month)),
    },
    metaLabels: ctx.data.labels
      .filter((l) => l.source.startsWith("meta_"))
      .map((l) => ({ label: l.label, source: l.source, ts: l.ts_utc }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    inferredTopics: inferred,
    ownText: {
      tokens: [...ownTerms.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 30)
        .map(([term, count]) => ({ term, count })),
      items: ownTexts.length,
    },
    creatorLadder: deriveLadder(ctx),
  };
}

function deriveLadder(ctx: DeriveContext): InterestsSummary["creatorLadder"] {
  const rows = new Map<string, InterestsSummary["creatorLadder"][number]>();
  const bump = (name: string, key: "search" | "view" | "watch" | "like" | "save" | "comment" | "story") => {
    const row =
      rows.get(name) ??
      { name, search: 0, view: 0, watch: 0, like: 0, save: 0, comment: 0, story: 0, total: 0 };
    row[key] += 1;
    row.total += 1;
    rows.set(name, row);
  };

  for (const event of ctx.events) {
    const name = event.target_label?.trim();
    if (!name) continue;
    switch (event.kind) {
      case "search_profile":
        bump(name, "search");
        break;
      case "view_post":
        bump(name, "view");
        break;
      case "watch_video":
        bump(name, "watch");
        break;
      case "like_post":
        bump(name, "like");
        break;
      case "save_post":
        bump(name, "save");
        break;
      case "comment":
        bump(name, "comment");
        break;
      case "story_like":
      case "story_reaction":
        bump(name, "story");
        break;
      default:
        break;
    }
  }

  return [...rows.values()].sort((a, b) => b.total - a.total).slice(0, 15);
}
