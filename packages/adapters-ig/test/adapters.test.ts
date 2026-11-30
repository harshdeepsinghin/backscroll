import { describe, expect, it } from "vitest";
import { memoryArchive, runImport } from "@backscroll/ingest";
import { createIgRegistry } from "../src/index.ts";

const registry = createIgRegistry();
const adapters = registry.adapters;

const mojibake = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let out = "";
  for (const b of bytes) out += String.fromCharCode(b);
  return out;
};

function importFiles(files: Record<string, unknown>) {
  const text: Record<string, string> = {};
  for (const [path, value] of Object.entries(files)) {
    text[path] = typeof value === "string" ? value : JSON.stringify(value);
  }
  return runImport({ archive: memoryArchive(text), adapters });
}

const PROFILE = {
  profile_user: [
    {
      title: "",
      string_map_data: {
        Name: { value: "Meera" },
        Username: { value: "meera.k" },
        Email: { value: "meera@example.com" },
      },
    },
  ],
};

describe("profile", () => {
  it("detects the exporting account and masks contact data", async () => {
    const result = await importFiles({
      "personal_information/personal_information/personal_information.json": PROFILE,
    });
    const self = result.entities.find((e) => e.is_self);
    expect(self?.canonical_name).toBe("Meera");

    const event = result.events.find((e) => e.dataset === "profile");
    expect(event?.payload?.["handle"]).toBe("meera.k");
    expect(JSON.stringify(result)).not.toContain("meera@example.com");
  });
});

describe("social graph", () => {
  it("parses followers, following and blocks", async () => {
    const result = await importFiles({
      "connections/followers_and_following/followers_1.json": {
        relationships_followers: [
          { title: "", string_list_data: [{ href: "https://instagram.com/anna", value: "anna" }] },
          { title: "ravi", string_list_data: [{ href: "https://instagram.com/ravi", value: "ravi" }] },
        ],
      },
      "connections/followers_and_following/following.json": {
        relationships_following: [
          {
            title: "anna",
            string_list_data: [{ href: "https://instagram.com/anna", value: "anna", timestamp: 1690000000 }],
          },
        ],
      },
      "connections/followers_and_following/blocked_profiles.json": {
        relationships_blocked_profiles: [
          { title: "spam", string_list_data: [{ value: "spam" }] },
        ],
      },
    });

    const followers = result.events.filter((e) => e.kind === "follow" && e.direction === "in");
    const following = result.events.filter((e) => e.kind === "follow" && e.direction === "out");
    expect(followers).toHaveLength(2);
    expect(following).toHaveLength(1);
    expect(following[0]?.ts_utc).toBe("2023-07-22T04:26:40.000Z");
    expect(result.events.some((e) => e.kind === "block")).toBe(true);
  });
});

describe("attention", () => {
  it("parses likes and repairs mojibake in names", async () => {
    const result = await importFiles({
      "your_instagram_activity/likes/liked_posts.json": {
        likes_media_likes: [
          {
            title: mojibake("कविता"),
            string_list_data: [
              { href: "https://www.instagram.com/p/abc", timestamp: 1700000000 },
            ],
          },
        ],
      },
    });
    const like = result.events.find((e) => e.kind === "like_post");
    expect(like?.target_label).toBe("कविता");
    expect(like?.url).toBe("https://www.instagram.com/p/abc");
  });

  it("finds the save time even when the label is localised", async () => {
    const result = await importFiles({
      "your_instagram_activity/saved/saved_posts.json": {
        saved_saved_media: [
          {
            title: "chef",
            string_map_data: {
              "Guardado el": { href: "https://www.instagram.com/p/x", timestamp: 1700000200 },
            },
          },
        ],
      },
    });
    const save = result.events.find((e) => e.kind === "save_post");
    expect(save?.target_label).toBe("chef");
    expect(save?.ts_utc).toBe("2023-11-14T22:16:40.000Z");
  });

  it("rejects non-http URLs", async () => {
    const result = await importFiles({
      "your_instagram_activity/likes/liked_posts.json": {
        likes_media_likes: [
          { title: "x", string_list_data: [{ href: "javascript:alert(1)", timestamp: 1700000000 }] },
        ],
      },
    });
    expect(result.events[0]?.url).toBeNull();
  });
});

