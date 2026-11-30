import { hash64 } from "@backscroll/ingest";
import type { Adapter, AdapterOutput, ParseContext } from "@backscroll/sdk";
import type { LabelRow, EventKind } from "@backscroll/schema";
import {
  emptyEmit,
  fieldValue,
  findArray,
  labeledFields,
  recordTimestampIso,
  simpleEvent,
} from "./util.ts";

/** Advertiser-facing events: what was shown, what was tapped, who holds your contact data. */
function adEventAdapter(
  id: string,
  file: RegExp,
  keyHints: string[],
  kind: EventKind,
  title: string,
  description: string,
): Adapter {
  return {
    id,
    version: "1",
    dataset: kind === "ad_click" ? "ads_clicked" : "ads_viewed",
    title,
    description,
    formats: ["json"],
    fixtures: [`${kind}-en`],
    caveats: [
      "Ad impressions are logged for a limited window and are not complete. Counts are a floor.",
    ],
    match: (path) => file.test(path),
    emptyShape: () => ({ records: 0 }),
    parse(raw, ctx): AdapterOutput {
      const rows = findArray(raw, keyHints);
      const emit = emptyEmit();
      let parsed = 0;

      rows.forEach((row, index) => {
        const fields = labeledFields(row);
        const advertiser =
          fieldValue(fields, ["advertiser", "advertiser name", "name", "brand", "account", "title"]) ??
          (typeof row["title"] === "string" ? row["title"] : null);
        simpleEvent(
          {
            ctx,
            pointer: `ads[${index}]`,
            kind,
            dataset: kind === "ad_click" ? "ads_clicked" : "ads_viewed",
            ts: recordTimestampIso(row),
            target: advertiser,
            payload: {
              advertiser,
              label: Object.fromEntries(fields.map((f) => [f.label, f.value ?? f.timestamp ?? null])),
            },
          },
          emit,
        );
        parsed += 1;
      });

      return { events: emit.events, entities: emit.entities, records: parsed };
    },
  };
}

export const adsViewedAdapter = adEventAdapter(
  "ig.ads_viewed",
  /\/ads_viewed\.json$/i,
  ["impressions_history_ads_seen", "ads_viewed"],
  "ad_view",
  "Ads viewed",
  "Ads recorded as seen, with the advertiser and time.",
);

export const adsClickedAdapter = adEventAdapter(
  "ig.ads_clicked",
  /\/ads_clicked\.json$/i,
  ["impressions_history_ads_clicked", "ads_clicked"],
  "ad_click",
  "Ads clicked",
  "Ads you tapped, with the advertiser and time.",
);

/**
 * Custom audiences: advertisers who uploaded a contact list containing you.
 * This is the most concrete "who has my data" signal in the whole export.
 */
export const advertisersWithContactAdapter: Adapter = {
  id: "ig.advertisers_with_contact",
  version: "1",
  dataset: "advertisers_with_contact",
  title: "Advertisers with your contact info",
  description: "Advertisers who matched you through a contact list or identifier they uploaded.",
  formats: ["json"],
  fixtures: ["advertisers-contact-en"],
  match: (path) => /advertisers_using_your_activity_or_information\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  parse(raw, ctx) {
    const rows = findArray(raw, ["advertisers", "custom_audiences", "activity"]);
    const emit = emptyEmit();
    let parsed = 0;

    rows.forEach((row, index) => {
      const fields = labeledFields(row);
      const name = fieldValue(fields, ["name", "advertiser", "business", "company", "title"]);
      if (!name) return;
      simpleEvent(
        {
          ctx,
          pointer: `advertisers[${index}]`,
          kind: "other",
          dataset: "advertisers_with_contact",
          ts: recordTimestampIso(row),
          target: name,
          payload: { kind: "custom_audience" },
        },
        emit,
      );
      parsed += 1;
    });

    return { events: emit.events, entities: emit.entities, records: parsed };
  },
};

/** Meta's ad-interest categories. Stored as labels, not events. */
export const adPreferencesAdapter: Adapter = {
  id: "ig.ad_preferences",
  version: "1",
  dataset: "ad_preferences",
  title: "Ad categories",
  description: "Categories Meta uses to choose ads for you, and categories it says you can influence.",
  formats: ["json"],
  fixtures: ["ad_preferences-en"],
  match: (path) => /\/ad_preferences\.json$|other_categories_used_to_reach_you\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  parse(raw, ctx) {
    const rows = findArray(raw, ["preferences", "categories", "topics", "interests"]);
    const labels: LabelRow[] = [];
    rows.forEach((row) => {
      const fields = labeledFields(row);
      const name = fieldValue(fields, ["name", "category", "topic", "interest", "title"]);
      if (!name) return;
      labels.push(makeLabel(ctx, "meta_ad_pref", name, recordTimestampIso(row)));
    });
    return { labels, records: labels.length };
  },
};

export function makeLabel(
  ctx: ParseContext,
  source: LabelRow["source"],
  label: string,
  ts: string | null,
  score: number | null = null,
): LabelRow {
  return {
    label_id: `l_${hash64(`${source}|self|${label}`)}`,
    source,
    subject_type: "self",
    subject_id: "self",
    label: label.trim(),
    score,
    ts_utc: ts,
  };
}
