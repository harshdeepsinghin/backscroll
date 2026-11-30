import { isRecord } from "@backscroll/ingest";
import type { Adapter, AdapterOutput, ParseContext } from "@backscroll/sdk";
import type { EventKind } from "@backscroll/schema";
import {
  emptyEmit,
  fieldValue,
  findArray,
  labeledFields,
  recordTimestampIso,
  simpleEvent,
} from "./util.ts";

/**
 * Searches are the clearest signal of curiosity in the export: they are a
 * question you typed, not something an algorithm showed you. THREE different
 * files carry them (keywords, profiles, hashtags) with the same relaxed shape.
 */
function searchAdapter(id: string, kind: EventKind, file: RegExp, title: string, description: string): Adapter {
  return {
    id,
    version: "1",
    dataset: "searches",
    title,
    description,
    formats: ["json"],
    fixtures: [`${kind}-en`, `${kind}-hi`],
    match: (path) => file.test(path),
    emptyShape: () => ({ records: 0 }),
    parse(raw, ctx): AdapterOutput {
      const rows = findArray(raw, ["search", "history", "queries"]);
      const emit = emptyEmit();
      let parsed = 0;

      rows.forEach((row, index) => {
        const fields = labeledFields(row);
        const query =
          fieldValue(fields, ["search", "query", "word", "phrase", "term", "keyword"]) ??
          (typeof row["title"] === "string" ? row["title"] : null) ??
          (typeof row["value"] === "string" ? row["value"] : null);
        if (!query) return;
        simpleEvent(
          {
            ctx,
            pointer: `search[${index}]`,
            kind,
            dataset: "searches",
            ts: recordTimestampIso(row),
            text: query,
            target: kind === "search_profile" ? query : null,
          },
          emit,
        );
        parsed += 1;
      });

      return { events: emit.events, entities: emit.entities, records: parsed };
    },
  };
}

export const keywordSearchesAdapter = searchAdapter(
  "ig.searches.keyword",
  "search_keyword",
  /\/searches\/.*(word_and_phrase|recent_search|keyword).*\.json$|\/word_and_phrase_history\.json$/i,
  "Search terms",
  "Words and phrases you typed into Instagram search.",
);

export const profileSearchesAdapter = searchAdapter(
  "ig.searches.profile",
  "search_profile",
  /\/searches\/.*profile.*\.json$|\/profile_searches\.json$/i,
  "Profile searches",
  "Accounts you searched for by name.",
);

export const hashtagSearchesAdapter = searchAdapter(
  "ig.searches.hashtag",
  "search_hashtag",
  /\/searches\/.*(hashtag|tag).*\.json$|\/hashtag_searches\.json$/i,
  "Hashtag searches",
  "Hashtags you searched for.",
);

/**
 * Link history: every URL opened in Instagram's in-app browser. The domain is
 * a cheap, strong topical signal that needs no model at all.
 */
export const linkHistoryAdapter: Adapter = {
  id: "ig.link_history",
  version: "1",
  dataset: "link_history",
  title: "Link history",
  description: "Pages you opened in Instagram's in-app browser.",
  formats: ["json"],
  fixtures: ["link_history-en"],
  caveats: [
    "Link history only covers Meta's own retention window, and only taps that went through the in-app browser.",
  ],
  match: (path) => /\/link_history\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  parse(raw, ctx) {
    const rows = findArray(raw, ["link_history", "links"]);
    const emit = emptyEmit();
    let parsed = 0;

    rows.forEach((row, index) => {
      const fields = labeledFields(row);
      const url =
        fields.find((f) => f.href?.startsWith("http"))?.href ??
        (typeof row["title"] === "string" && /^https?:\/\//i.test(row["title"]) ? row["title"] : null) ??
        (typeof row["href"] === "string" ? row["href"] : null);
      if (!url) return;
      const ts =
        recordTimestampIso(row) ??
        (fields.find((f) => f.timestamp !== null)?.timestamp
          ? recordTimestampIso({ timestamp: fields.find((f) => f.timestamp !== null)?.timestamp })
          : null);
      simpleEvent(
        {
          ctx,
          pointer: `links[${index}]`,
          kind: "link_open",
          dataset: "link_history",
          ts,
          url,
        },
        emit,
      );
      parsed += 1;
    });

    return { events: emit.events, entities: emit.entities, records: parsed };
  },
};

/** "Apps and websites off Instagram" — who sent your activity to Meta. */
export const offMetaAdapter: Adapter = {
  id: "ig.off_meta",
  version: "1",
  dataset: "off_meta_activity",
  title: "Off-Meta activity",
  description: "Apps and websites that sent information about your activity to Meta.",
  formats: ["json"],
  fixtures: ["off_meta-en"],
  match: (path) => /your_activity_off_meta_technologies\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  parse(raw, ctx) {
    const rows = findArray(raw, ["off_meta", "technologies", "activity"]);
    const emit = emptyEmit();
    let parsed = 0;

    rows.forEach((row, index) => {
      const fields = labeledFields(row);
      const name =
        fieldValue(fields, ["name", "app", "website", "company", "advertiser", "business"]) ??
        (typeof row["title"] === "string" ? row["title"] : null);
      if (!name) return;
      simpleEvent(
        {
          ctx,
          pointer: `off_meta[${index}]`,
          kind: "other",
          dataset: "off_meta_activity",
          ts: recordTimestampIso(row),
          target: name,
          payload: { kind: "off_meta" },
        },
        emit,
      );
      parsed += 1;
    });

    return { events: emit.events, entities: emit.entities, records: parsed };
  },
};

export function isSearchFile(path: string): boolean {
  return /\/searches\//i.test(path) && isRecord({});
}
