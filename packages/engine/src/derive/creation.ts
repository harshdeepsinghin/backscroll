import { guessLanguage } from "@backscroll/ingest";
import { hashtags, tokenize } from "../text.ts";
import { monthOf, share, type DeriveContext } from "./shared.ts";
import type { InterestsSummary } from "./interests.ts";

export interface CreationSummary {
  posts: number;
  stories: number;
  archived: number;
  deleted: number;
  profilePhotos: number;
  notes: number;
  monthly: Array<{ month: string; posts: number; stories: number }>;
  averageCaptionChars: number | null;
  averageCaptionWords: number | null;
  hashtagRate: number | null;
  topHashtags: Array<{ tag: string; count: number }>;
  captionLanguage: Array<{ lang: string; count: number; share: number | null }>;
  topCaptionTerms: Array<{ term: string; count: number }>;
  consumptionVsCreation: Array<{ category: string; consumed: number; created: number }>;
  postingWeekdays: number[];
}

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  Food: ["food", "recipe", "cook", "cooking", "eat", "eating", "restaurant", "biryani", "coffee", "cake", "chai", "dinner", "lunch"],
  Travel: ["travel", "trip", "beach", "mountain", "flight", "hotel", "city", "vacation", "trek", "goa"],
  "Fitness & health": ["gym", "workout", "run", "running", "health", "yoga", "fitness", "sleep", "diet", "protein"],
  Finance: ["money", "invest", "investing", "finance", "stock", "budget", "salary", "tax", "savings", "mutual"],
  Technology: ["code", "coding", "tech", "app", "ai", "software", "build", "design", "developer", "startup"],
  Learning: ["book", "books", "learn", "learning", "course", "study", "read", "reading", "exam", "class"],
  Entertainment: ["movie", "film", "song", "music", "show", "series", "concert", "netflix", "episode"],
  Fashion: ["outfit", "fashion", "style", "wear", "wearing", "dress", "shoes", "ootd"],
  "Design & art": ["art", "design", "draw", "drawing", "paint", "painting", "photo", "photography", "sketch"],
  News: ["news", "politics", "election", "protest", "government", "policy"],
};

export function deriveCreation(ctx: DeriveContext, interests: InterestsSummary): CreationSummary {
  const monthly = new Map<string, { posts: number; stories: number }>();
  const captions: string[] = [];
  const weekday = new Array<number>(7).fill(0);
  const langs = new Map<string, number>();
  const tags = new Map<string, number>();
  const terms = new Map<string, number>();
  let posts = 0;
  let stories = 0;
  let archived = 0;
  let deleted = 0;
  let profilePhotos = 0;
  let notes = 0;
  let withHashtags = 0;
  let captionChars = 0;

  for (const event of ctx.events) {
    const dataset = event.dataset;
    if (event.kind === "post") posts += 1;
    else if (event.kind === "story_post") stories += 1;
    else if (dataset === "archived_posts") archived += 1;
    else if (dataset === "deleted_posts") deleted += 1;
    else if (dataset === "profile_photos") profilePhotos += 1;
    else if (event.kind === "note") notes += 1;

    if (event.kind === "post" || event.kind === "story_post") {
      if (event.ts_utc) {
        const bucket = monthly.get(monthOf(event.ts_utc)) ?? { posts: 0, stories: 0 };
        if (event.kind === "post") bucket.posts += 1;
        else bucket.stories += 1;
        monthly.set(monthOf(event.ts_utc), bucket);
        const day = new Date(new Date(event.ts_utc).getTime() + ctx.offsetMinutes * 60_000);
        const index = day.getUTCDay();
        weekday[index] = (weekday[index] ?? 0) + 1;
      }
      if (event.text) {
        captions.push(event.text);
        captionChars += event.text.length;
        const lang = guessLanguage(event.text).lang;
        langs.set(lang, (langs.get(lang) ?? 0) + 1);
        const found = hashtags(event.text);
        if (found.length > 0) withHashtags += 1;
        for (const tag of found) tags.set(tag, (tags.get(tag) ?? 0) + 1);
        for (const token of tokenize(event.text)) terms.set(token, (terms.get(token) ?? 0) + 1);
      }
    }
  }

  const langTotal = [...langs.values()].reduce((a, b) => a + b, 0);
  const consumedCategories = new Map(interests.links.categories.map((c) => [c.category, c.count]));
  const createdByCategory = new Map<string, number>();
  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    let created = 0;
    for (const caption of captions) {
      const tokens = new Set(tokenize(caption));
      if (keywords.some((k) => tokens.has(k))) created += 1;
    }
    createdByCategory.set(category, created);
  }

  const categories = new Set([...consumedCategories.keys(), ...createdByCategory.keys()]);

  return {
    posts,
    stories,
    archived,
    deleted,
    profilePhotos,
    notes,
    monthly: [...monthly.entries()]
      .map(([month, counts]) => ({ month, ...counts }))
      .sort((a, b) => a.month.localeCompare(b.month)),
    averageCaptionChars: captions.length === 0 ? null : captionChars / captions.length,
    averageCaptionWords:
      captions.length === 0
        ? null
        : captions.reduce((n, c) => n + c.trim().split(/\s+/).filter(Boolean).length, 0) / captions.length,
    hashtagRate: share(withHashtags, captions.length),
    topHashtags: [...tags.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20),
    captionLanguage: [...langs.entries()]
      .map(([lang, count]) => ({ lang, count, share: share(count, langTotal) }))
      .sort((a, b) => b.count - a.count),
    topCaptionTerms: [...terms.entries()]
      .map(([term, count]) => ({ term, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20),
    consumptionVsCreation: [...categories]
      .map((category) => ({
        category,
        consumed: consumedCategories.get(category) ?? 0,
        created: createdByCategory.get(category) ?? 0,
      }))
      .sort((a, b) => b.consumed + b.created - (a.consumed + a.created)),
    postingWeekdays: weekday,
  };
}
