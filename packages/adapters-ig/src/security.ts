import { isRecord, safeUrl } from "@backscroll/ingest";
import type { Adapter } from "@backscroll/sdk";
import type { DatasetId } from "@backscroll/schema";
import {
  emptyEmit,
  fieldValue,
  findArray,
  labeledFields,
  recordTimestampIso,
  simpleEvent,
} from "./util.ts";

/** Logins, privacy changes and other security history. */
export const loginActivityAdapter: Adapter = {
  id: "ig.login_activity",
  version: "1",
  dataset: "login_activity",
  title: "Login activity",
  description: "Sign-ins with their time, IP address, device and reported location.",
  formats: ["json"],
  fixtures: ["login-en"],
  caveats: [
    "IP addresses and locations are security-sensitive. They stay on-device and are excluded from shared reports by default.",
  ],
  match: (path) => /\/login_activity\.json$|login_and_profile_creation\/.*\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  parse(raw, ctx) {
    const rows = findArray(raw, ["login", "account_history"]);
    const emit = emptyEmit();
    let parsed = 0;
    rows.forEach((row, index) => {
      const fields = labeledFields(row);
      simpleEvent(
        {
          ctx,
          pointer: `logins[${index}]`,
          kind: "login",
          dataset: "login_activity",
          ts: recordTimestampIso(row),
          payload: {
            ip: fieldValue(fields, ["ip", "ip address"]),
            device: fieldValue(fields, ["device", "device name", "user agent"]),
            location: fieldValue(fields, ["location", "city", "place"]),
            kind: "login",
          },
        },
        emit,
      );
      parsed += 1;
    });
    return { events: emit.events, records: parsed };
  },
};

/** Privacy and profile status change history. */
export const profileChangesAdapter: Adapter = {
  id: "ig.profile_changes",
  version: "1",
  dataset: "profile_changes",
  title: "Profile and privacy changes",
  description: "Changes to your privacy settings and profile status.",
  formats: ["json"],
  fixtures: ["privacy-changes-en"],
  match: (path) => /profile_privacy_changes\.json$|profile_status_changes\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  parse(raw, ctx) {
    const rows = findArray(raw, ["changes", "privacy", "status"]);
    const emit = emptyEmit();
    let parsed = 0;
    rows.forEach((row, index) => {
      const fields = labeledFields(row);
      simpleEvent(
        {
          ctx,
          pointer: `changes[${index}]`,
          kind: "profile_change",
          dataset: "profile_changes",
          direction: "self",
          actor_entity: "self",
          ts: recordTimestampIso(row),
          text: fieldValue(fields, ["setting", "change", "status", "value"]),
          payload: {
            kind: "privacy_change",
            fields: Object.fromEntries(fields.map((f) => [f.label, f.value])),
          },
        },
        emit,
      );
      parsed += 1;
    });
    return { events: emit.events, records: parsed };
  },
};

/**
 * A tolerant adapter for small list-of-records files we want to count and show
 * but not deeply model (shopping, insights, Threads activity).
 */
export function simpleListAdapter(
  id: string,
  dataset: DatasetId,
  file: RegExp,
  title: string,
  description: string,
): Adapter {
  return {
    id,
    version: "1",
    dataset,
    title,
    description,
    formats: ["json"],
    fixtures: [`${dataset}-en`],
    match: (path) => file.test(path),
    emptyShape: () => ({ records: 0 }),
    parse(raw, ctx) {
      const rows = findArray(raw, ["items", "activity", "shopping", "threads"]);
      const emit = emptyEmit();
      let parsed = 0;
      rows.forEach((row, index) => {
        const fields = labeledFields(row);
        const label =
          fieldValue(fields, ["name", "title", "item", "product", "merchant"]) ??
          (typeof row["title"] === "string" ? row["title"] : null);
        const url = fields.find((f) => f.href && safeUrl(f.href))?.href ?? null;
        simpleEvent(
          {
            ctx,
            pointer: `rows[${index}]`,
            kind: "other",
            dataset,
            ts: recordTimestampIso(row),
            text: label,
            url,
            payload: isRecord(row) ? { kind: dataset } : null,
          },
          emit,
        );
        parsed += 1;
      });
      return { events: emit.events, records: parsed };
    },
  };
}

export const shoppingAdapter = simpleListAdapter(
  "ig.shopping",
  "shopping",
  /recently_viewed_items\.json$|cart_items\.json$|shopping\//i,
  "Shopping",
  "Products viewed and saved to your cart.",
);

export const insightsAdapter = simpleListAdapter(
  "ig.insights",
  "insights",
  /past_instagram_insights\/.*\.json$/i,
  "Creator insights",
  "Audience and content insights available to professional accounts.",
);

export const threadsAdapter = simpleListAdapter(
  "ig.threads",
  "threads",
  /\/threads\/.*\.json$/i,
  "Threads",
  "Activity from your linked Threads account, if included.",
);
