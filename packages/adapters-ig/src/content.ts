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

        const metadata = isRecord(row["media_metadata"]) ? row["media_metadata"] : null;
        if (metadata) {
          for (const [mediaKey, value] of Object.entries(metadata)) {
            if (!isRecord(value)) continue;
            const uri = typeof value["uri"] === "string" ? value["uri"] : null;
            if (!uri) continue;
            media.push({
              media_id: `m_${hash64(`${ctx.import_id}:${uri}`)}`,
              path: uri,
              kind: config.mediaKind === "mixed" ? guessMediaKind(uri) : config.mediaKind,
              taken_at: recordTimestampIso(value) ?? ts,
              lat: null,
              lon: null,
              exif: extractExif(value),
              event_id: event.event_id,
            });
            void mediaKey;
          }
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

function extractExif(value: Record<string, unknown>): Record<string, unknown> | null {
  const photo = isRecord(value["photo_metadata"]) ? value["photo_metadata"] : null;
  if (!photo) return null;
  const exif = isRecord(photo["exif"]) ? photo["exif"] : null;
  if (!exif) return null;
  const lat = numberish(exif["latitude"] ?? photo["latitude"]);
  const lon = numberish(exif["longitude"] ?? photo["longitude"]);
  const out: Record<string, unknown> = {};
  for (const key of ["camera_make", "camera_model", "iso", "focal_length", "exposure_time"]) {
    if (exif[key] !== undefined) out[key] = exif[key];
  }
  if (lat !== null) out["lat"] = lat;
  if (lon !== null) out["lon"] = lon;
  return Object.keys(out).length > 0 ? out : null;
}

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
