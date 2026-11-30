import { describe, expect, it } from "vitest";
import { memoryArchive, runImport } from "@backscroll/ingest";
import { createIgRegistry } from "@backscroll/adapters-ig";
import {
  analyse,
  benjaminiHochberg,
  changepoints,
  circularHour,
  distinctiveTerms,
  gini,
  hhi,
  wilsonInterval,
} from "../src/index.ts";

const adapters = createIgRegistry().adapters;

const mojibake = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let out = "";
  for (const b of bytes) out += String.fromCharCode(b);
  return out;
};

function fixture() {
  const files: Record<string, unknown> = {
    "personal_information/personal_information/personal_information.json": {
      profile_user: [{ string_map_data: { Name: { value: "Meera" }, Username: { value: "meera.k" } } }],
    },
    "connections/followers_and_following/followers_1.json": {
      relationships_followers: ["anna", "ravi", "sana"].map((name) => ({
        title: "",
        string_list_data: [{ href: `https://instagram.com/${name}`, value: name }],
      })),
    },
    "connections/followers_and_following/following.json": {
      relationships_following: ["anna", "chef", "traveller"].map((name) => ({
        title: name,
        string_list_data: [{ href: `https://instagram.com/${name}`, value: name, timestamp: 1690000000 }],
      })),
    },
    "your_instagram_activity/likes/liked_posts.json": {
      likes_media_likes: [
        ...Array.from({ length: 5 }, (_, i) => ({ title: "chef", string_list_data: [{ timestamp: 1700000000 + i }] })),
        ...Array.from({ length: 2 }, (_, i) => ({ title: "traveller", string_list_data: [{ timestamp: 1700000100 + i }] })),
        { title: "anna", string_list_data: [{ timestamp: 1700000002 }] },
      ],
    },
    "your_instagram_activity/saved/saved_posts.json": {
      saved_saved_media: [
        { title: "chef", string_map_data: { "Saved on": { timestamp: 1700000100 } } },
        { title: "chef", string_map_data: { "Saved on": { timestamp: 1700000200 } } },
      ],
    },
    "logged_information/searches/word_and_phrase_history.json": {
      search_history: [
        { string_map_data: { Search: { value: "sourdough bread" }, Time: { timestamp: 1700000000 } } },
        { string_map_data: { Search: { value: "sourdough recipe" }, Time: { timestamp: 1700100000 } } },
        { string_map_data: { Search: { value: "goa trip" }, Time: { timestamp: 1700200000 } } },
        { string_map_data: { Search: { value: "mutual funds" }, Time: { timestamp: 1700300000 } } },
        { string_map_data: { Search: { value: "personal finance" }, Time: { timestamp: 1700400000 } } },
      ],
    },
    "logged_information/link_history/link_history.json": {
      link_history: [
        { title: "https://www.bbc.com/news/story", string_list_data: [{ timestamp: 1700000000 }] },
        { title: "https://zerodha.com/open-account", string_list_data: [{ timestamp: 1700000100 }] },
        { title: "https://zerodha.com/varsity", string_list_data: [{ timestamp: 1700000200 }] },
        { title: "https://www.makemytrip.com/flights", string_list_data: [{ timestamp: 1700000300 }] },
      ],
    },
    "your_instagram_activity/ai/interest_categories.json": {
      topics_your_topics: [
        { string_map_data: { Name: { value: "Personal finance" } } },
        { string_map_data: { Name: { value: "Cricket" } } },
      ],
    },
    "your_instagram_activity/messages/inbox/ravi_123/message_1.json": {
      participants: [{ name: "Meera" }, { name: "Ravi" }],
      title: "Ravi",
      messages: [
        { sender_name: "Meera", timestamp_ms: 1700000000000, content: "are you coming tomorrow?" },
        { sender_name: "Ravi", timestamp_ms: 1700000000000 + 7 * 3600_000, content: "yes, at 6" },
        { sender_name: "Meera", timestamp_ms: 1700000000000 + 7.1 * 3600_000, content: "bring the sourdough" },
        { sender_name: "Ravi", timestamp_ms: 1700000000000 + 7.2 * 3600_000, content: "ok" },
      ],
    },
  };
  const text: Record<string, string> = {};
  for (const [path, value] of Object.entries(files)) text[path] = JSON.stringify(value);
  return runImport({ archive: memoryArchive(text), adapters });
}

