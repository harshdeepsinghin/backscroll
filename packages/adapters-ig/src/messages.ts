import { guessLanguage, hash64, makeEvent, toUtc } from "@backscroll/ingest";
import type { Adapter, AdapterOutput, ParseContext } from "@backscroll/sdk";
import type { EntityRow, MessageRow, ThreadRow } from "@backscroll/schema";
import { entityId } from "@backscroll/ingest";
import { isRecord } from "@backscroll/ingest";
import { asArray } from "@backscroll/ingest";

/**
 * Direct messages.
 *
 * Landmines handled here:
 *  - thread folders and message files are split: `message_1..N.json`
 *  - senders are display names, not usernames (entity resolution happens later)
 *  - `timestamp_ms` is milliseconds, unlike almost every other dataset
 *  - content is absent for shares, voice notes, photos and stickers
 *  - reactions arrive as a nested array with actor display names
 */
export const messagesAdapter: Adapter = {
  id: "ig.messages",
  version: "1",
  dataset: "messages",
  title: "Direct messages",
  description: "One-to-one and group conversations, including reactions, shares and voice notes.",
  formats: ["json"],
  fixtures: ["messages-en", "messages-hi", "messages-group"],
  caveats: [
    "Message senders are display names. Linking a display name to a username is done by entity resolution and can be wrong; low-confidence links are shown for confirmation.",
    "Secret and end-to-end encrypted chats may be missing from the export entirely.",
    "Only conversations are analysed. BackScroll never uploads, indexes or publishes message content.",
  ],
  match: (path) => /\/messages\/inbox\/[^/]+\/message(_\d+)?\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  parse(raw: unknown, ctx: ParseContext): AdapterOutput {
    if (!isRecord(raw)) return { records: 0 };
    const rawMessages = asArray(raw["messages"]).filter(isRecord);
    const participants = asArray(raw["participants"])
      .map((p) => (isRecord(p) && typeof p["name"] === "string" ? p["name"] : null))
      .filter((name): name is string => Boolean(name));

    const title =
      typeof raw["title"] === "string" && raw["title"].trim() !== ""
        ? raw["title"]
        : titleFromPath(ctx.source_path);
    const isGroup = participants.length > 2 || raw["thread_type"] === "Group";
    const threadId = `t_${hash64(normaliseThreadKey(ctx.source_path, title))}`;

    const selfName = ctx.self_name ?? inferSelf(participants, title);

    const threadEntity: EntityRow = {
      entity_id: entityId(isGroup ? "group" : "person", title),
      kind: isGroup ? "group" : "person",
      canonical_name: title,
      is_self: false,
    };

    const events: MessageRow[] = [];
    const eventRows: AdapterOutput["events"] = [];
    const media: NonNullable<AdapterOutput["media"]> = [];
    let first: string | null = null;
    let last: string | null = null;

    for (const message of rawMessages) {
      const senderName = typeof message["sender_name"] === "string" ? message["sender_name"] : null;
      const tsMs = message["timestamp_ms"];
      const ts = toUtc(typeof tsMs === "number" ? tsMs : null);
      if (ts) {
        if (!first || ts < first) first = ts;
        if (!last || ts > last) last = ts;
      }

      const isSelf = senderName !== null && selfName !== null && normalise(senderName) === normalise(selfName);
      const direction = senderName === null || selfName === null ? "unknown" : isSelf ? "self" : "in";

      const share = isRecord(message["share"]) ? message["share"] : null;
      const shareUrl = share && typeof share["link"] === "string" ? share["link"] : null;
      const content = typeof message["content"] === "string" ? message["content"] : null;
      const msgType = describeType(message);
      const text = content ?? (share && typeof share["share_text"] === "string" ? share["share_text"] : null);

      const eventId = `e_${hash64(
        ["message", threadId, senderName ?? "", ts ?? "", text ?? "", shareUrl ?? "", String(message["timestamp_ms"] ?? "")].join("|"),
      )}`;

      eventRows.push(
        makeEvent({
          import_id: ctx.import_id,
          kind: isSelf ? "message_sent" : "message_received",
          direction,
          ts_utc: ts,
          actor_entity: isSelf ? "self" : threadEntity.entity_id,
          target_entity: isSelf ? threadEntity.entity_id : "self",
          target_label: title,
          url: shareUrl,
          text,
          dataset: "messages",
          source_path: ctx.source_path,
          source_pointer: `messages[${String(message["timestamp_ms"] ?? "")}]`,
          payload: { thread_id: threadId, msg_type: msgType, is_group: isGroup },
        }),
      );

      const reactions = Array.isArray(message["reactions"])
        ? message["reactions"].filter(isRecord).map((r) => ({
            reaction: String(r["reaction"] ?? ""),
            actor: String(r["actor"] ?? ""),
          }))
        : null;

      const lang = text ? guessLanguage(text) : null;

      events.push({
        event_id: eventId,
        thread_id: threadId,
        sender_entity: senderName ? entityId("person", senderName) : null,
        is_self: isSelf,
        msg_type: msgType,
        text,
        lang: lang?.lang ?? null,
        script: lang?.script ?? null,
        reactions,
        share_url: shareUrl,
      });

      collectAttachments(message, ts, ctx.source_path, media);
    }

    const thread: ThreadRow = {
      thread_id: threadId,
      title,
      is_group: isGroup,
      participants,
      first_ts: first,
      last_ts: last,
      message_count: events.length,
    };

    return {
      events: eventRows,
      messages: events,
      threads: [thread],
      entities: [threadEntity],
      media,
      records: events.length,
    };
  },
};

