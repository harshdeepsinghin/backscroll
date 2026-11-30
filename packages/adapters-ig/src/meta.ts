import type { Adapter, AdapterOutput, ParseContext } from "@backscroll/sdk";
import type { LabelRow } from "@backscroll/schema";
import { makeLabel } from "./ads.ts";
import {
  emptyEmit,
  fieldValue,
  findArray,
  labeledFields,
  recordTimestampIso,
  simpleEvent,
} from "./util.ts";

/**
 * Meta's model of you.
 *
 * These files are the closest thing to a direct read of the algorithm's
 * beliefs: interest categories, recommended topics, and the topics you asked to
 * see less of. Everything here is a **fact** (Meta said it) even when it is
 * factually wrong about you — which is the point of the mirror.
 */
function metaTopicsAdapter(
  id: string,
  file: RegExp,
  keyHints: string[],
  source: LabelRow["source"],
  title: string,
  description: string,
  caveats?: string[],
): Adapter {
  return {
    id,
    version: "1",
    dataset:
      source === "meta_ai_interest"
        ? "ai_interest_categories"
        : source === "meta_see_less"
          ? "see_less_topics"
          : "recommended_topics",
    title,
    description,
    formats: ["json"],
    fixtures: [`${source}-en`],
    caveats,
    match: (path) => file.test(path),
    emptyShape: () => ({ records: 0 }),
    parse(raw, ctx): AdapterOutput {
      const rows = findArray(raw, ["topics", "interests", "categories"]);
      const labels: LabelRow[] = [];

      rows.forEach((row) => {
        const fields = labeledFields(row);
        const name = fieldValue(fields, [
          "name",
          "topic",
          "interest",
          "category",
          "label",
          "value",
          "title",
        ]);
        if (!name) return;
        labels.push(makeLabel(ctx, source, name, recordTimestampIso(row)));
      });

      return { labels, records: labels.length };
    },
  };
}

export const interestCategoriesAdapter = metaTopicsAdapter(
  "ig.ai_interest_categories",
  /\/ai\/interest_categories\.json$|interest_categories\.json$/i,
  ["topics", "interests", "categories"],
  "meta_ai_interest",
  "Interest categories",
  "Categories Meta assigned to you from your activity.",
  ["These labels describe Meta's model of you, not necessarily your actual interests."],
);

export const recommendedTopicsAdapter = metaTopicsAdapter(
  "ig.recommended_topics",
  /recommended_topics\.json$/i,
  ["topics", "recommended"],
  "meta_topic",
  "Recommended topics",
  "Topics Meta says it recommends to you.",
);

export const seeLessTopicsAdapter = metaTopicsAdapter(
  "ig.see_less_topics",
  /see_less_topics\.json$/i,
  ["topics", "see_less"],
  "meta_see_less",
  "Topics you see less of",
  "Topics you asked Meta to show you less of.",
);

/**
 * Places Meta infers you are interested in or based in. These are guesses, not
 * check-ins, and the UI labels them as such.
 */
export const locationsOfInterestAdapter: Adapter = {
  id: "ig.locations_of_interest",
  version: "1",
  dataset: "locations_of_interest",
  title: "Inferred locations",
  description: "Places Meta thinks you are interested in or based in.",
  formats: ["json"],
  fixtures: ["locations-en"],
  caveats: ["Meta infers these from activity. They are not check-ins and may be wrong."],
  match: (path) => /locations_of_interest\.json$|profile_based_in\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  parse(raw, ctx) {
    const rows = findArray(raw, ["locations", "places", "interests"]);
    const emit = emptyEmit();
    let parsed = 0;
    rows.forEach((row, index) => {
      const fields = labeledFields(row);
      const name = fieldValue(fields, ["name", "location", "place", "city", "value", "title"]);
      if (!name) return;
      simpleEvent(
        {
          ctx,
          pointer: `locations[${index}]`,
          kind: "other",
          dataset: "locations_of_interest",
          ts: recordTimestampIso(row),
          target: null,
          text: name,
          payload: { kind: "inferred_location", place: name },
        },
        emit,
      );
      parsed += 1;
    });
    return { events: emit.events, records: parsed };
  },
};
