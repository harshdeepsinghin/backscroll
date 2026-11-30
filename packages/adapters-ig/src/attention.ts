import type { Adapter, AdapterOutput, ParseContext } from "@backscroll/sdk";
import type { DatasetId, EventKind } from "@backscroll/schema";
import {
  accountName,
  emptyEmit,
  fieldValue,
  findArray,
  labeledFields,
  recordHref,
  recordText,
  recordTimestampIso,
  simpleEvent,
} from "./util.ts";

interface AttentionConfig {
  id: string;
  dataset: DatasetId;
  file: RegExp;
  keyHints: string[];
  title: string;
  description: string;
  kind: EventKind;
  /** Where the creator/account name lives. */
  targetSource: "title" | "author-field" | "media-owner" | "none";
  /** Which labelled field carries the interaction time, if not a direct timestamp. */
  timeHints?: string[];
  caveats?: string[];
}

/**
 * Likes, saves, views and story reactions all record *who* and *when* — never
 * *what*. The topic is therefore not in the record; the semantic layer has to
 * infer it from the author. The UI must never imply otherwise.
 */
function attentionAdapter(config: AttentionConfig): Adapter {
  return {
    id: config.id,
    version: "1",
    dataset: config.dataset,
    title: config.title,
    description: config.description,
    formats: ["json"],
    fixtures: [`${config.dataset}-en`, `${config.dataset}-hi`],
    caveats: config.caveats,
    match: (path) => config.file.test(path),
    emptyShape: () => ({ records: 0 }),
    parse(raw: unknown, ctx: ParseContext): AdapterOutput {
      const rows = findArray(raw, config.keyHints);
      const emit = emptyEmit();
      let parsed = 0;

      rows.forEach((row, index) => {
        const fields = labeledFields(row);

        let target: string | null = null;
        if (config.targetSource === "title") target = typeof row["title"] === "string" ? row["title"] : null;
        else if (config.targetSource === "author-field")
          target = fieldValue(fields, ["author", "account", "username", "name", "creator"]);
        else if (config.targetSource === "media-owner") {
          if (typeof row["media_owner"] === "string") target = row["media_owner"];
          const media = Array.isArray(row["media_list_data"]) ? row["media_list_data"][0] : null;
          if (!target && media && typeof media === "object") target = accountName(media as Record<string, unknown>);
        }

        let ts = recordTimestampIso(row);
        if (!ts && config.timeHints) {
          const hit = fields.find(
            (f) => f.timestamp !== null && config.timeHints?.some((h) => f.label.toLowerCase().includes(h)),
          );
          ts = hit ? recordTimestampIso({ timestamp: hit.timestamp }) : null;
        }

        const text = config.kind === "comment" || config.kind === "story_reaction" ? recordText(row) : null;

        simpleEvent(
          {
            ctx,
            pointer: `row[${index}]`,
            kind: config.kind,
            dataset: config.dataset,
            ts,
            target,
            text,
            url: recordHref(row),
          },
          emit,
        );
        parsed += 1;
      });

      return { events: emit.events, entities: emit.entities, records: parsed };
    },
  };
}

const NO_TOPIC_CAVEAT =
  "Meta records the account and the time, not the post. Topic analysis for this dataset is inferred from the creator, never read from the record.";

export const likesAdapter = attentionAdapter({
  id: "ig.likes",
  dataset: "likes",
  file: /\/liked_posts\.json$/i,
  keyHints: ["likes_media_likes", "liked_posts"],
  title: "Liked posts",
  description: "Posts you liked, with the account that made them and the time.",
  kind: "like_post",
  targetSource: "title",
  caveats: [NO_TOPIC_CAVEAT],
});

export const likedCommentsAdapter = attentionAdapter({
  id: "ig.liked_comments",
  dataset: "liked_comments",
  file: /\/liked_comments\.json$/i,
  keyHints: ["likes_comment_likes", "liked_comments"],
  title: "Liked comments",
  description: "Comments you liked.",
  kind: "like_comment",
  targetSource: "title",
});

