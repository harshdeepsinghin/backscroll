import { type Adapter, type AdapterOutput, type ParseContext } from "@backscroll/sdk";
import type { DatasetId, EventKind } from "@backscroll/schema";
import { accountName, emptyEmit, findArray, labeledFields, recordTimestampIso, simpleEvent } from "./util.ts";

interface RelationshipConfig {
  id: string;
  dataset: DatasetId;
  file: RegExp;
  keyHints: string[];
  title: string;
  description: string;
  kind: EventKind;
  direction: "in" | "out" | "self";
  /** Some relationships only exist as a list of handles, with no timestamp. */
  timestamped: boolean;
  payload?: Record<string, unknown>;
}

/**
 * Followers, following, blocks and friends all share the
 * `relationships_*` + `string_list_data` shape. The only differences are
 * direction, event kind and whether a timestamp is ever present.
 */
function relationshipAdapter(config: RelationshipConfig): Adapter {
  return {
    id: config.id,
    version: "1",
    dataset: config.dataset,
    title: config.title,
    description: config.description,
    formats: ["json"],
    fixtures: [`${config.dataset}-en`, `${config.dataset}-hi`],
    match: (path) => config.file.test(path),
    emptyShape: () => ({ records: 0 }),
    parse(raw: unknown, ctx: ParseContext): AdapterOutput {
      const rows = findArray(raw, config.keyHints);
      const emit = emptyEmit();
      let parsed = 0;

      rows.forEach((row, index) => {
        const name = accountName(row);
        if (!name) return;
        const fields = labeledFields(row);
        const ts = config.timestamped ? recordTimestampIso(row) : null;
        simpleEvent(
          {
            ctx,
            pointer: `row[${index}]`,
            kind: config.kind,
            dataset: config.dataset,
            ts,
            target: name,
            direction: config.direction,
            url: fields.find((f) => f.href)?.href ?? null,
            payload: config.payload ?? null,
          },
          emit,
        );
        parsed += 1;
      });

      return {
        events: emit.events,
        entities: emit.entities,
        records: parsed,
      };
    },
  } as Adapter;
}

export const followersAdapter = relationshipAdapter({
  id: "ig.followers",
  dataset: "followers",
  file: /\/followers(_\d+)?\.json$/i,
  keyHints: ["relationships_followers", "followers"],
  title: "Followers",
  description: "Accounts following you, with the date they started following where Meta records it.",
  kind: "follow",
  direction: "in",
  timestamped: true,
});

export const followingAdapter = relationshipAdapter({
  id: "ig.following",
  dataset: "following",
  file: /\/following\.json$/i,
  keyHints: ["relationships_following", "following"],
  title: "Following",
  description: "Accounts you follow, with the date you started following where Meta records it.",
  kind: "follow",
  direction: "out",
  timestamped: true,
});

export const closeFriendsAdapter = relationshipAdapter({
  id: "ig.close_friends",
  dataset: "close_friends",
  file: /\/close_friends\.json$/i,
  keyHints: ["relationships_close_friends", "close_friends"],
  title: "Close friends",
  description: "Your close friends list at export time. Meta does not record when someone was added.",
  kind: "other",
  direction: "out",
  timestamped: false,
  payload: { relationship: "close_friend" },
});

export const blockedAdapter = relationshipAdapter({
  id: "ig.blocked",
  dataset: "blocked",
  file: /\/blocked_profiles\.json$/i,
  keyHints: ["relationships_blocked_profiles", "blocked"],
  title: "Blocked accounts",
  description: "Accounts you had blocked when the export was made.",
  kind: "block",
  direction: "out",
  timestamped: false,
});

export const recentlyUnfollowedAdapter = relationshipAdapter({
  id: "ig.recently_unfollowed",
  dataset: "recently_unfollowed",
  file: /\/recently_unfollowed_profiles\.json$/i,
  keyHints: ["relationships_unfollowed_users", "recently_unfollowed"],
  title: "Recently unfollowed",
  description: "Accounts you unfollowed recently, according to Meta's short retention window.",
  kind: "unfollow",
  direction: "out",
  timestamped: true,
});

export const followRequestsAdapter = relationshipAdapter({
  id: "ig.follow_requests",
  dataset: "follow_requests",
  file: /(recent_follow_requests|follow_requests_you.*received|follow_requests).*\.json$/i,
  keyHints: ["relationships_permanent_follow_requests", "follow_requests"],
  title: "Follow requests",
  description: "Pending follow requests from accounts you have not approved.",
  kind: "follow_request",
  direction: "in",
  timestamped: true,
});

export const removedSuggestionsAdapter = relationshipAdapter({
  id: "ig.removed_suggestions",
  dataset: "removed_suggestions",
  file: /\/removed_suggestions\.json$/i,
  keyHints: ["relationships_removed_suggestions", "removed_suggestions"],
  title: "Removed suggestions",
  description: "Accounts Meta suggested that you dismissed.",
  kind: "removed_suggestion",
  direction: "out",
  timestamped: false,
});

/** Contacts is a list of uploaded phone contacts — third-party PII, so only counts and labels are kept. */
export const contactsAdapter: Adapter = {
  id: "ig.contacts",
  version: "1",
  dataset: "contacts",
  title: "Synced contacts",
  description: "Phone contacts you uploaded to Instagram. Phone numbers are never stored.",
  formats: ["json"],
  fixtures: ["contacts-en"],
  caveats: [
    "This file contains other people's personal data. BackScroll stores display names only and drops phone numbers at import.",
  ],
  match: (path) => /\/synced_contacts\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  parse(raw, ctx) {
    const rows = findArray(raw, ["contacts", "synced"]);
    const emit = emptyEmit();
    let parsed = 0;
    rows.forEach((row, index) => {
      const fields = labeledFields(row);
      const name =
        (typeof row["display_name"] === "string" ? row["display_name"] : null) ??
        fields.find((f) => f.label.toLowerCase().includes("name"))?.value ??
        null;
      if (!name) return;
      simpleEvent(
        {
          ctx,
          pointer: `contacts[${index}]`,
          kind: "contact",
          dataset: "contacts",
          ts: recordTimestampIso(row),
          target: name,
          payload: { has_phone: fields.some((f) => /phone|mobile/i.test(f.label)) },
        },
        emit,
      );
      parsed += 1;
    });
    return { events: emit.events, entities: emit.entities, records: parsed };
  },
};
