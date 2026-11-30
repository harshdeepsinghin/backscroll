#!/usr/bin/env node
/**
 * Synthetic Instagram export generator.
 *
 * Creates a realistic archive for development: split message files, localised
 * labels, mojibake, concentrated attention, a few statistical shifts and the
 * datasets the app's analyses depend on. Deterministic for a given seed.
 *
 * Usage:
 *   node tools/fixture-gen/src/index.mjs --out ./fixtures/generated --locale hi
 */

import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";

const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const outDir = getArg("out", "./fixtures/generated");
const locale = getArg("locale", "en");
const seed = Number(getArg("seed", "7"));
const handle = getArg("handle", "meera.k");
const displayName = locale === "hi" ? "मीरा" : "Meera";
const days = Number(getArg("days", "730"));

let state = seed >>> 0;
const random = () => {
  state += 0x6d2b79f5;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(random() * list.length)];
const int = (min, max) => Math.floor(random() * (max - min + 1)) + min;
const chance = (p) => random() < p;

const END = new Date("2026-11-20T00:00:00Z").getTime();
const START = END - days * 86400_000;

/** Weighted hour of day: evenings heavy, small late-night tail. */
function weightedHour() {
  // UTC hours chosen so that a typical IST evening lands in the evening, and
  // only a small tail falls after midnight locally.
  const r = random();
  if (r < 0.05) return int(19, 23);
  if (r < 0.28) return int(4, 9);
  if (r < 0.55) return int(10, 14);
  return int(15, 18);
}

function activityTime(dayIndex, bias = 0) {
  const base = START + dayIndex * 86400_000;
  const hour = (weightedHour() + bias + 24) % 24;
  return Math.floor((base + hour * 3600_000 + int(0, 3599) * 1000) / 1000);
}

const mojibake = (value) => {
  const bytes = new TextEncoder().encode(value);
  let out = "";
  for (const b of bytes) out += String.fromCharCode(b);
  return out;
};
const localise = (value) => (locale === "hi" ? mojibake(value) : value);

const CREATORS = [
  { name: "theslowloaf", topic: "Food" },
  { name: "bakewithasha", topic: "Food" },
  { name: "rupikaur", topic: "Food" },
  { name: "zerodha.varsity", topic: "Finance" },
  { name: "moneymind", topic: "Finance" },
  { name: "investing.simplified", topic: "Finance" },
  { name: "wanderlust.isha", topic: "Travel" },
  { name: "goa.diaries", topic: "Travel" },
  { name: "thefitbrownie", topic: "Fitness" },
  { name: "yoga.with.neha", topic: "Fitness" },
  { name: "designbykai", topic: "Design" },
  { name: "typejournal", topic: "Design" },
  { name: "code.daily", topic: "Technology" },
  { name: "buildinpublic", topic: "Technology" },
  { name: "cricketnow", topic: "Cricket" },
  { name: "matchday", topic: "Cricket" },
  { name: "quietframes", topic: "Photography" },
  { name: "indie.films", topic: "Film" },
  { name: "bookish.ravi", topic: "Books" },
  { name: "safarnama", topic: "Travel" },
];

const SEARCHES = [
  { q: "sourdough starter", weight: 6, trend: 0.02 },
  { q: "sourdough bread recipe", weight: 5, trend: 0.03 },
  { q: "best mutual funds", weight: 3, trend: 0.01 },
  { q: "personal finance basics", weight: 3, trend: 0.015 },
  { q: "index funds vs etf", weight: 2, trend: 0.005 },
  { q: "goa trip itinerary", weight: 4, trend: -0.01 },
  { q: "cheap flights goa", weight: 2, trend: -0.005 },
  { q: "gym plan for beginners", weight: 3, trend: 0.01 },
  { q: "how to make cold brew", weight: 3, trend: 0.015 },
  { q: "hinglish captions", weight: 2, trend: 0.005 },
  { q: "design portfolio ideas", weight: 2, trend: 0.01 },
  { q: "cricket score", weight: 4, trend: -0.02 },
  { q: "book recommendations", weight: 2, trend: 0.005 },
  { q: "cafes near me", weight: 3, trend: 0 },
  { q: "budget spreadsheet", weight: 2, trend: 0.01 },
  { q: "weekend treks near pune", weight: 2, trend: 0.005 },
];