export const savesAdapter = attentionAdapter({
  id: "ig.saves",
  dataset: "saves",
  file: /\/saved_posts\.json$/i,
  keyHints: ["saved_saved_media", "saved_posts"],
  title: "Saved posts",
  description: "Posts and reels you saved, with the account and the save time.",
  kind: "save_post",
  targetSource: "title",
  caveats: [NO_TOPIC_CAVEAT],
});

export const commentsAdapter = attentionAdapter({
  id: "ig.comments",
  dataset: "comments",
  file: /\/post_comments(_\d+)?\.json$/i,
  keyHints: ["comments_media_comments", "comments"],
  title: "Your comments",
  description: "Comments you wrote. This is one of the few datasets that contains your own words.",
  kind: "comment",
  targetSource: "media-owner",
});

export const storyLikesAdapter = attentionAdapter({
  id: "ig.story_likes",
  dataset: "story_likes",
  file: /\/story_likes\.json$/i,
  keyHints: ["story_likes"],
  title: "Story likes",
  description: "Stories you liked, by author and time.",
  kind: "story_like",
  targetSource: "title",
});

export const storyReactionsAdapter = attentionAdapter({
  id: "ig.story_reactions",
  dataset: "story_reactions",
  file: /\/story_reactions\.json$/i,
  keyHints: ["story_reactions"],
  title: "Story reactions",
  description: "Your quick reactions to stories, which include the emoji you sent.",
  kind: "story_reaction",
  targetSource: "title",
});

export const viewedPostsAdapter = attentionAdapter({
  id: "ig.viewed_posts",
  dataset: "viewed_posts",
  file: /\/posts_viewed\.json$/i,
  keyHints: ["impressions_history_posts_seen", "posts_viewed"],
  title: "Posts viewed",
  description: "Posts that appeared in your feed and were recorded as viewed.",
  kind: "view_post",
  targetSource: "author-field",
  timeHints: ["time", "date", "when"],
  caveats: [
    "Meta keeps a short retention window for views and does not log every view. Treat counts as a floor, not a total.",
    NO_TOPIC_CAVEAT,
  ],
});

export const watchedVideosAdapter = attentionAdapter({
  id: "ig.watched_videos",
  dataset: "watched_videos",
  file: /\/videos_watched\.json$/i,
  keyHints: ["impressions_history_videos_watched", "videos_watched"],
  title: "Reels and videos watched",
  description: "Videos recorded as watched, by creator and time.",
  kind: "watch_video",
  targetSource: "author-field",
  timeHints: ["time", "date", "when"],
  caveats: [
    "Meta keeps a short retention window for watches and does not log every view. Treat counts as a floor, not a total.",
    NO_TOPIC_CAVEAT,
  ],
});

export const savedCollectionsAdapter: Adapter = {
  id: "ig.saved_collections",
  version: "1",
  dataset: "saved_collections",
  title: "Saved collections",
  description: "The collections you organise saved posts into.",
  formats: ["json"],
  fixtures: ["saved_collections-en"],
  match: (path) => /\/saved_collections\.json$/i.test(path),
  emptyShape: () => ({ records: 0 }),
  parse(raw, ctx) {
    const rows = findArray(raw, ["saved_collections", "collections"]);
    const emit = emptyEmit();
    let parsed = 0;
    rows.forEach((row, index) => {
      const name = recordText(row);
      if (!name) return;
      simpleEvent(
        {
          ctx,
          pointer: `collections[${index}]`,
          kind: "other",
          dataset: "saved_collections",
          ts: recordTimestampIso(row),
          text: name,
          payload: { collection: name },
        },
        emit,
      );
      parsed += 1;
    });
    return { events: emit.events, entities: emit.entities, records: parsed };
  },
};
