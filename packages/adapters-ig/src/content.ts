import { hash64, isRecord } from "@backscroll/ingest";
import type { Adapter, AdapterOutput, ParseContext } from "@backscroll/sdk";
import type { DatasetId, EventKind, MediaRow } from "@backscroll/schema";
import { asArray } from "@backscroll/ingest";
import {
  emptyEmit,
  findArray,
  recordHref,
  recordTimestampIso,
  simpleEvent,
} from "./util.ts";

interface MediaCollectionConfig {
  id: string;
  dataset: DatasetId;
  file: RegExp;
  keyHints: string[];
  title: string;
  description: string;
  kind: EventKind;
  /** Media kind recorded in the media table. */
  mediaKind: "photo" | "video" | "mixed" | "unknown";
  caveats?: string[];
}

/**
 * Your own posts, stories and archived media. These files are the only ones
 * that carry captions, and therefore the only direct record of what you chose
 * to say in public.
 */
function mediaCollectionAdapter(config: MediaCollectionConfig): Adapter {
  return {
    id: config.id,
    version: "1",
    dataset: config.dataset,
    title: config.title,
    description: config.description,
    formats: ["json", "html"],
    fixtures: [`${config.dataset}-en`],
    caveats: config.caveats,
    match: (path) => config.file.test(path),
    emptyShape: () => ({ records: 0 }),
    parse(raw: unknown, ctx: ParseContext): AdapterOutput {
      const rows = findArray(raw, config.keyHints);
      const emit = emptyEmit();
      const media: MediaRow[] = [];

      rows.forEach((row, index) => {
        const nestedMedia = Array.isArray(row["media"]) ? row["media"].filter(isRecord) : null;
        const mediaItems = nestedMedia && nestedMedia.length > 0 ? nestedMedia : [row];
        const caption =
          typeof row["title"] === "string" && row["title"].trim() !== "" ? row["title"] : null;
        const ts = recordTimestampIso(row);
        const event = simpleEvent(
          {
            ctx,
            pointer: `media[${index}]`,
            kind: config.kind,
            dataset: config.dataset,
            ts,
            text: caption,
            url: recordHref(row),
            payload: config.kind === "post" ? { has_caption: Boolean(caption) } : null,
          },
          emit,
        );

        for (const item of mediaItems) {
          const uri = typeof item["uri"] === "string" ? item["uri"] : null;
          if (!uri) continue;
          const details = extractMediaDetails(item, uri);
          media.push({
            media_id: `m_${hash64(`${ctx.import_id}:${uri}`)}`,
            path: uri,
            kind: details.kind,
            taken_at: recordTimestampIso(item) ?? ts,
            lat: details.lat,
            lon: details.lon,
            exif: details.exif,
            event_id: event.event_id,
          });
        }
      });

      return { events: emit.events, entities: emit.entities, media, records: rows.length };
    },
  };
}

function guessMediaKind(uri: string): string {
  if (/\.(mp4|mov|m4v)$/i.test(uri)) return "video";
  if (/\.(mp3|m4a|wav|aac|ogg)$/i.test(uri)) return "audio";
  return "photo";
}

/**
 * Real exports put EXIF under `media_metadata.photo_metadata.exif_data[]` (or
 * the video equivalent), and the URI at the item level. Every field is
 * optional: screenshots and re-encoded media arrive with no EXIF at all.
 */
