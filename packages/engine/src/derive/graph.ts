import { jaccard } from "../stats.ts";
import type { EventRow } from "@backscroll/schema";
import { countBy, monthOf, share, sortByTs, type DeriveContext } from "./shared.ts";

export interface GraphSummary {
  followers: number;
  following: number;
  mutuals: number;
  notFollowingBack: string[];
  fans: string[];
  notFollowingBackCount: number;
  fansCount: number;
  mutualNames: string[];
  blocked: number;
  closeFriends: number;
  followRequests: number;
  unfollowed: number;
  contacts: number;
  /** Monthly follows where Meta records a timestamp (following only). */
  followTimeline: Array<{ month: string; follows: number }>;
  /** Share of accounts you follow that you also interacted with. */
  interactionOverlap: number | null;
  followedNeverInteracted: string[];
  interactedNotFollowed: string[];
}

const INTERACTION_KINDS = new Set<EventRow["kind"]>([
  "like_post",
  "save_post",
  "comment",
  "story_like",
  "story_reaction",
  "view_post",
  "watch_video",
  "message_sent",
  "message_received",
]);

export function deriveGraph(ctx: DeriveContext): GraphSummary {
  const followerSet = new Set<string>();
  const followingSet = new Set<string>();
  let blocked = 0;
  let closeFriends = 0;
  let followRequests = 0;
  let unfollowed = 0;
  let contacts = 0;
  const unfollowedNames = new Set<string>();

  const follows: EventRow[] = [];

  for (const event of ctx.events) {
    const name = event.target_label?.trim();
    switch (event.kind) {
      case "follow":
        if (!name) break;
        if (event.direction === "in") followerSet.add(name);
        else if (event.direction === "out") {
          followingSet.add(name);
          if (event.ts_utc) follows.push(event);
        }
        break;
      case "unfollow":
        if (name) {
          unfollowedNames.add(name);
          unfollowed += 1;
        }
        break;
      case "block":
        blocked += 1;
        break;
      case "other":
        if (event.payload?.["relationship"] === "close_friend") closeFriends += 1;
        break;
      case "follow_request":
        followRequests += 1;
        break;
      case "contact":
        contacts += 1;
        break;
      default:
        break;
    }
  }

  for (const name of unfollowedNames) followingSet.delete(name);

  const mutuals = [...followingSet].filter((n) => followerSet.has(n));
  const notFollowingBack = [...followingSet].filter((n) => !followerSet.has(n));
  const fans = [...followerSet].filter((n) => !followingSet.has(n));

  const interacted = new Set<string>();
  for (const event of ctx.events) {
    if (INTERACTION_KINDS.has(event.kind) && event.target_label) interacted.add(event.target_label);
  }

  const followedNeverInteracted = [...followingSet].filter((n) => !interacted.has(n));
  const interactedNotFollowed = [...interacted].filter((n) => !followingSet.has(n) && !followerSet.has(n));

  const timelineCounts = countBy(
    follows.filter((f) => f.ts_utc),
    (f) => monthOf(f.ts_utc as string),
  );
  const followTimeline = [...timelineCounts.entries()]
    .map(([month, count]) => ({ month, follows: count }))
    .sort((a, b) => a.month.localeCompare(b.month));

  return {
    followers: followerSet.size,
    following: followingSet.size,
    mutuals: mutuals.length,
    notFollowingBack,
    fans,
    notFollowingBackCount: notFollowingBack.length,
    fansCount: fans.length,
    mutualNames: mutuals,
    blocked,
    closeFriends,
    followRequests,
    unfollowed,
    contacts,
    followTimeline,
    interactionOverlap: jaccard(followingSet, interacted),
    followedNeverInteracted,
    interactedNotFollowed,
  };
}

/** Following timestamps are sparse; return them in a stable order for charts. */
export function datedFollows(ctx: DeriveContext): EventRow[] {
  return sortByTs(ctx.events.filter((e) => e.kind === "follow" && e.direction === "out" && e.ts_utc));
}

export const graphShares = { share };