describe("stats", () => {
  it("computes gini and hhi", () => {
    expect(gini([10, 10, 10, 10])).toBeCloseTo(0, 5);
    expect(gini([40, 0, 0, 0])).toBeGreaterThan(0.6);
    expect(hhi([50, 50])).toBeCloseTo(0.5, 5);
  });

  it("controls false discovery with BH", () => {
    const q = benjaminiHochberg([0.001, 0.01, 0.04, 0.5]);
    expect(q[0]).toBeLessThanOrEqual(0.004 + 1e-9);
    expect(q[3]).toBeCloseTo(0.5, 5);
    expect(q[0]).toBeLessThanOrEqual(q[1] ?? 1);
  });

  it("finds one changepoint in a step series", () => {
    const values = [1, 1, 1, 1, 1, 10, 10, 10, 10, 10];
    const points = changepoints(values);
    expect(points).toHaveLength(1);
    expect(points[0]?.index).toBe(5);
  });

  it("ranks distinctive vocabulary", () => {
    const a = new Map([["sourdough", 10], ["bread", 8], ["the", 1]]);
    const b = new Map([["cricket", 9], ["match", 7], ["the", 2]]);
    const terms = distinctiveTerms(a, 19, b, 18);
    expect(terms[0]?.term).toBe("sourdough");
  });

  it("computes a circular mean hour", () => {
    const { meanHour } = circularHour([23, 23, 1, 1]);
    expect(meanHour === null ? null : Math.round(meanHour)).toBe(0);
  });

  it("gives a Wilson interval", () => {
    const interval = wilsonInterval(70, 100);
    expect(interval?.low).toBeGreaterThan(0.59);
    expect(interval?.high).toBeLessThan(0.8);
  });
});

describe("analysis", () => {
  it("derives graph, attention and message statistics", async () => {
    const data = await fixture();
    const analysis = analyse(data);

    expect(analysis.graph.following).toBe(3);
    expect(analysis.graph.followers).toBe(3);
    expect(analysis.graph.mutuals).toBe(1);
    expect(analysis.graph.notFollowingBackCount).toBe(2);
    expect(analysis.graph.fansCount).toBe(2);

    expect(analysis.attention.creators[0]?.name).toBe("chef");
    expect(analysis.attention.creators[0]?.score).toBe(9);
    expect(analysis.attention.concentration?.top10Share).toBe(1);

    expect(analysis.messages.messageCount).toBe(4);
    expect(analysis.messages.sent).toBe(2);
    expect(analysis.messages.received).toBe(2);
    expect(analysis.messages.initiations).toBe(2);
    expect(analysis.messages.initiationShare).toBe(0.5);
    expect(analysis.messages.medianReplyMinutes).toBeGreaterThan(0);
    expect(analysis.messages.threads[0]?.title).toBe("Ravi");
    expect(analysis.messages.topThreads[0]?.distinctive.some((t) => t.term === "sourdough")).toBe(true);
  });

  it("derives interests, taxonomy and the mirror", async () => {
    const data = await fixture();
    const analysis = analyse(data);

    expect(analysis.interests.searches.total).toBe(5);
    expect(analysis.interests.searches.distinct).toBe(5);
    expect(analysis.interests.links.categories.find((c) => c.category === "Finance")?.count).toBe(2);
    expect(analysis.interests.links.categories.find((c) => c.category === "News")?.count).toBe(1);
    expect(analysis.interests.links.categories.find((c) => c.category === "Travel")?.count).toBe(1);

    const finance = analysis.mirror.labels.find((l) => l.label === "Personal finance");
    expect(finance?.supported).toBe(true);
    const cricket = analysis.mirror.labels.find((l) => l.label === "Cricket");
    expect(cricket?.supported).toBe(false);
    expect(analysis.mirror.unexplainedCount).toBe(1);
  });

  it("derives rhythm, coverage and memories without inventing data", async () => {
    const data = await fixture();
    const analysis = analyse(data);

    expect(analysis.rhythm.cells).toHaveLength(7 * 24);
    expect(analysis.rhythm.cells.reduce((n, c) => n + c.count, 0)).toBeGreaterThan(0);
    expect(analysis.coverage.present).toBeGreaterThan(5);
    expect(analysis.coverage.entries.every((e) => e.status !== "absent" || e.errors.length === 0)).toBe(true);
    expect(analysis.memories.length).toBeGreaterThan(0);
    expect(analysis.totals.events).toBeGreaterThan(0);
  });

  it("repairs mojibake before language statistics", async () => {
    const text: Record<string, string> = {
      "personal_information/personal_information/personal_information.json": JSON.stringify({
        profile_user: [{ string_map_data: { Name: { value: "Meera" } } }],
      }),
      "your_instagram_activity/messages/inbox/ravi_1/message_1.json": JSON.stringify({
        participants: [{ name: "Meera" }, { name: mojibake("रवि") }],
        title: mojibake("रवि"),
        messages: [
          { sender_name: "Meera", timestamp_ms: 1700000000000, content: mojibake("नमस्ते") },
          { sender_name: mojibake("रवि"), timestamp_ms: 1700000060000, content: mojibake("कैसे हो") },
        ],
      }),
    };
    const data = await runImport({ archive: memoryArchive(text), adapters });
    expect(data.messages[0]?.text).toBe("नमस्ते");
    expect(data.messages[0]?.lang).toBe("hi");
    expect(data.threads[0]?.title).toBe("रवि");
  });
});