function collectAttachments(
  message: Record<string, unknown>,
  ts: string | null,
  sourcePath: string,
  into: NonNullable<AdapterOutput["media"]>,
): void {
  for (const key of ["photos", "videos", "audio_files"]) {
    for (const item of asArray(message[key])) {
      if (!isRecord(item)) continue;
      const uri = typeof item["uri"] === "string" ? item["uri"] : null;
      if (!uri) continue;
      into.push({
        media_id: `m_${hash64(`${sourcePath}:${uri}`)}`,
        path: uri,
        kind: key === "photos" ? "photo" : key === "videos" ? "video" : "audio",
        taken_at: ts,
        lat: null,
        lon: null,
        exif: null,
        event_id: null,
      });
    }
  }
}

function describeType(message: Record<string, unknown>): string {
  if (typeof message["call_duration"] === "number") return "call";
  if (Array.isArray(message["photos"])) return "photo";
  if (Array.isArray(message["videos"])) return "video";
  if (Array.isArray(message["audio_files"])) return "voice";
  if (Array.isArray(message["gifs"])) return "gif";
  if (message["sticker"] !== undefined) return "sticker";
  if (isRecord(message["share"])) return "share";
  if (typeof message["content"] === "string" && message["content"].startsWith("/")) return "link";
  return "text";
}

function normalise(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase();
}

/**
 * In a 1:1 thread the title is the other person's display name, so the
 * participant that isn't the title is the account owner. Group threads are
 * left unknown until a global pass identifies the owner by send volume.
 */
function inferSelf(participants: string[], title: string): string | null {
  if (participants.length !== 2) return null;
  const normTitle = normalise(title);
  const match = participants.find((p) => normalise(p) === normTitle);
  if (!match) return null;
  return participants.find((p) => p !== match) ?? null;
}

function titleFromPath(path: string): string {
  const parts = path.split("/");
  const folder = parts[parts.length - 2] ?? "conversation";
  let decoded = folder;
  try {
    decoded = decodeURIComponent(folder);
  } catch {
    decoded = folder;
  }
  return decoded.replace(/_\d{6,}$/, "").replace(/_/g, " ").trim() || "conversation";
}

/** Folder names embed the thread id and are stable across exports. */
function normaliseThreadKey(path: string, title: string): string {
  const parts = path.split("/");
  const folder = parts[parts.length - 2] ?? title;
  return folder.replace(/\/message(_\d+)?\.json$/i, "");
}