const DOMAINS = [
  { url: "https://www.bbc.com/news/world", category: "News" },
  { url: "https://www.thehindu.com/news/national/", category: "News" },
  { url: "https://zerodha.com/varsity/module/mutual-funds/", category: "Finance" },
  { url: "https://www.moneycontrol.com/markets/", category: "Finance" },
  { url: "https://www.makemytrip.com/flights/goa/", category: "Travel" },
  { url: "https://www.booking.com/hotels/goa", category: "Travel" },
  { url: "https://www.seriouseats.com/sourdough", category: "Food" },
  { url: "https://www.bbcgoodfood.com/recipes/sourdough", category: "Food" },
  { url: "https://www.healthline.com/nutrition/protein", category: "Fitness & health" },
  { url: "https://www.strava.com/activities", category: "Fitness & health" },
  { url: "https://github.com/trending", category: "Technology" },
  { url: "https://news.ycombinator.com/", category: "Technology" },
  { url: "https://www.behance.net/galleries", category: "Design & art" },
  { url: "https://dribbble.com/shots", category: "Design & art" },
  { url: "https://www.imdb.com/title/tt0111161/", category: "Entertainment" },
  { url: "https://letterboxd.com/films/", category: "Entertainment" },
  { url: "https://in.indeed.com/jobs", category: "Careers" },
  { url: "https://www.coursera.org/learn/learning-how-to-learn", category: "Learning" },
  { url: "https://en.wikipedia.org/wiki/Sourdough", category: "Reference" },
  { url: "https://www.amazon.in/s?k=sourdough", category: "Shopping" },
];

const ADVERTISERS = [
  "Nykaa", "Zomato", "Swiggy", "Flipkart", "Myntra", "Groww", "Zerodha", "Byju's",
  "MakeMyTrip", "boAt", "Mamaearth", "Cred", "Airbnb", "Samsung", "Lenskart",
];

const files = {};
const put = (path, value) => {
  files[path] = JSON.stringify(value, null, 0);
};

const root = `instagram-${handle.replace(/\./g, "")}-2026-11-20-abc123`;

put(`${root}/personal_information/personal_information/personal_information.json`, {
  profile_user: [
    {
      title: "",
      string_map_data: {
        Name: { value: localise(displayName) },
        Username: { value: handle },
        Email: { value: "meera@example.invalid" },
        "Phone Number": { value: "+91 90000 00000" },
        Bio: { value: localise("sourdough, spreadsheets, long walks") },
        "Date of Birth": { value: "1997-04-12" },
      },
    },
  ],
});

const followers = CREATORS.slice(0, 14).map((creator) => creator.name);
const following = [...CREATORS.slice(0, 17).map((c) => c.name), "quietframes", "safarnama"];
put(`${root}/connections/followers_and_following/followers_1.json`, {
  relationships_followers: followers.map((name) => ({
    title: "",
    string_list_data: [{ href: `https://www.instagram.com/${name}`, value: name }],
  })),
});
put(`${root}/connections/followers_and_following/following.json`, {
  relationships_following: following.map((name, i) => ({
    title: name,
    string_list_data: [{ href: `https://www.instagram.com/${name}`, value: name, timestamp: 1690000000 + i * 86400 * 11 }],
  })),
});
put(`${root}/connections/followers_and_following/close_friends.json`, {
  relationships_close_friends: ["theslowloaf", "wanderlust.isha", "bookish.ravi"].map((name) => ({
    title: name,
    string_list_data: [{ value: name }],
  })),
});
put(`${root}/connections/followers_and_following/blocked_profiles.json`, {
  relationships_blocked_profiles: [{ title: "spam.account", string_list_data: [{ value: "spam.account" }] }],
});

