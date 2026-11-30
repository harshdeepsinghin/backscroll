import { describe, expect, it } from "vitest";
import { memoryArchive, runImport } from "@backscroll/ingest";
import { createIgRegistry } from "@backscroll/adapters-ig";
import { analyse } from "@backscroll/engine";
import { discover } from "../src/index.ts";

const adapters = createIgRegistry().adapters;

async function buildData() {
  const files: Record<string, unknown> = {
    "personal_information/personal_information/personal_information.json": {
      profile_user: [{ string_map_data: { Name: { value: "Meera" } } }],
    },
    "connections/followers_and_following/following.json": {
      relationships_following: Array.from({ length: 30 }, (_, i) => ({
        title: `account${i}`,
        string_list_data: [{ value: `account${i}`, timestamp: 1690000000 + i * 86400 }],
      })),
    },
    "your_instagram_activity/likes/liked_posts.json": {
      likes_media_likes: Array.from({ length: 40 }, (_, i) => ({
        title: `account${i % 3}`,
        string_list_data: [{ timestamp: 1700000000 + i * 3600 }],
      })),
    },
    "your_instagram_activity/ai/interest_categories.json": {
      topics_your_topics: [
        { string_map_data: { Name: { value: "Cricket" } } },
        { string_map_data: { Name: { value: "Sourdough baking" } } },
      ],
    },
    "logged_information/searches/word_and_phrase_history.json": {
      search_history: Array.from({ length: 30 }, (_, i) => ({
        string_map_data: { Search: { value: "sourdough bread" }, Time: { timestamp: 1700000000 + i * 86400 * 3 } },
      })),
    },
    "your_instagram_activity/messages/inbox/ravi_1/message_1.json": {
      participants: [{ name: "Meera" }, { name: "Ravi" }],
      title: "Ravi",
      messages: Array.from({ length: 40 }, (_, i) => ({
        sender_name: i % 2 === 0 ? "Meera" : "Ravi",
        timestamp_ms: 1700000000000 + i * 8 * 3600_000,
        content: i % 2 === 0 ? "sourdough tomorrow?" : "yes",
      })),
    },
  };

  const text: Record<string, string> = {};
  for (const [path, value] of Object.entries(files)) text[path] = JSON.stringify(value);
  const data = await runImport({ archive: memoryArchive(text), adapters });
  return { data, analysis: analyse(data) };
}

describe("discovery", () => {
  it("produces findings with evidence and tiers", async () => {
    const { data, analysis } = await buildData();
    const result = discover(analysis, data);

    expect(result.findings.length).toBeGreaterThan(0);
    for (const finding of result.findings) {
      expect(["fact", "pattern", "inference"]).toContain(finding.tier);
      expect(finding.evidence.summary.length).toBeGreaterThan(0);
      expect(finding.evidence.datasets.length).toBeGreaterThan(0);
      expect(finding.id).toMatch(/^f_/);
    }
  });

  it("flags unexplained Meta labels", async () => {
    const { data, analysis } = await buildData();
    const result = discover(analysis, data);
    const mirror = result.findings.find((f) => f.generator === "mirror.unexplained");
    expect(mirror).toBeDefined();
    expect(mirror?.tier).toBe("fact");
  });

  it("keeps statistical findings only after FDR control", async () => {
    const { data, analysis } = await buildData();
    const result = discover(analysis, data);
    for (const finding of result.findings) {
      if (finding.p_value !== null) {
        expect(finding.q_value).not.toBeNull();
        expect(finding.q_value ?? 1).toBeLessThanOrEqual(0.1);
      }
    }
    expect(result.testsRun).toBeGreaterThanOrEqual(result.findings.filter((f) => f.p_value !== null).length);
  });

  it("is deterministic", async () => {
    const a = await buildData();
    const b = await buildData();
    expect(discover(a.analysis, a.data).findings.map((f) => f.id)).toEqual(
      discover(b.analysis, b.data).findings.map((f) => f.id),
    );
  });
});
