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
  const labels: MetaLabelSupport[] = ctx.data.labels
    .filter((l) => l.source.startsWith("meta_"))
    .map((l) => {
      const tokens = tokenize(l.label);
      for (const token of tokens) labelTokensAll.add(token);
      const matched = tokens.filter((t) => corpus.has(t));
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
  for (const topic of interests.inferredTopics) {
    for (const token of tokenize(topic.topic)) inferredTokens.add(token);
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