describe("messages", () => {
  const thread = (messages: unknown[], title = "Ravi") => ({
    participants: [{ name: "Meera" }, { name: "Ravi" }],
    messages,
    title,
    thread_type: "Regular",
  });

  it("classifies sent and received using the profile identity", async () => {
    const result = await importFiles({
      "personal_information/personal_information/personal_information.json": PROFILE,
      "your_instagram_activity/messages/inbox/ravi_123/message_1.json": thread([
        { sender_name: "Meera", timestamp_ms: 1700000000000, content: "hi" },
        { sender_name: "Ravi", timestamp_ms: 1700000060000, content: "hello" },
      ]),
    });
    const sent = result.messages.filter((m) => m.is_self);
    expect(sent).toHaveLength(1);
    expect(result.threads[0]?.message_count).toBe(2);
  });

  it("merges split message files into one thread", async () => {
    const result = await importFiles({
      "personal_information/personal_information/personal_information.json": PROFILE,
      "your_instagram_activity/messages/inbox/ravi_123/message_1.json": thread([
        { sender_name: "Meera", timestamp_ms: 1700000000000, content: "one" },
      ]),
      "your_instagram_activity/messages/inbox/ravi_123/message_2.json": thread([
        { sender_name: "Ravi", timestamp_ms: 1700000060000, content: "two" },
      ]),
    });
    expect(result.threads).toHaveLength(1);
    expect(result.threads[0]?.message_count).toBe(2);
  });

  it("keeps shares, reactions and language hints", async () => {
    const result = await importFiles({
      "personal_information/personal_information/personal_information.json": PROFILE,
      "your_instagram_activity/messages/inbox/g_1/message_1.json": {
        participants: [{ name: "Meera" }, { name: "Ravi" }, { name: "Sana" }],
        title: "Ravi, Sana",
        messages: [
          {
            sender_name: "Ravi",
            timestamp_ms: 1700000000000,
            share: { link: "https://www.instagram.com/reel/xyz", share_text: "look" },
            reactions: [{ reaction: "❤️", actor: "Meera" }],
          },
          { sender_name: "Sana", timestamp_ms: 1700000001000, content: "yaar kya hai ye" },
        ],
      },
    });
    const share = result.messages.find((m) => m.msg_type === "share");
    expect(share?.share_url).toBe("https://www.instagram.com/reel/xyz");
    expect(share?.reactions?.[0]?.reaction).toBe("❤️");
    const hinglish = result.messages.find((m) => m.text?.startsWith("yaar"));
    expect(hinglish?.lang).toBe("hi-Latn");
    expect(result.threads[0]?.is_group).toBe(true);
  });
});

describe("curiosity", () => {
  it("parses keyword, profile and hashtag searches", async () => {
    const result = await importFiles({
      "logged_information/searches/word_and_phrase_history.json": {
        search_history: [
          { string_map_data: { Search: { value: "sourdough starter" }, Time: { timestamp: 1700000000 } } },
        ],
      },
      "logged_information/searches/profile_searches.json": {
        recent_searches: [{ title: "someone", string_map_data: { Time: { timestamp: 1700000100 } } }],
      },
      "logged_information/searches/hashtag_searches.json": {
        searches: [{ string_map_data: { Query: { value: "#pottery" }, Time: { timestamp: 1700000200 } } }],
      },
    });
    const searches = result.events.filter((e) => e.dataset === "searches");
    expect(searches.map((s) => s.text)).toEqual(["sourdough starter", "someone", "#pottery"]);
    expect(new Set(searches.map((s) => s.kind)).size).toBe(3);
  });

  it("classifies link history domains", async () => {
    const result = await importFiles({
      "logged_information/link_history/link_history.json": {
        link_history: [
          { title: "https://www.bbc.com/news/article", string_list_data: [{ timestamp: 1700000000 }] },
        ],
      },
    });
    expect(result.events[0]?.url).toBe("https://www.bbc.com/news/article");
  });
});

describe("Meta's model", () => {
  it("parses interest categories as labels", async () => {
    const result = await importFiles({
      "your_instagram_activity/ai/interest_categories.json": {
        topics_your_topics: [
          { string_map_data: { Name: { value: "Personal finance" } } },
          { string_map_data: { Name: { value: "Cricket" } } },
        ],
      },
    });
    expect(result.labels.map((l) => l.label)).toEqual(["Personal finance", "Cricket"]);
    expect(result.labels[0]?.source).toBe("meta_ai_interest");
  });

  it("records ad preferences and off-Meta senders", async () => {
    const result = await importFiles({
      "ads_information/instagram_ads_and_businesses/ad_preferences.json": {
        label_values: [{ label: "Interest", value: "Home decor" }],
      },
      "apps_and_websites_off_of_instagram/apps_and_websites/your_activity_off_meta_technologies.json": {
        off_meta_technologies: [
          { string_map_data: { Name: { value: "Shopify" }, Time: { timestamp: 1700000000 } } },
        ],
      },
    });
    expect(result.labels.some((l) => l.label === "Home decor" && l.source === "meta_ad_pref")).toBe(true);
    expect(result.events.some((e) => e.dataset === "off_meta_activity")).toBe(true);
  });
});

describe("coverage", () => {
  it("marks untouched datasets absent rather than empty", async () => {
    const result = await importFiles({ "readme.txt": "hi" });
    const absent = result.sources.filter((s) => s.status === "absent");
    expect(absent.length).toBe(adapters.length);
  });
});