function extractMediaDetails(
  item: Record<string, unknown>,
  uri: string,
): { kind: string; lat: number | null; lon: number | null; exif: Record<string, unknown> | null } {
  const metadata = isRecord(item["media_metadata"]) ? item["media_metadata"] : {};
  const photo = isRecord(metadata["photo_metadata"]) ? metadata["photo_metadata"] : null;
  const video = isRecord(metadata["video_metadata"]) ? metadata["video_metadata"] : null;
  const kind = video ? "video" : photo ? "photo" : guessMediaKind(uri);

  const candidates: unknown[] = [];
  for (const group of [photo, video]) {
    if (!group) continue;
    if (Array.isArray(group["exif_data"])) candidates.push(...group["exif_data"]);
    if (isRecord(group["exif"])) candidates.push(group["exif"]);
    candidates.push(group);
  }
  candidates.push(item);

  let lat: number | null = null;
  let lon: number | null = null;
  let source: Record<string, unknown> | null = null;
  for (const candidate of candidates) {
    if (!isRecord(candidate)) continue;
    const nextLat = numberish(candidate["latitude"]);
    const nextLon = numberish(candidate["longitude"]);
    if (nextLat !== null && nextLon !== null) {
      lat = nextLat;
      lon = nextLon;
      source = candidate;
      break;
    }
    if (!source) source = candidate;
  }

  const exif: Record<string, unknown> = {};
  if (source) {
    const map: Record<string, string> = {
      lens_make: "camera_make",
      lens_model: "camera_model",
      iso: "iso",
      focal_length: "focal_length",
      aperture: "aperture",
      shutter_speed: "shutter_speed",
      date_time_original: "taken_at_original",
      software: "software",
      camera_position: "camera_position",
    };
    for (const [from, to] of Object.entries(map)) {
      if (source[from] !== undefined && source[from] !== "") exif[to] = source[from];
    }
  }
  if (lat !== null) exif["lat"] = lat;
  if (lon !== null) exif["lon"] = lon;

  return {
    kind,
    lat,
    lon,
    exif: Object.keys(exif).length > 0 ? exif : null,
  };
}

export const reelsAdapter = mediaCollectionAdapter({
  id: "ig.reels",
  dataset: "posts",
  file: /\/media\/(reels|igtv_videos)\.json$|\/(reels|igtv_videos)\.json$/i,
  keyHints: ["ig_reels_media", "ig_igtv_media", "media"],
  title: "Reels and IGTV",
  description: "Reels and long-form videos you published.",
  kind: "post",
  mediaKind: "mixed",
});

function numberish(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value))) return Number(value);
  return null;
}

export const postsAdapter = mediaCollectionAdapter({
  id: "ig.posts",
  dataset: "posts",
  file: /\/content\/posts(_\d+)?\.json$|\/posts(_\d+)?\.json$/i,
  keyHints: ["media", "posts"],
  title: "Posts",
  description: "Your feed posts, with captions and creation times.",
  kind: "post",
  mediaKind: "mixed",
});

export const storiesAdapter = mediaCollectionAdapter({
  id: "ig.stories",
  dataset: "stories",
  file: /\/content\/stories\.json$|\/stories\.json$/i,
  keyHints: ["media", "stories"],
  title: "Stories",
  description: "Stories you posted, including archived ones still in the export.",
  kind: "story_post",
  mediaKind: "mixed",
});

export const archivedPostsAdapter = mediaCollectionAdapter({
  id: "ig.archived_posts",
  dataset: "archived_posts",
  file: /\/archived_posts\.json$/i,
  keyHints: ["media", "archived"],
  title: "Archived posts",
  description: "Posts you moved to the archive rather than deleting.",
  kind: "post",
  mediaKind: "mixed",
});

export const deletedPostsAdapter = mediaCollectionAdapter({
  id: "ig.deleted_posts",
  dataset: "deleted_posts",
  file: /\/recently_deleted_content\.json$/i,
  keyHints: ["media", "deleted"],
  title: "Recently deleted",
  description: "Content Meta still lists as recently deleted.",
  kind: "post",
  mediaKind: "mixed",
});

export const profilePhotosAdapter = mediaCollectionAdapter({
  id: "ig.profile_photos",
  dataset: "profile_photos",
  file: /\/profile_photos\.json$/i,
  keyHints: ["media", "photos"],
  title: "Profile photos",
  description: "Profile photo history, when Meta includes it.",
  kind: "other",
  mediaKind: "photo",
});

export const notesAdapter: Adapter = {
  id: "ig.notes",
  version: "1",
  dataset: "misc",
  title: "Notes",
  description: "Notes you posted to your profile.",
  formats: ["json"],
  fixtures: ["notes-en"],
  match: (path) => /\/notes\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  parse(raw, ctx) {
    const rows = findArray(raw, ["notes", "note"]);
    const emit = emptyEmit();
    let parsed = 0;
    rows.forEach((row, index) => {
      const text = typeof row["title"] === "string" ? row["title"] : typeof row["note"] === "string" ? row["note"] : null;
      if (!text) return;
      simpleEvent(
        {
          ctx,
          pointer: `notes[${index}]`,
          kind: "note",
          dataset: "misc",
          ts: recordTimestampIso(row),
          text,
        },
        emit,
      );
      parsed += 1;
    });
    return { events: emit.events, entities: emit.entities, records: parsed };
  },
};
