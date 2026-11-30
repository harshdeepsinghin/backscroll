import { monthOf, share, type DeriveContext } from "./shared.ts";

export interface AdsSummary {
  adsViewed: number;
  adsClicked: number;
  advertisers: number;
  topAdvertisers: Array<{ name: string; views: number; clicks: number }>;
  withContact: string[];
  offMeta: Array<{ name: string; count: number }>;
  monthly: Array<{ month: string; ads: number; organic: number; adShare: number | null }>;
  adsPerActiveDay: number | null;
  offMetaTotal: number;
}

const ORGANIC_KINDS = new Set([
  "like_post",
  "save_post",
  "comment",
  "post",
  "story_post",
  "story_like",
  "view_post",
]);

export function deriveAds(ctx: DeriveContext): AdsSummary {
  const advertisers = new Map<string, { name: string; views: number; clicks: number }>();
  const monthly = new Map<string, { ads: number; organic: number }>();
  const withContact: string[] = [];
  const offMetaCounts = new Map<string, number>();
  let adsViewed = 0;
  let adsClicked = 0;

  for (const event of ctx.events) {
    const name = event.target_label?.trim();

    if (event.dataset === "ads_viewed") adsViewed += 1;
    if (event.dataset === "ads_clicked") adsClicked += 1;

    if ((event.dataset === "ads_viewed" || event.dataset === "ads_clicked") && name) {
      const entry = advertisers.get(name) ?? { name, views: 0, clicks: 0 };
      if (event.dataset === "ads_viewed") entry.views += 1;
      else entry.clicks += 1;
      advertisers.set(name, entry);
    }

    if (event.dataset === "advertisers_with_contact" && name) withContact.push(name);

    if (event.dataset === "off_meta_activity" && name) {
      offMetaCounts.set(name, (offMetaCounts.get(name) ?? 0) + 1);
    }

    if (event.ts_utc) {
      const bucket = monthly.get(monthOf(event.ts_utc)) ?? { ads: 0, organic: 0 };
      if (event.dataset === "ads_viewed" || event.dataset === "ads_clicked") bucket.ads += 1;
      else if (ORGANIC_KINDS.has(event.kind)) bucket.organic += 1;
      monthly.set(monthOf(event.ts_utc), bucket);
    }
  }

  const activeDays = new Set(
    ctx.events.map((e) => e.ts_utc?.slice(0, 10)).filter((d): d is string => Boolean(d)),
  ).size;

  const monthlyRows = [...monthly.entries()]
    .map(([month, counts]) => ({
      month,
      ads: counts.ads,
      organic: counts.organic,
      adShare: share(counts.ads, counts.ads + counts.organic),
    }))
    .sort((a, b) => a.month.localeCompare(b.month));

  const offMetaTotal = [...offMetaCounts.values()].reduce((a, b) => a + b, 0);

  return {
    adsViewed,
    adsClicked,
    advertisers: advertisers.size,
    topAdvertisers: [...advertisers.values()]
      .sort((a, b) => b.views + b.clicks - (a.views + a.clicks))
      .slice(0, 25),
    withContact: [...new Set(withContact)].sort(),
    offMeta: [...offMetaCounts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    monthly: monthlyRows,
    adsPerActiveDay: activeDays === 0 ? null : (adsViewed + adsClicked) / activeDays,
    offMetaTotal,
  };
}