const likes = [];
const saves = [];
const storyLikes = [];
const reactions = [];
const views = [];
const watches = [];
const searches = [];
const profileSearches = [];
const hashtagSearches = [];
const links = [];
const adsViewed = [];
const adsClicked = [];
const posts = [];
const stories = [];
const comments = [];

const totalDays = Math.floor(days);
for (let day = 0; day < totalDays; day += 1) {
  const progress = day / totalDays;

  // Attention: a few creators dominate, and interest shifts over time.
  const likeCount = chance(0.55) ? int(0, 6) : 0;
  for (let i = 0; i < likeCount; i += 1) {
    const creator = weightedCreator(progress);
    likes.push({
      title: creator.name,
      string_list_data: [{ href: `https://www.instagram.com/p/${creator.name.replace(/\W/g, "")}${day}${i}`, timestamp: activityTime(day) }],
    });
  }
  if (chance(0.16)) {
    const creator = weightedCreator(progress);
    saves.push({
      title: creator.name,
      string_map_data: {
        [locale === "hi" ? "सहेजा गया" : "Saved on"]: {
          href: `https://www.instagram.com/p/${creator.name.replace(/\W/g, "")}s${day}`,
          timestamp: activityTime(day, 1),
        },
      },
    });
  }
  if (chance(0.1)) {
    const creator = pick(CREATORS.slice(0, 10));
    storyLikes.push({ title: creator.name, string_list_data: [{ href: `https://www.instagram.com/stories/${creator.name}`, timestamp: activityTime(day) }] });
  }
  if (chance(0.18)) {
    const creator = pick(CREATORS.slice(0, 12));
    reactions.push({ title: creator.name, string_list_data: [{ value: pick(["❤️", "😂", "🔥", "👏", "😮"]), timestamp: activityTime(day, 0) }] });
  }
  const viewCount = chance(0.7) ? int(0, 9) : 0;
  for (let i = 0; i < viewCount; i += 1) {
    views.push({
      string_map_data: {
        Author: { value: weightedCreator(progress).name },
        Time: { timestamp: activityTime(day, 0) },
      },
    });
  }
  const watchCount = chance(0.6) ? int(0, 7) : 0;
  for (let i = 0; i < watchCount; i += 1) {
    watches.push({
      string_map_data: {
        Author: { value: weightedCreator(progress).name },
        Time: { timestamp: activityTime(day, 2) },
      },
    });
  }

  const searchesToday = chance(0.7) ? int(1, 3) : 0;
  for (let s = 0; s < searchesToday; s += 1) {
    const entry = pick(SEARCHES);
    const rising = /sourdough|personal finance/.test(entry.q);
    const falling = /cricket/.test(entry.q);
    const probability = rising ? 0.04 + progress * 0.9 : falling ? 0.6 - progress * 0.5 : 0.5;
    if (chance(Math.max(0.02, Math.min(0.96, probability)))) {
      searches.push({
        string_map_data: {
          Search: { value: localise(entry.q) },
          Time: { timestamp: activityTime(day, 0) },
        },
      });
    }
  }
  if (chance(0.12)) {
    profileSearches.push({
      title: pick(CREATORS).name,
      string_list_data: [{ href: "https://www.instagram.com/", timestamp: activityTime(day, 0) }],
    });
  }
  if (chance(0.08)) {
    hashtagSearches.push({
      string_map_data: {
        Query: { value: pick(["#sourdough", "#goa", "#mutualfunds", "#design", "#cricket"]) },
        Time: { timestamp: activityTime(day, 0) },
      },
    });
  }

  if (chance(0.3)) {
    const domain = pick(DOMAINS);
    links.push({ title: domain.url, string_list_data: [{ timestamp: activityTime(day) }] });
  }

  const adCount = chance(0.5) ? int(0, 5) : 0;
  for (let i = 0; i < adCount; i += 1) {
    adsViewed.push({
      string_map_data: {
        Advertiser: { value: pick(ADVERTISERS) },
        Time: { timestamp: activityTime(day, 0) },
      },
    });
  }
  if (chance(0.04)) {
    adsClicked.push({
      string_map_data: {
        Advertiser: { value: pick(ADVERTISERS) },
        Time: { timestamp: activityTime(day, 0) },
      },
    });
  }

  if (chance(0.05)) {
    posts.push({
      title: localise(pick([
        "sourdough number 12, finally happy with the crumb",
        "a quiet weekend in goa",
        "spreadsheet sunday: finally tracked every rupee",
        "notes from a week of morning walks",
        "trying to write more in Hindi and English in the same sentence",
      ])),
      creation_timestamp: activityTime(day, 0),
      media_metadata: {},
    });
  }
  if (chance(0.14)) {
    stories.push({ title: localise("today"), creation_timestamp: activityTime(day, 0), media_metadata: {} });
  }
  if (chance(0.05)) {
    comments.push({
      string_list_data: [
        {
          href: `https://www.instagram.com/p/c${day}`,
          value: localise(pick([
            "this recipe changed my Sundays",
            "saving this for the weekend",
            "कितना अच्छा लिखा है",
            "yaar yeh too good hai",
            "need the full method please",
          ])),
          timestamp: activityTime(day, 1),
        },
      ],
    });
  }
}

