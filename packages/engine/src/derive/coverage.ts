import type { DatasetId } from "@backscroll/schema";
import type { DeriveContext } from "./shared.ts";

export interface CoverageError {
  path: string;
  status: string;
  error: string | null;
}

export interface CoverageEntry {
  dataset: DatasetId;
  title: string;
  status: "present" | "partial" | "absent" | "html_only";
  files: number;
  records: number;
  errors: CoverageError[];
  caveats: string[];
}

export interface CoverageSummary {
  entries: CoverageEntry[];
  present: number;
  absent: number;
  partial: number;
  htmlOnly: number;
  score: number;
}

const TITLES: Partial<Record<DatasetId, string>> = {
  profile: "Profile",
  devices: "Devices",
  locations_of_interest: "Inferred locations",
  login_activity: "Login activity",
  profile_changes: "Profile and privacy changes",
  followers: "Followers",
  following: "Following",
  close_friends: "Close friends",
  blocked: "Blocked accounts",
  recently_unfollowed: "Recently unfollowed",
  follow_requests: "Follow requests",
  removed_suggestions: "Removed suggestions",
  contacts: "Synced contacts",
  likes: "Liked posts",
  liked_comments: "Liked comments",
  saves: "Saved posts",
  saved_collections: "Saved collections",
  comments: "Your comments",
  story_likes: "Story likes",
  story_reactions: "Story reactions",
  posts: "Posts",
  stories: "Stories",
  archived_posts: "Archived posts",
  deleted_posts: "Recently deleted",
  profile_photos: "Profile photos",
  messages: "Direct messages",
  searches: "Searches",
  viewed_posts: "Posts viewed",
  watched_videos: "Videos watched",
  ads_viewed: "Ads viewed",
  ads_clicked: "Ads clicked",
  advertisers_with_contact: "Advertisers with your contact info",
  ad_preferences: "Ad categories",
  ai_interest_categories: "Interest categories",
  recommended_topics: "Recommended topics",
  see_less_topics: "Topics you see less of",
  off_meta_activity: "Off-Meta activity",
  link_history: "Link history",
  insights: "Creator insights",
  shopping: "Shopping",
  threads: "Threads",
  misc: "Notes",
};

const CAVEATS: Partial<Record<DatasetId, string[]>> = {
  viewed_posts: ["Meta keeps a short retention window and does not log every view."],
  watched_videos: ["Meta keeps a short retention window and does not log every watch."],
  likes: ["The record contains the author and time, not the post."],
  saves: ["The record contains the author and time, not the post."],
  followers: ["Meta sometimes ships an incomplete follower list."],
  recently_unfollowed: ["Only the recent retention window is included."],
  ads_viewed: ["Ad impressions are logged for a limited window and are incomplete."],
  contacts: ["Contains other people's personal data; phone numbers are never stored."],
  login_activity: ["IP addresses and locations are security-sensitive and stay on-device."],
  messages: ["Display names are not usernames; linking them is probabilistic."],
};

export function deriveCoverage(ctx: DeriveContext): CoverageSummary {
  const byDataset = new Map<DatasetId, CoverageEntry>();

  for (const source of ctx.data.sources) {
    if (!source.dataset) continue;
    const existing = byDataset.get(source.dataset) ?? {
      dataset: source.dataset,
      title: TITLES[source.dataset] ?? source.dataset,
      status: "absent" as const,
      files: 0,
      records: 0,
      errors: [],
      caveats: CAVEATS[source.dataset] ?? [],
    };
    existing.files += source.status === "absent" ? 0 : 1;
    existing.records += source.records;
    if (source.status !== "ok" && source.status !== "absent") {
      existing.errors.push({ path: source.path, status: source.status, error: source.error });
    }
    byDataset.set(source.dataset, existing);
  }

  const entries = [...byDataset.values()].map((entry) => {
    const errors = entry.errors;
    const hasOk = errors.length === 0 && entry.files > 0;
    const onlyHtml = errors.length > 0 && errors.every((e) => e.status === "unsupported");
    const status: CoverageEntry["status"] = hasOk
      ? "present"
      : entry.files === 0 && errors.length === 0
        ? "absent"
        : onlyHtml
          ? "html_only"
          : "partial";
    return { ...entry, status };
  });

  entries.sort((a, b) => {
    const rank = (s: CoverageEntry["status"]) => (s === "present" ? 0 : s === "partial" ? 1 : s === "html_only" ? 2 : 3);
    return rank(a.status) - rank(b.status) || a.title.localeCompare(b.title);
  });

  const present = entries.filter((e) => e.status === "present").length;
  const partial = entries.filter((e) => e.status === "partial").length;
  const htmlOnly = entries.filter((e) => e.status === "html_only").length;
  const absent = entries.filter((e) => e.status === "absent").length;
  const denom = entries.length || 1;

  return {
    entries,
    present,
    partial,
    htmlOnly,
    absent,
    score: present / denom,
  };
}
