import type { ImportResult } from "@backscroll/schema";
import {
  changepoints,
  monthsBetween,
  robustZ,
  twoSidedP,
  type Analysis,
} from "@backscroll/engine";
import { binomialP, clamp, dateLabel, monthLabel, pct, ratio, twoProportionP, welchP } from "./stats.ts";
import type { EvidenceSpec, Finding, Section, Tier } from "./types.ts";

export interface GenContext {
  analysis: Analysis;
  data: ImportResult;
  now: string;
}

interface Draft {
  generator: string;
  tier: Tier;
  section: Section;
  title: string;
  body: string;
  effect_size: number | null;
  n: number | null;
  window_a: Finding["window_a"];
  window_b: Finding["window_b"];
  p_value: number | null;
  evidence: EvidenceSpec;
  caveats?: string[];
}

const neg = (v: number) => (v < 0 ? -1 : 1);

export function generateFindings(ctx: GenContext): Draft[] {
  const out: Draft[] = [];
  const { analysis, data } = ctx;

  const eventById = new Map(data.events.map((e) => [e.event_id, e]));
  const months = monthsBetween(data.meta.window_start ?? "", data.meta.window_end ?? "");

  // ---------------------------------------------------------------- coverage
  const missing = analysis.coverage.entries.filter((e) => e.status === "absent");
  const important = new Set(["messages", "searches", "likes", "following", "followers", "ai_interest_categories"]);
  const importantMissing = missing.filter((e) => important.has(e.dataset));
  if (importantMissing.length > 0) {
    out.push({
      generator: "coverage.gap",
      tier: "fact",
      section: "coverage",
      title: `${importantMissing.length} of the datasets this app relies on are missing`,
      body: `Not present in this export: ${importantMissing.map((m) => m.title).join(", ")}. Sections that depend on them are shown as unavailable rather than as zero. Re-export as JSON with the date range set to all time to fill them in.`,
      effect_size: null,
      n: importantMissing.length,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Datasets the importer looked for and did not find.",
        datasets: importantMissing.map((m) => m.dataset),
        sql: "SELECT dataset, path, status FROM source_files WHERE status = 'absent'",
      },
      caveats: ["Absence means the file is not in this export, not that you did nothing."],
    });
  }

  const htmlOnly = analysis.coverage.entries.filter((e) => e.status === "html_only");
  if (htmlOnly.length > 0) {
    out.push({
      generator: "coverage.html",
      tier: "fact",
      section: "coverage",
      title: `${htmlOnly.length} datasets arrived as HTML only`,
      body: `${htmlOnly.map((e) => e.title).join(", ")} are not readable from an HTML export. Re-exporting as JSON is the only way to analyse them.`,
      effect_size: null,
      n: htmlOnly.length,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Files the importer could see but could not read.",
        datasets: htmlOnly.map((e) => e.dataset),
        sql: "SELECT dataset, path, status FROM source_files WHERE status = 'unsupported'",
      },
    });
  }

  // --------------------------------------------------------------- attention
  const top10 = analysis.attention.concentration?.top10Share ?? null;
  if (analysis.attention.creatorCount >= 10 && top10 !== null && top10 > 0.45) {
    const top = analysis.attention.creators.slice(0, 3).map((c) => c.name);
    out.push({
      generator: "attention.concentration",
      tier: "pattern",
      section: "attention",
      title: `${pct(top10)} of your recorded attention goes to ${Math.min(10, analysis.attention.creatorCount)} accounts`,
      body: `Across ${analysis.attention.totalSignals.toLocaleString()} recorded signals from ${analysis.attention.creatorCount.toLocaleString()} accounts, the ten highest-weighted creators account for ${pct(top10)}. The largest are ${top.join(", ")}. Weights: like ${analysis.attention.weights.like}, save ${analysis.attention.weights.save}, comment ${analysis.attention.weights.comment}, view ${analysis.attention.weights.view}.`,
      effect_size: top10,
      n: analysis.attention.totalSignals,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Signal counts per creator, weighted by the configured attention model.",
        datasets: ["likes", "saves", "comments", "viewed_posts", "watched_videos", "story_likes", "searches"],
        kinds: ["like_post", "save_post", "comment", "view_post", "watch_video", "story_like", "story_reaction", "search_profile"],
        sql: "SELECT target_label, COUNT(*) AS signals FROM events WHERE target_label IS NOT NULL AND kind IN ('like_post','save_post','comment','view_post','watch_video','story_like','story_reaction','search_profile') GROUP BY target_label ORDER BY signals DESC LIMIT 20",
      },
      caveats: ["Views and watches are recorded for a limited window, so the total is a floor."],
    });
  }

  if (analysis.attention.faded.length > 0) {
    const faded = analysis.attention.faded.slice(0, 5);
    out.push({
      generator: "attention.faded",
      tier: "fact",
      section: "attention",
      title: `${analysis.attention.faded.length} creators you followed closely have gone quiet`,
      body: `These accounts had at least three recorded signals but none in the last 90 days: ${faded.map((f) => `${f.name} (last ${dateLabel(f.last)})`).join(", ")}.`,
      effect_size: null,
      n: analysis.attention.faded.length,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Last recorded signal per creator.",
        datasets: ["likes", "saves", "viewed_posts", "watched_videos"],
        sql: "SELECT target_label, MAX(ts_utc) AS last_seen, COUNT(*) AS signals FROM events WHERE kind IN ('like_post','save_post','view_post','watch_video','story_like','story_reaction') GROUP BY target_label HAVING signals >= 3 ORDER BY last_seen ASC",
      },
      caveats: ["A quiet account may mean less recorded activity, not less interest."],
    });
  }

  // ------------------------------------------------------------------- graph
  if (analysis.graph.following >= 20) {
    const silent = analysis.graph.followedNeverInteracted.length;
    const silentShare = silent / Math.max(1, analysis.graph.following);
    out.push({
      generator: "graph.silent_follows",
      tier: "pattern",
      section: "relationships",
      title: `You follow ${analysis.graph.following.toLocaleString()} accounts and have no recorded interaction with ${silent.toLocaleString()} of them`,
      body: `${pct(silentShare)} of the accounts you follow never appear in your likes, saves, comments, story reactions, views or messages. Following is not the same as attention; this is the size of that gap in your archive.`,
      effect_size: silentShare,
      n: analysis.graph.following,
      window_a: { label: "Following", value: analysis.graph.following },
      window_b: { label: "With interaction", value: analysis.graph.following - silent },
      p_value: null,
      evidence: {
        summary: "Accounts you follow that never appear as an interaction target.",
        datasets: ["following", "likes", "saves", "comments", "messages"],
        kinds: ["follow", "like_post", "save_post", "comment", "message_sent", "message_received", "story_like", "story_reaction"],
        sql: "SELECT DISTINCT target_label FROM events WHERE kind = 'follow' AND direction = 'out' EXCEPT SELECT DISTINCT target_label FROM events WHERE target_label IS NOT NULL AND kind IN ('like_post','save_post','comment','message_sent','message_received','story_like','story_reaction')",
      },
      caveats: ["Interactions through views are under-recorded, so some of these may still be consumed."],
    });
  }

  // -------------------------------------------------------------- messages
  const initiation = analysis.messages.initiationShare;
  if (initiation !== null && analysis.messages.initiations >= 20) {
    const selfCount = Math.round(initiation * analysis.messages.initiations);
    const p = binomialP(selfCount, analysis.messages.initiations, 0.5);
    out.push({
      generator: "messages.initiation",
      tier: "pattern",
      section: "relationships",
      title:
        initiation >= 0.5
          ? `You sent the first message in ${pct(initiation)} of your conversations`
          : `${pct(1 - initiation)} of your conversations were opened by the other person`,
      body: `Counting a new conversation as the first message after a ${6}-hour gap, there were ${analysis.messages.initiations.toLocaleString()} conversation starts. ${selfCount.toLocaleString()} were yours.`,
      effect_size: initiation - 0.5,
      n: analysis.messages.initiations,
      window_a: { label: "Started by you", value: selfCount },
      window_b: { label: "Started by them", value: analysis.messages.initiations - selfCount },
      p_value: p,
      evidence: {
        summary: "First message of each conversation, and who sent it.",
        datasets: ["messages"],
        kinds: ["message_sent", "message_received"],
        sql: "SELECT thread_id, is_self, ts_utc FROM events WHERE kind IN ('message_sent','message_received') ORDER BY thread_id, ts_utc",
      },
      caveats: ["The gap threshold is a convention, not a fact about the conversation."],
    });
  }

  const s = analysis.messages.style;
  if (s.messages >= 100 && s.questionRate !== null) {
    out.push({
      generator: "messages.style",
      tier: "fact",
      section: "relationships",
      title: `Your messages average ${Math.round(s.averageChars ?? 0)} characters, with a question in ${pct(s.questionRate)}`,
      body: `Across ${s.messages.toLocaleString()} messages you sent: ${ratio(s.averageWords)} words on average, ${(s.emojiPerMessage ?? 0).toFixed(2)} emoji per message, ${pct(s.capsRate)} capitals, and a type-token ratio of ${(s.typeTokenRatio ?? 0).toFixed(2)}.`,
      effect_size: null,
      n: s.messages,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Style features computed from your sent messages only.",
        datasets: ["messages"],
        kinds: ["message_sent", "message_received"],
        sql: "SELECT text FROM messages WHERE is_self = TRUE AND text IS NOT NULL",
      },
    });
  }

  if (analysis.messages.medianReplyMinutes !== null && analysis.messages.received >= 50) {
    const minutes = analysis.messages.medianReplyMinutes;
    out.push({
      generator: "messages.reply_latency",
      tier: "fact",
      section: "relationships",
      title: `Your median reply time is ${formatMinutes(minutes)}`,
      body: `Half of your replies land within ${formatMinutes(minutes)} of the other person's message, counting only switches within seven days. ${analysis.messages.replyBuckets.map((b) => `${b.label}: ${b.count}`).join(" · ")}.`,
      effect_size: null,
      n: analysis.messages.received,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Gaps between a received message and your next message in the same thread.",
        datasets: ["messages"],
        kinds: ["message_sent", "message_received"],
        sql: "SELECT thread_id, ts_utc, is_self FROM events WHERE kind IN ('message_sent','message_received') ORDER BY thread_id, ts_utc",
      },
      caveats: ["Latency measures the export's timestamps, not how quickly you read a message."],
    });
  }

  if (analysis.messages.doubleTextRate !== null && analysis.messages.doubleTextRate > 0.2 && analysis.messages.sent >= 100) {
    out.push({
      generator: "messages.double_text",
      tier: "pattern",
      section: "relationships",
      title: `${pct(analysis.messages.doubleTextRate)} of your messages follow your own previous message`,
      body: `Of ${analysis.messages.sent.toLocaleString()} messages you sent, ${pct(analysis.messages.doubleTextRate)} came directly after another message from you, without a reply in between.`,
      effect_size: analysis.messages.doubleTextRate,
      n: analysis.messages.sent,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Consecutive messages from you in the same thread.",
        datasets: ["messages"],
        kinds: ["message_sent", "message_received"],
        sql: "SELECT thread_id, is_self, ts_utc FROM events WHERE kind IN ('message_sent','message_received') ORDER BY thread_id, ts_utc",
      },
    });
  }

  // Conversation change per thread
  for (const thread of analysis.messages.topThreads.slice(0, 6)) {
    if (thread.messages < Math.max(30, ctx.analysis.messages.initiations)) continue;
    const threadMonths = thread.monthly.map((row) => row.month);
    const counts = thread.monthly.map((row) => row.sent + row.received);
    const points = changepoints(counts, { minSize: 3 });
    const point = points[0];
    if (!point) continue;
    const before = counts.slice(0, point.index);
    const after = counts.slice(point.index);
    if (before.length < 3 || after.length < 3) continue;
    const test = welchP(after, before);
    if (!test) continue;
    const beforeMean = before.reduce((a, b) => a + b, 0) / before.length;
    const afterMean = after.reduce((a, b) => a + b, 0) / after.length;
    if (beforeMean < 2) continue;
    const change = (afterMean - beforeMean) / beforeMean;
    if (Math.abs(change) < 0.3) continue;
    const month = threadMonths[point.index] ?? threadMonths[threadMonths.length - 1] ?? "";
    out.push({
      generator: "messages.changepoint",
      tier: "pattern",
      section: "relationships",
      title: `Messages with ${thread.title} ${change < 0 ? "fell" : "rose"} ${pct(Math.abs(change))} around ${monthLabel(month)}`,
      body: `Monthly messages averaged ${ratio(beforeMean)} before and ${ratio(afterMean)} after. That is ${thread.messages.toLocaleString()} messages in total between ${dateLabel(thread.first)} and ${dateLabel(thread.last)}.`,
      effect_size: change,
      n: thread.messages,
      window_a: { label: "Before", value: beforeMean },
      window_b: { label: "After", value: afterMean },
      p_value: test.p,
      evidence: {
        summary: "Monthly message counts for this conversation.",
        datasets: ["messages"],
        kinds: ["message_sent", "message_received"],
        sql: `SELECT strftime(ts_utc, '%Y-%m') AS month, COUNT(*) FROM events WHERE target_label = '${escapeSql(thread.title)}' AND kind IN ('message_sent','message_received') GROUP BY month ORDER BY month`,
      },
      caveats: [
        "A changepoint marks where the level shifted, not why. Life events, a platform change or a change in exporting habits all look the same here.",
        "Monthly counts are small; the interval around this estimate is wide.",
      ],
    });
  }

  // ------------------------------------------------------------ interests
  const searchTests = emergingTerms(
    data,
    months,
    "search_keyword",
    analysis.interests.searches.topTerms.slice(0, 12).map((t) => t.term),
  );
  for (const test of searchTests) {
    out.push({
      generator: "interests.search_shift",
      tier: "pattern",
      section: "interests",
      title: `Searches for “${test.term}” ${test.change < 0 ? "fell" : "rose"} from ${pct(test.shareA, 1)} to ${pct(test.shareB, 1)}`,
      body: `Across ${test.totalA.toLocaleString()} searches in the earlier half of the export and ${test.totalB.toLocaleString()} in the later half, “${test.term}” appeared ${test.countA} and ${test.countB} times respectively.`,
      effect_size: test.shareB - test.shareA,
      n: test.countA + test.countB,
      window_a: { label: "Earlier share", value: test.shareA },
      window_b: { label: "Later share", value: test.shareB },
      p_value: test.p,
      evidence: {
        summary: "Searches containing this term, grouped by half of the export window.",
        datasets: ["searches"],
        kinds: ["search_keyword"],
        sql: `SELECT ts_utc, text FROM events WHERE kind = 'search_keyword' AND lower(text) LIKE '%${escapeSql(test.term)}%' ORDER BY ts_utc`,
      },
      caveats: ["Search history is limited to Meta's retention window, so the earlier half may be incomplete."],
    });
  }

  const domainTests = emergingDomains(data, months, analysis.interests.links.topDomains.slice(0, 10).map((d) => d.domain));
  for (const test of domainTests) {
    out.push({
      generator: "interests.link_shift",
      tier: "pattern",
      section: "interests",
      title: `Links to ${test.term} ${test.change < 0 ? "fell" : "rose"} from ${pct(test.shareA, 1)} to ${pct(test.shareB, 1)}`,
      body: `${test.countA} opens in the earlier half of the export, ${test.countB} in the later half, out of ${test.totalA.toLocaleString()} and ${test.totalB.toLocaleString()} link opens.`,
      effect_size: test.shareB - test.shareA,
      n: test.countA + test.countB,
      window_a: { label: "Earlier share", value: test.shareA },
      window_b: { label: "Later share", value: test.shareB },
      p_value: test.p,
      evidence: {
        summary: "Link history grouped by half of the export window.",
        datasets: ["link_history"],
        kinds: ["link_open"],
        sql: `SELECT ts_utc, url FROM events WHERE kind = 'link_open' AND url LIKE '%${escapeSql(test.term)}%' ORDER BY ts_utc`,
      },
    });
  }

  if (analysis.interests.links.categories.length > 0) {
    const top = analysis.interests.links.categories.slice(0, 5);
    out.push({
      generator: "interests.domain_mix",
      tier: "pattern",
      section: "interests",
      title: `Your link history is led by ${top[0]?.category}`,
      body: `${analysis.interests.links.total.toLocaleString()} link opens across ${analysis.interests.links.distinctDomains.toLocaleString()} domains. ${top.map((c) => `${c.category} ${pct(c.share)}`).join(", ")}. Categories come from a local domain list; nothing is fetched.`,
      effect_size: top[0]?.share ?? null,
      n: analysis.interests.links.total,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Link opens by domain and category.",
        datasets: ["link_history"],
        kinds: ["link_open"],
        sql: "SELECT url, COUNT(*) FROM events WHERE kind = 'link_open' GROUP BY url ORDER BY 2 DESC LIMIT 100",
      },
    });
  }

  // ----------------------------------------------------------------- mirror
  if (analysis.mirror.labels.length > 0) {
    const unexplained = analysis.mirror.labels.filter((l) => !l.supported);
    if (unexplained.length > 0) {
      out.push({
        generator: "mirror.unexplained",
        tier: "fact",
        section: "mirror",
        title: `${unexplained.length} of Meta's ${analysis.mirror.labels.length} interest labels have no supporting activity in your export`,
        body: `Meta says it knows these about you, but no search, link, caption, comment or message in the export mentions them: ${unexplained.slice(0, 8).map((l) => l.label).join(", ")}${unexplained.length > 8 ? ", and more" : ""}. Meta may have learned them elsewhere; they are unexplained here, not necessarily wrong.`,
        effect_size: unexplained.length / analysis.mirror.labels.length,
        n: analysis.mirror.labels.length,
        window_a: { label: "Supported", value: analysis.mirror.supportedCount },
        window_b: { label: "Unexplained", value: unexplained.length },
        p_value: null,
        evidence: {
          summary: "Meta's labels with the tokens that were (or were not) found in your own text.",
          datasets: ["ai_interest_categories", "recommended_topics", "ad_preferences"],
          labelSources: ["meta_ai_interest", "meta_topic", "meta_see_less", "meta_ad_pref"],
          sql: "SELECT source, label FROM labels WHERE source LIKE 'meta_%' ORDER BY label",
        },
        caveats: ["A label can be true without appearing in your text; this measures explainability, not accuracy."],
      });
    }
  }

  if (analysis.mirror.overlap !== null && analysis.mirror.labels.length > 0) {
    out.push({
      generator: "mirror.alignment",
      tier: "inference",
      section: "mirror",
      title: `Your own signals and Meta's labels overlap by ${pct(analysis.mirror.overlap)}`,
      body: `Token overlap between Meta's label vocabulary and the topics inferred from your searches, links and writing. Meta-only labels: ${analysis.mirror.metaOnly.slice(0, 4).join(", ") || "none"}. Yours-only topics: ${analysis.mirror.youOnly.slice(0, 4).join(", ") || "none"}.`,
      effect_size: analysis.mirror.overlap,
      n: analysis.mirror.labels.length,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Label token sets on both sides.",
        datasets: ["ai_interest_categories", "searches", "link_history"],
        labelSources: ["meta_ai_interest", "meta_topic", "meta_see_less", "meta_ad_pref"],
        sql: "SELECT source, label FROM labels WHERE source LIKE 'meta_%'",
      },
      caveats: ["Jaccard overlap on tokens is a coarse measure of alignment, not a measure of accuracy."],
    });
  }

  // ------------------------------------------------------------------- ads
  if (analysis.ads.withContact.length > 0) {
    out.push({
      generator: "ads.custom_audience",
      tier: "fact",
      section: "ads",
      title: `${analysis.ads.withContact.length} advertisers matched you through a contact list or identifier`,
      body: `${analysis.ads.withContact.slice(0, 8).join(", ")}${analysis.ads.withContact.length > 8 ? ", and more" : ""}. These are advertisers that told Meta they already had some way to reach you.`,
      effect_size: null,
      n: analysis.ads.withContact.length,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Advertisers listed in the custom-audience file.",
        datasets: ["advertisers_with_contact"],
        sql: "SELECT target_label FROM events WHERE dataset = 'advertisers_with_contact'",
      },
    });
  }

  if (analysis.ads.offMeta.length > 0) {
    out.push({
      generator: "ads.off_meta",
      tier: "fact",
      section: "ads",
      title: `${analysis.ads.offMeta.length} apps and websites sent your activity to Meta`,
      body: `${analysis.ads.offMeta.slice(0, 8).map((o) => o.name).join(", ")}${analysis.ads.offMeta.length > 8 ? ", and more" : ""}. This is activity that happened outside Instagram but was still reported.`,
      effect_size: null,
      n: analysis.ads.offMeta.length,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Off-Meta senders recorded in the export.",
        datasets: ["off_meta_activity"],
        sql: "SELECT target_label, COUNT(*) FROM events WHERE dataset = 'off_meta_activity' GROUP BY target_label",
      },
    });
  }

  if (analysis.ads.adsViewed + analysis.ads.adsClicked > 0) {
    const totalAds = analysis.ads.adsViewed + analysis.ads.adsClicked;
    out.push({
      generator: "ads.volume",
      tier: "fact",
      section: "ads",
      title: `${totalAds.toLocaleString()} ad impressions recorded across ${analysis.ads.advertisers.toLocaleString()} advertisers`,
      body: `${analysis.ads.adsViewed.toLocaleString()} viewed, ${analysis.ads.adsClicked.toLocaleString()} clicked. At ${ratio(analysis.ads.adsPerActiveDay)} recorded ads per active day. Ad logs are incomplete, so treat this as a floor.`,
      effect_size: null,
      n: totalAds,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Ad events by advertiser.",
        datasets: ["ads_viewed", "ads_clicked"],
        sql: "SELECT target_label, dataset, COUNT(*) FROM events WHERE dataset IN ('ads_viewed','ads_clicked') GROUP BY 1, 2",
      },
      caveats: ["Meta's ad log is limited to a retention window and does not include every impression."],
    });
  }

  // ---------------------------------------------------------------- rhythm
  if (analysis.rhythm.searchVsMessageShift !== null && Math.abs(analysis.rhythm.searchVsMessageShift) >= 1.5) {
    const shift = analysis.rhythm.searchVsMessageShift;
    out.push({
      generator: "rhythm.kind_shift",
      tier: "pattern",
      section: "rhythm",
      title: `Your searches land ${Math.abs(shift).toFixed(1)} hours ${shift > 0 ? "later" : "earlier"} in the day than your messages`,
      body: `Searches centre around ${formatHour(analysis.rhythm.meanHour)}, while messages have their own daily centre. Both are circular means, so an activity at 23:00 and 01:00 is treated as close.`,
      effect_size: shift / 12,
      n: analysis.rhythm.total,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Hour-of-day distribution per activity kind.",
        datasets: ["searches", "messages"],
        kinds: ["search_keyword", "search_profile", "search_hashtag", "message_sent", "message_received"],
        sql: "SELECT kind, ts_utc FROM events WHERE kind LIKE 'search_%' OR kind LIKE 'message_%'",
      },
      caveats: ["Timestamps are UTC in the store and shifted by your chosen timezone; the shift is not affected but the clock times are."],
    });
  }

  if (analysis.rhythm.lateNightShare !== null && analysis.rhythm.lateNightShare > 0.12) {
    out.push({
      generator: "rhythm.late_night",
      tier: "pattern",
      section: "rhythm",
      title: `${pct(analysis.rhythm.lateNightShare)} of your recorded activity happens between midnight and 6am`,
      body: `Out of ${analysis.rhythm.total.toLocaleString()} timestamped actions, ${pct(analysis.rhythm.lateNightShare)} fall in the small hours. Peak hour is ${String(analysis.rhythm.peakHour ?? 0).padStart(2, "0")}:00, peak day is ${weekdayName(analysis.rhythm.peakWeekday)}.`,
      effect_size: analysis.rhythm.lateNightShare,
      n: analysis.rhythm.total,
      window_a: null,
      window_b: null,
      p_value: null,
      evidence: {
        summary: "Activity counts by local weekday and hour.",
        datasets: ["all activity"],
        sql: "SELECT kind, ts_utc FROM events WHERE ts_utc IS NOT NULL",
      },
      caveats: ["Recorded activity is not screen time; a late-night event may be a queued action or a different timezone."],
    });
  }

  // ---------------------------------------------------------------- language
  const language = analysis.language.monthlyNonLatinShare.filter((m) => m.messages >= 20);
  if (language.length >= 4) {
    const half = Math.floor(language.length / 2);
    const first = language.slice(0, half);
    const second = language.slice(language.length - half);
    const countA = first.reduce((n, m) => n + Math.round((m.share ?? 0) * m.messages), 0);
    const totalA = first.reduce((n, m) => n + m.messages, 0);
    const countB = second.reduce((n, m) => n + Math.round((m.share ?? 0) * m.messages), 0);
    const totalB = second.reduce((n, m) => n + m.messages, 0);
    const p = twoProportionP(countA, totalA, countB, totalB);
    const shareA = totalA === 0 ? 0 : countA / totalA;
    const shareB = totalB === 0 ? 0 : countB / totalB;
    if (Math.abs(shareB - shareA) > 0.03) {
      out.push({
        generator: "language.drift",
        tier: "pattern",
        section: "language",
        title: `Non-Latin messaging moved from ${pct(shareA)} to ${pct(shareB)} of your messages`,
        body: `Comparing the earlier and later halves of the conversation history. Languages seen: ${analysis.language.messages.slice(0, 4).map((l) => `${l.lang} ${pct(l.share)}`).join(", ")}.`,
        effect_size: shareB - shareA,
        n: totalA + totalB,
        window_a: { label: "Earlier", value: shareA },
        window_b: { label: "Later", value: shareB },
        p_value: p,
        evidence: {
          summary: "Message language per month.",
          datasets: ["messages"],
          kinds: ["message_sent", "message_received"],
          sql: "SELECT strftime(ts_utc, '%Y-%m') AS month, lang, COUNT(*) FROM messages GROUP BY 1, 2 ORDER BY 1",
        },
      });
    }
  }

  // ---------------------------------------------------------------- creation
  const mismatch = analysis.creation.consumptionVsCreation.filter((c) => c.consumed >= 8 && c.created === 0)[0];
  if (mismatch) {
    out.push({
      generator: "creation.mismatch",
      tier: "pattern",
      section: "creation",
      title: `You open ${mismatch.consumed} ${mismatch.category} links but never post about the category`,
      body: `Link history contains ${mismatch.consumed} opens categorised as ${mismatch.category}; none of your ${analysis.creation.posts} posts mention words from that category. Consumption and creation measure different things, and here they diverge.`,
      effect_size: mismatch.consumed / Math.max(1, analysis.interests.links.total),
      n: analysis.creation.posts,
      window_a: { label: "Link opens", value: mismatch.consumed },
      window_b: { label: "Posts", value: mismatch.created },
      p_value: null,
      evidence: {
        summary: "Category counts from link history and post captions.",
        datasets: ["link_history", "posts"],
        kinds: ["link_open", "post", "story_post"],
        sql: "SELECT url FROM events WHERE kind = 'link_open'",
      },
      caveats: ["Captions rarely name a category directly, so creation counts are conservative."],
    });
  }

  if (analysis.creation.posts > 0 && analysis.creation.monthly.length > 0) {
    const counts = analysis.creation.monthly.map((m) => m.posts);
    const points = changepoints(counts, { minSize: 3 });
    const point = points[0];
    if (point && analysis.creation.posts >= 20) {
      const month = analysis.creation.monthly[point.index]?.month ?? "";
      const change = point.before === 0 ? 1 : (point.after - point.before) / point.before;
      out.push({
        generator: "creation.cadence",
        tier: "pattern",
        section: "creation",
        title: `Your posting cadence ${change < 0 ? "slowed" : "picked up"} around ${monthLabel(month)}`,
        body: `Monthly posts averaged ${ratio(point.before)} before and ${ratio(point.after)} after. ${analysis.creation.posts.toLocaleString()} posts in the export in total.`,
        effect_size: change,
        n: analysis.creation.posts,
        window_a: { label: "Before", value: point.before },
        window_b: { label: "After", value: point.after },
        p_value: null,
        evidence: {
          summary: "Posts per month.",
          datasets: ["posts"],
          kinds: ["post"],
          sql: "SELECT strftime(ts_utc, '%Y-%m') AS month, COUNT(*) FROM events WHERE kind = 'post' GROUP BY 1 ORDER BY 1",
        },
        caveats: ["Archived and deleted posts are counted separately and are not in this series."],
      });
    }
  }

  // --------------------------------------------------------------- anomalies
  const monthlyTotals = analysis.totals.byMonth.map((m) => m.count);
  const lastMonth = analysis.totals.byMonth[analysis.totals.byMonth.length - 1];
  const seriesWithoutLast = monthlyTotals.slice(0, -1);
  if (lastMonth && seriesWithoutLast.length >= 6) {
    const z = robustZ(lastMonth.count, seriesWithoutLast);
    if (z !== null && Math.abs(z) >= 3) {
      const med = [...seriesWithoutLast].sort((a, b) => a - b)[Math.floor(seriesWithoutLast.length / 2)] ?? 1;
      out.push({
        generator: "totals.anomaly",
        tier: "pattern",
        section: "coverage",
        title: `${monthLabel(lastMonth.month)} had ${ratio(lastMonth.count / Math.max(1, med))}× your typical month`,
        body: `${lastMonth.count.toLocaleString()} recorded events against a median of ${med.toLocaleString()}. A robust z-score of ${z.toFixed(1)}. This can be genuine activity or a change in what the export captured.`,
        effect_size: z / 3,
        n: lastMonth.count,
        window_a: { label: "Typical month", value: med },
        window_b: { label: lastMonth.month, value: lastMonth.count },
        p_value: twoSidedP(z),
        evidence: {
          summary: "Event counts per month.",
          datasets: ["all activity"],
          sql: "SELECT strftime(ts_utc, '%Y-%m') AS month, COUNT(*) FROM events GROUP BY 1 ORDER BY 1",
        },
        caveats: ["The final month in an export is often partial, which can make it look unusual."],
      });
    }
  }

  void eventById;
  void neg;
  return out;
}

