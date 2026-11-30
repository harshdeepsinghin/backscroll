/**
 * Canonical data model.
 *
 * Everything an adapter produces is normalised into these shapes so that the
 * analytics layer never has to know which file it came from. `source_path` and
 * `source_pointer` on every event keep the chain of custody intact: every
 * number in the UI can be traced back to a record in the export.
 */

export type DatasetId =
  | "profile"
  | "devices"
  | "locations_of_interest"
  | "login_activity"
  | "profile_changes"
  | "followers"
  | "following"
  | "close_friends"
  | "blocked"
  | "recently_unfollowed"
  | "follow_requests"
  | "removed_suggestions"
  | "contacts"
  | "likes"
  | "liked_comments"
  | "saves"
  | "saved_collections"
  | "comments"
  | "story_likes"
  | "story_reactions"
  | "posts"
  | "stories"
  | "archived_posts"
  | "deleted_posts"
  | "profile_photos"
  | "messages"
  | "searches"
  | "viewed_posts"
  | "watched_videos"
  | "ads_viewed"
  | "ads_clicked"
  | "advertisers_with_contact"
  | "ad_preferences"
  | "ai_interest_categories"
  | "recommended_topics"
  | "see_less_topics"
  | "off_meta_activity"
  | "link_history"
  | "insights"
  | "shopping"
  | "threads"
  | "misc";

export type EventKind =
  | "message_sent"
  | "message_received"
  | "like_post"
  | "like_comment"
  | "save_post"
  | "comment"
  | "story_like"
  | "story_reaction"
  | "follow"
  | "unfollow"
  | "follow_request"
  | "block"
  | "view_post"
  | "watch_video"
  | "search_keyword"
  | "search_profile"
  | "search_hashtag"
  | "login"
  | "link_open"
  | "ad_view"
  | "ad_click"
  | "post"
  | "story_post"
  | "repost"
  | "note"
  | "contact"
  | "profile_change"
  | "removed_suggestion"
  | "other";

export type Direction = "out" | "in" | "self" | "unknown";

/** Honest status for every file we looked at. `absent` is not `empty`. */
export type SourceStatus =
  | "ok"
  | "empty"
  | "unreadable"
  | "shape_unknown"
  | "unsupported"
  | "absent";

export interface ImportMeta {
  import_id: string;
  export_date: string | null;
  window_start: string | null;
  window_end: string | null;
  format: "json" | "html" | "mixed" | "unknown";
  locale: string | null;
  file_count: number;
  bytes: number;
  imported_at: string;
}

export interface SourceFileRow {
  import_id: string;
  path: string;
  dataset: DatasetId | null;
  adapter: string | null;
  adapter_version: string | null;
  status: SourceStatus;
  records: number;
  error: string | null;
}

export interface EventRow {
  event_id: string;
  import_id: string;
  kind: EventKind;
  direction: Direction;
  ts_utc: string | null;
  actor_entity: string | null;
  target_entity: string | null;
  target_label: string | null;
  url: string | null;
  text: string | null;
  dataset: DatasetId;
  source_path: string;
  source_pointer: string | null;
  payload: Record<string, unknown> | null;
}

export interface EntityRow {
  entity_id: string;
  kind: "person" | "brand" | "group" | "self" | "unknown";
  canonical_name: string;
  is_self: boolean;
}

export interface IdentityRow {
  identity_id: string;
  entity_id: string;
  handle: string | null;
  display_name: string | null;
  source: string;
  confidence: number;
  user_confirmed: boolean;
}

export interface MessageRow {
  event_id: string;
  thread_id: string;
  sender_entity: string | null;
  is_self: boolean;
  msg_type: string;
  text: string | null;
  lang: string | null;
  script: string | null;
  reactions: Array<{ reaction: string; actor: string }> | null;
  share_url: string | null;
}

export interface ThreadRow {
  thread_id: string;
  title: string;
  is_group: boolean;
  participants: string[];
  first_ts: string | null;
  last_ts: string | null;
  message_count: number;
}

export interface MediaRow {
  media_id: string;
  path: string;
  kind: string;
  taken_at: string | null;
  lat: number | null;
  lon: number | null;
  exif: Record<string, unknown> | null;
  event_id: string | null;
}

export interface LabelRow {
  label_id: string;
  source: "meta_ai_interest" | "meta_topic" | "meta_see_less" | "meta_ad_pref" | "inferred" | "user";
  subject_type: "self" | "entity" | "event" | "search";
  subject_id: string;
  label: string;
  score: number | null;
  ts_utc: string | null;
}

export interface FindingRow {
  finding_id: string;
  generator: string;
  tier: "fact" | "pattern" | "inference";
  title: string;
  body: string;
  section: string;
  effect_size: number | null;
  n: number | null;
  window_a: unknown;
  window_b: unknown;
  q_value: number | null;
  evidence_sql: string | null;
  caveats: string[];
  created_at: string;
}

export interface ImportResult {
  meta: ImportMeta;
  sources: SourceFileRow[];
  events: EventRow[];
  entities: EntityRow[];
  identities: IdentityRow[];
  messages: MessageRow[];
  threads: ThreadRow[];
  media: MediaRow[];
  labels: LabelRow[];
}

export const IMPORT_RESULT_SCHEMA_VERSION = 1;
