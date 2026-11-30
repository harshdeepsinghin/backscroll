import { domainOf } from "@backscroll/ingest";
import { jaccard } from "../stats.ts";
import { normaliseQuery, tokenize } from "../text.ts";
import type { DeriveContext } from "./shared.ts";
import type { InterestsSummary } from "./interests.ts";

export interface MetaLabelSupport {
  label: string;
  source: string;
  supported: boolean;
  matchedTokens: string[];
  evidence: string[];
}

export interface MirrorSummary {
  labels: MetaLabelSupport[];
  supportedCount: number;
  unexplainedCount: number;
  /** Jaccard overlap between Meta's label vocabulary and your inferred topics. */
  overlap: number | null;
  metaOnly: string[];
  youOnly: string[];
  inferredTopics: string[];
  corpusTokens: number;
}

/**
 * The algorithmic mirror.
 *
 * Every Meta label is checked against the activity we can actually see. A label
 * with no supporting search, link, caption or message is not "false" — Meta may
 * have learned it elsewhere — but it is *unexplained by your own export*, which
 * is a defensible, evidence-backed statement.
 */
/**
 * Small local thesaurus. Token matching alone is unfair to Meta labels that use
 * a different word for the same idea ("Baking" vs "sourdough"). Expansion is
 * explicit and inspectable, and never leaves the device.
 */
const SYNONYMS: Record<string, string[]> = {
  baking: ["bake", "baking", "bread", "sourdough", "cake", "recipe", "cook"],
  cook: ["cook", "cooking", "recipe", "food", "kitchen", "baking"],
  cooking: ["cook", "cooking", "recipe", "food", "kitchen", "baking"],
  food: ["food", "recipe", "cook", "eat", "restaurant", "coffee"],
  finance: ["finance", "financial", "money", "fund", "funds", "invest", "investing", "stock", "stocks", "budget", "tax"],
  financial: ["finance", "money", "fund", "invest", "stock", "budget"],
  investing: ["invest", "investing", "fund", "stock", "mutual", "portfolio"],
  travel: ["travel", "trip", "flight", "hotel", "goa", "trek", "vacation"],
  photography: ["photography", "photo", "photos", "camera", "frame"],
  cricket: ["cricket", "match", "ipl"],
  watches: ["watch", "watches"],
  luxury: ["luxury", "premium", "designer"],
  crypto: ["crypto", "bitcoin", "trading", "token"],
  trading: ["trade", "trading", "stock", "crypto"],
  home: ["home", "house", "decor", "kitchen"],
  fitness: ["fitness", "gym", "workout", "run", "running", "yoga", "health"],
  technology: ["technology", "tech", "code", "software", "app", "ai"],
  design: ["design", "art", "draw", "sketch", "portfolio"],
  music: ["music", "song", "songs", "playlist"],
  film: ["film", "movie", "movies", "series"],
  books: ["book", "books", "read", "reading"],
};

function expandTokens(tokens: string[]): string[] {
  const out = new Set<string>();
  for (const token of tokens) {
    out.add(token);
    for (const synonym of SYNONYMS[token] ?? []) out.add(synonym);
  }
  return [...out];
}

export function deriveMirror(ctx: DeriveContext, interests: InterestsSummary): MirrorSummary {
  const corpus = new Map<string, string[]>();
  const add = (text: string | null, example: string) => {
    if (!text) return;
    for (const token of tokenize(text)) {
      const list = corpus.get(token);
      if (list) {
        if (list.length < 3 && !list.includes(example)) list.push(example);
      } else {
        corpus.set(token, [example]);
      }
    }
  };

  for (const event of ctx.events) {
    if (event.kind === "search_keyword" || event.kind === "search_profile" || event.kind === "search_hashtag") {
      add(event.text, `Search: ${event.text}`);
    }
    if (event.kind === "link_open" && event.url) {
      const domain = domainOf(event.url);
      if (domain) add(domain.replace(/\./g, " "), `Link: ${domain}`);
      add(event.url.split(/[/?#]/).join(" "), `Link: ${domain ?? event.url}`);
    }
    if ((event.kind === "post" || event.kind === "comment" || event.kind === "note") && event.text) {
      add(event.text, `You wrote: ${truncate(event.text)}`);
    }
  }
  for (const label of ctx.data.labels) {
    if (label.source === "user" && label.label.startsWith("bio: ")) add(label.label.slice(5), "Your bio");
  }
  for (const message of ctx.data.messages) {
    if (message.is_self && message.text) add(message.text, `You wrote: ${truncate(message.text)}`);
  }

  const labelTokensAll = new Set<string>();
  const PRECEDENCE: Record<string, number> = {
    meta_ai_interest: 0,
    meta_ad_pref: 1,
    meta_topic: 2,
    meta_see_less: 3,
  };
  const grouped = new Map<string, { label: string; source: string; ts: string | null }>();
  for (const label of ctx.data.labels) {
    if (!label.source.startsWith("meta_")) continue;
    const key = label.label.trim().toLowerCase();
    const existing = grouped.get(key);
    if (!existing || (PRECEDENCE[label.source] ?? 9) < (PRECEDENCE[existing.source] ?? 9)) {
      grouped.set(key, { label: label.label, source: label.source, ts: label.ts_utc });
    }
  }

  const labels: MetaLabelSupport[] = [...grouped.values()]
    .map((l) => {
      const tokens = tokenize(l.label);
      for (const token of tokens) labelTokensAll.add(token);
      const matched = expandTokens(tokens).filter((t) => corpus.has(t));
      return {
        label: l.label,
        source: l.source,
        supported: matched.length > 0,
        matchedTokens: matched,
        evidence: [...new Set(matched.flatMap((t) => corpus.get(t) ?? []))].slice(0, 4),
      };
    })
    .sort((a, b) => Number(a.supported) - Number(b.supported) || a.label.localeCompare(b.label));

  const inferredTokens = new Set<string>();
  for (const topic of interests.inferredTopics.slice(0, 16)) {
    for (const token of expandTokens(tokenize(topic.topic))) inferredTokens.add(token);
    inferredTokens.add(normaliseQuery(topic.topic));
  }

  const supported = labels.filter((l) => l.supported).length;
  const metaTokenSet = labelTokensAll;
  const metaOnly = labels.filter((l) => !l.supported).map((l) => l.label);
  const youOnly = interests.inferredTopics
    .filter((t) => {
      const tokens = tokenize(t.topic);
      return tokens.length > 0 && !tokens.some((token) => metaTokenSet.has(token));
    })
    .map((t) => t.topic);

  return {
    labels,
    supportedCount: supported,
    unexplainedCount: labels.length - supported,
    overlap: jaccard(metaTokenSet, inferredTokens),
    metaOnly,
    youOnly: youOnly.slice(0, 20),
    inferredTopics: interests.inferredTopics.slice(0, 24).map((t) => t.topic),
    corpusTokens: corpus.size,
  };
}

function truncate(text: string): string {
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}