interface TermShift {
  term: string;
  countA: number;
  countB: number;
  totalA: number;
  totalB: number;
  shareA: number;
  shareB: number;
  change: number;
  p: number;
}

function emergingTerms(data: ImportResult, months: string[], kind: string, terms: string[]): TermShift[] {
  const events = data.events.filter((e) => e.kind === kind && e.text && e.ts_utc);
  // Split over the months this signal actually covers. Retention windows differ
  // per dataset, so the global export window would compare empty months to full
  // ones and manufacture a trend.
  const signalMonths = [...new Set(events.map((e) => (e.ts_utc as string).slice(0, 7)))].sort();
  if (signalMonths.length < 4) return [];
  const half = Math.ceil(signalMonths.length / 2);
  const early = new Set(signalMonths.slice(0, half));
  const late = new Set(signalMonths.slice(half));
  let totalEarly = 0;
  let totalLate = 0;
  for (const e of events) {
    const month = (e.ts_utc ?? "").slice(0, 7);
    if (early.has(month)) totalEarly += 1;
    else if (late.has(month)) totalLate += 1;
  }
  void months;
  if (totalEarly < 10 || totalLate < 10) return [];

  const out: TermShift[] = [];
  for (const term of terms) {
    let countA = 0;
    let countB = 0;
    for (const e of events) {
      if (!(e.text ?? "").toLowerCase().includes(term)) continue;
      const month = (e.ts_utc ?? "").slice(0, 7);
      if (early.has(month)) countA += 1;
      else if (late.has(month)) countB += 1;
    }
    if (countA + countB < 8) continue;
    const shareA = countA / totalEarly;
    const shareB = countB / totalLate;
    if (Math.abs(shareB - shareA) < 0.01) continue;
    const p = twoProportionP(countA, totalEarly, countB, totalLate);
    if (p === null) continue;
    out.push({ term, countA, countB, totalA: totalEarly, totalB: totalLate, shareA, shareB, change: shareB - shareA, p });
  }
  return out.slice(0, 4);
}