function weightedCreator(progress) {
  // Sourdough and finance rise, cricket fades: creates real shifts to discover.
  const weights = CREATORS.map((creator, index) => {
    const base = index < 4 ? 5 : index < 8 ? 2 : 1;
    let factor = 1;
    if (creator.topic === "Food") factor += progress * 1.6;
    if (creator.topic === "Finance") factor += progress * 1.2;
    if (creator.topic === "Cricket") factor -= progress * 0.7;
    if (creator.topic === "Travel") factor += Math.sin(progress * 6) * 0.2;
    return Math.max(0.1, base * factor);
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let target = random() * total;
  for (let i = 0; i < weights.length; i += 1) {
    target -= weights[i];
    if (target <= 0) return CREATORS[i];
  }
  return CREATORS[0];
}

put(`${root}/your_instagram_activity/likes/liked_posts.json`, { likes_media_likes: likes });
put(`${root}/your_instagram_activity/saved/saved_posts.json`, { saved_saved_media: saves });
put(`${root}/your_instagram_activity/story_interactions/story_likes.json`, { story_likes: storyLikes });
put(`${root}/your_instagram_activity/story_interactions/story_reactions.json`, { story_reactions: reactions });
put(`${root}/your_instagram_activity/comments/post_comments_1.json`, { comments_media_comments: comments });
put(`${root}/your_instagram_activity/ads_information/ads_and_topics/posts_viewed.json`, { impressions_history_posts_seen: views });
put(`${root}/your_instagram_activity/ads_information/ads_and_topics/videos_watched.json`, { impressions_history_videos_watched: watches });
put(`${root}/your_instagram_activity/searches/word_and_phrase_history.json`, { search_history: searches });
put(`${root}/your_instagram_activity/searches/profile_searches.json`, { recent_searches: profileSearches });
put(`${root}/your_instagram_activity/searches/hashtag_searches.json`, { searches: hashtagSearches });
put(`${root}/logged_information/link_history/link_history.json`, { link_history: links });
put(`${root}/ads_information/ads_and_topics/ads_viewed.json`, { impressions_history_ads_seen: adsViewed });
put(`${root}/ads_information/ads_and_topics/ads_clicked.json`, { impressions_history_ads_clicked: adsClicked });
put(`${root}/ads_information/instagram_ads_and_businesses/advertisers_using_your_activity_or_information.json`, {
  custom_audiences: ["Nykaa", "Zomato", "Cred", "MakeMyTrip", "Lenskart"].map((name) => ({
    title: name,
    string_list_data: [{ value: name }],
  })),
});
put(`${root}/ads_information/instagram_ads_and_businesses/ad_preferences.json`, {
  label_values: [
    { label: "Interest", value: "Personal finance" },
    { label: "Interest", value: "Baking" },
    { label: "Interest", value: "Luxury watches" },
    { label: "Interest", value: "Cricket" },
  ],
});
put(`${root}/your_instagram_activity/ai/interest_categories.json`, {
  topics_your_topics: [
    { string_map_data: { Name: { value: "Personal finance" }, "Last Updated": { timestamp: 1750000000 } } },
    { string_map_data: { Name: { value: "Baking" }, "Last Updated": { timestamp: 1750000000 } } },
    { string_map_data: { Name: { value: "Luxury watches" }, "Last Updated": { timestamp: 1750000000 } } },
    { string_map_data: { Name: { value: "Cricket" }, "Last Updated": { timestamp: 1750000000 } } },
    { string_map_data: { Name: { value: "Travel photography" }, "Last Updated": { timestamp: 1750000000 } } },
  ],
});
put(`${root}/preferences/your_topics/recommended_topics.json`, {
  topics_your_topics: [{ string_map_data: { Name: { value: "Home cooking" } } }],
});
put(`${root}/preferences/your_topics/see_less_topics.json`, {
  topics_your_topics: [{ string_map_data: { Name: { value: "Crypto trading" } } }],
});
put(`${root}/apps_and_websites_off_of_instagram/apps_and_websites/your_activity_off_meta_technologies.json`, {
  off_meta_technologies: ["Shopify", "Zomato", "Nykaa", "MakeMyTrip"].map((name) => ({
    string_map_data: { Name: { value: name }, "Last Activity": { timestamp: 1755000000 } },
  })),
});
put(`${root}/your_instagram_activity/content/posts_1.json`, { media: posts });
put(`${root}/your_instagram_activity/content/stories.json`, { media: stories });
put(`${root}/your_instagram_activity/content/profile_photos.json`, {
  media: [{ title: "", creation_timestamp: 1600000000, media_metadata: {} }],
});
put(`${root}/security_and_login_information/login_and_profile_creation/login_activity.json`, {
  account_history_login_history: Array.from({ length: 90 }, (_, i) => ({
    title: handle,
    string_map_data: {
      Time: { timestamp: 1700000000 + i * 86400 * 3 + (i % 7) * 3600 },
      "IP Address": { value: `49.36.${i % 12}.${10 + (i % 200)}` },
      Device: { value: pick(["iPhone 14", "MacBook Pro", "Pixel 7"]) },
      Location: { value: pick(["Pune, India", "Mumbai, India", "Goa, India"]) },
    },
  })),
});
put(`${root}/personal_information/device_information/devices.json`, {
  devices: ["iPhone 14", "MacBook Pro"].map((device) => ({ string_map_data: { Device: { value: device } } })),
});
put(`${root}/security_and_login_information/login_and_profile_creation/profile_privacy_changes.json`, {
  profile_privacy_changes: [
    { string_map_data: { Setting: { value: "Account privacy changed to private" }, Time: { timestamp: 1730000000 } } },
    { string_map_data: { Setting: { value: "Password changed" }, Time: { timestamp: 1740000000 } } },
  ],
});

// ----------------------------------------------------------------- messages
const THREADS = [
  {
    id: "ravi_1789001",
    title: locale === "hi" ? mojibake("रवि") : "Ravi",
    other: locale === "hi" ? mojibake("रवि") : "Ravi",
    count: 640,
    hinglish: 0.55,
    late: true,
  },
  {
    id: "sana_1789002",
    title: "Sana",
    other: "Sana",
    count: 380,
    hinglish: 0.3,
  },
  {
    id: "goa_crew_1789003",
    title: "goa crew",
    other: null,
    count: 220,
    group: true,
    hinglish: 0.5,
  },
  {
    id: "office_1789004",
    title: "Office",
    other: null,
    count: 140,
    group: true,
    hinglish: 0.15,
  },
  {
    id: "bookish.ravi_1789005",
    title: "Ravi (books)",
    other: "Ravi (books)",
    count: 96,
    hinglish: 0.2,
  },
];

const HINGLISH = [
  "yaar kya kar raha hai",
  "kal milte hain na",
  "bhai yeh too good hai",
  "nahi yaar, thoda busy tha",
  "acha, phir bata",
  "kya plan hai weekend ka",
  "sourdough try kiya?",
  "matlab kuch samajh nahi aaya",
  "haan bilkul",
  "thoda ruk, dekhta hoon",
];
const ENGLISH = [
  "are you coming tomorrow?",
  "sent you the recipe",
  "this is so good",
  "let me check and tell you",
  "what time works?",
  "i will bring the starter",
  "did you see the match?",
  "okay, see you then",
  "that place was lovely",
  "need to book tickets",
];
const HINDI = [
  "नमस्ते, कैसे हो?",
  "कल मिलते हैं",
  "यह बहुत अच्छा है",
  "थोड़ा इंतज़ार करो",
  "क्या प्लान है?",
  "मैं ठीक हूँ",
];

for (const thread of THREADS) {
  const messages = [];
  const perFile = Math.ceil(thread.count / 2);

  // Build conversation bursts first, then sort, then assign senders. That keeps
  // the timestamp order chronological and the sender order realistic.
  const slots = [];
  while (slots.length < thread.count) {
    const burst = Math.min(thread.count - slots.length, int(6, 22));
    const day = int(0, totalDays - 1);
    const hour = thread.late ? (chance(0.15) ? int(19, 22) : int(16, 18)) : weightedHour();
    for (let k = 0; k < burst; k += 1) {
      slots.push(START + day * 86400_000 + hour * 3600_000 + k * int(30, 240) * 1000);
    }
  }
  slots.sort((a, b) => a - b);

  let previousSelf = chance(0.5);
  for (let i = 0; i < thread.count; i += 1) {
    const ts = slots[i] + i;
    // Conversations mostly alternate; a fifth of messages repeat the sender.
    const isSelf = chance(0.82) ? !previousSelf : previousSelf;
    previousSelf = isSelf;
    const sender = isSelf ? displayName : thread.other ?? pick(["Sana", "Ravi", "Kabir", "Ira"]);
    let content;
    if (thread.hinglish > 0.4) content = chance(thread.hinglish) ? pick(HINGLISH) : pick(ENGLISH);
    else if (locale === "hi" && chance(0.3)) content = pick(HINDI);
    else content = pick(ENGLISH);
    if (chance(0.12)) content += ` ${pick(["😂", "❤️", "🔥", "🙂", "😅", "✨"])}`;
    if (chance(0.05)) content = content.toUpperCase();
    const message = { sender_name: sender, timestamp_ms: ts, content };
    if (chance(0.04)) {
      delete message.content;
      message.share = {
        link: `https://www.instagram.com/reel/${thread.id}${i}`,
        share_text: "you have to see this",
      };
    }
    if (chance(0.03)) message.reactions = [{ reaction: pick(["❤️", "😂", "🔥"]), actor: isSelf ? thread.other ?? "Sana" : displayName }];
    messages.push(message);
  }

  const parts = [messages.slice(0, perFile), messages.slice(perFile)].filter((part) => part.length > 0);
  parts.forEach((part, index) => {
    put(`${root}/your_instagram_activity/messages/inbox/${thread.id}/message_${index + 1}.json`, {
      participants: thread.group
        ? [{ name: displayName }, { name: "Sana" }, { name: "Kabir" }, { name: "Ira" }]
        : [{ name: displayName }, { name: thread.other }],
      messages: part,
      title: thread.title,
      thread_type: thread.group ? "Group" : "Regular",
    });
  });
}

// -------------------------------------------------------------------- write
rmSync(outDir, { recursive: true, force: true });
for (const [path, content] of Object.entries(files)) {
  const target = join(outDir, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

console.log(`Wrote ${Object.keys(files).length} files to ${outDir}`);
console.log(`Root folder: ${root}`);
console.log(`Locale: ${locale} · seed: ${seed} · days: ${days}`);