function emergingDomains(data: ImportResult, months: string[], domains: string[]): TermShift[] {
  const links = data.events.filter((e) => e.kind === "link_open" && e.url && e.ts_utc);
  const signalMonths = [...new Set(links.map((e) => (e.ts_utc as string).slice(0, 7)))].sort();
  if (signalMonths.length < 4) return [];
  const half = Math.ceil(signalMonths.length / 2);
  const early = new Set(signalMonths.slice(0, half));
  const late = new Set(signalMonths.slice(half));
  void months;
  let totalEarly = 0;
  let totalLate = 0;
  for (const e of links) {
    const month = (e.ts_utc ?? "").slice(0, 7);
    if (early.has(month)) totalEarly += 1;
    else if (late.has(month)) totalLate += 1;
  }
  if (totalEarly < 8 || totalLate < 8) return [];

  const out: TermShift[] = [];
  for (const domain of domains) {
    let countA = 0;
    let countB = 0;
    for (const e of links) {
      if (!(e.url ?? "").includes(domain)) continue;
      const month = (e.ts_utc ?? "").slice(0, 7);
      if (early.has(month)) countA += 1;
      else if (late.has(month)) countB += 1;
    }
    if (countA + countB < 5) continue;
    const shareA = countA / totalEarly;
    const shareB = countB / totalLate;
    const p = twoProportionP(countA, totalEarly, countB, totalLate);
    if (p === null) continue;
    out.push({ term: domain, countA, countB, totalA: totalEarly, totalB: totalLate, shareA, shareB, change: shareB - shareA, p });
  }
  return out.sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 3);
}

function formatMinutes(value: number): string {
  if (value < 1) return "under a minute";
  if (value < 60) return `${Math.round(value)} minutes`;
  const hours = value / 60;
  if (hours < 24) return `${hours.toFixed(1)} hours`;
  return `${(hours / 24).toFixed(1)} days`;
}

function formatHour(value: number | null): string {
  if (value === null) return "an unknown hour";
  const hour = Math.round(value) % 24;
  return `${String(hour).padStart(2, "0")}:00`;
}

function weekdayName(index: number | null): string {
  if (index === null) return "unknown";
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][index] ?? "unknown";
}

function escapeSql(value: string): string {
  return value.replace(/'/g, "''");
}

export function scoreFinding(finding: Finding): number {
  const effect = finding.effect_size === null ? 0.35 : clamp(Math.abs(finding.effect_size), 0, 2);
  const sufficiency = Math.log10((finding.n ?? 10) + 10) / 2;
  const confidence = finding.q_value === null ? 0.55 : 1 - finding.q_value;
  const boost = finding.tier === "fact" ? 1.15 : 1;
  return effect * sufficiency * confidence * boost;
}
