import { describe, expect, it } from "vitest";
import type { Adapter } from "@backscroll/sdk";
import { memoryArchive } from "../src/archive.ts";
import { runImport } from "../src/pipeline.ts";
import { makeEvent, safeUrl, toUtc } from "../src/index.ts";

function likesAdapter(): Adapter {
  return {
    id: "test.likes",
    version: "1",
    dataset: "likes",
    title: "Likes",
    description: "test",
    formats: ["json"],
    match: (path) => /liked_posts\.json$/.test(path),
    fixtures: [],
    emptyShape: () => ({ records: 0 }),
    parse: (raw, ctx) => {
      const items = (raw as { likes_media_likes?: Array<Record<string, unknown>> }).likes_media_likes ?? [];
      const events = items.map((item, i) =>
        makeEvent({
          import_id: ctx.import_id,
          kind: "like_post",
          ts_utc: toUtc(item.timestamp),
          target_label: String(item.title ?? ""),
          dataset: "likes",
          source_path: "likes.json",
          source_pointer: `likes_media_likes[${i}]`,
        }),
      );
      return { events, records: events.length };
    },
  };
}

describe("runImport", () => {
  it("parses, normalises and dedupes", async () => {
    const archive = memoryArchive({
      "instagram-test-2026-11-27-abc/your_instagram_activity/likes/liked_posts.json": JSON.stringify({
        likes_media_likes: [
          { title: "someone", timestamp: 1700000000 },
          { title: "someone", timestamp: 1700000000 },
          { title: "other", timestamp: 1700000100 },
        ],
      }),
    });
    const result = await runImport({ archive, adapters: [likesAdapter()] });
    expect(result.events).toHaveLength(2);
    expect(result.meta.format).toBe("json");
    expect(result.meta.window_start).toBe("2023-11-14T22:13:20.000Z");
    expect(result.sources[0]?.status).toBe("ok");
    expect(result.sources[0]?.records).toBe(3);
  });

  it("marks missing datasets absent, not empty", async () => {
    const archive = memoryArchive({ "readme.txt": "nothing here" });
    const result = await runImport({ archive, adapters: [likesAdapter()] });
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]?.status).toBe("absent");
  });

  it("isolates a broken file instead of failing the import", async () => {
    const archive = memoryArchive({
      "your_instagram_activity/likes/liked_posts.json": "{not json",
    });
    const result = await runImport({ archive, adapters: [likesAdapter()] });
    expect(result.events).toHaveLength(0);
    expect(result.sources[0]?.status).toBe("unreadable");
    expect(result.sources[0]?.error).toContain("starts with");
  });

  it("reports HTML as unsupported", async () => {
    const adapter: Adapter = { ...likesAdapter(), match: (p) => p.includes("liked_posts") };
    const archive = memoryArchive({
      "your_instagram_activity/likes/liked_posts.html": "<html></html>",
    });
    const result = await runImport({ archive, adapters: [adapter] });
    expect(result.sources[0]?.status).toBe("unsupported");
  });
});

describe("safeUrl", () => {
  it("rejects javascript: and accepts http(s)", () => {
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("https://instagram.com/p/abc")).toBe("https://instagram.com/p/abc");
  });
});

describe("toUtc", () => {
  it("handles seconds, milliseconds and ISO", () => {
    expect(toUtc(1700000000)).toBe("2023-11-14T22:13:20.000Z");
    expect(toUtc(1700000000000)).toBe("2023-11-14T22:13:20.000Z");
    expect(toUtc("2023-11-14T22:13:20Z")).toBe("2023-11-14T22:13:20.000Z");
    expect(toUtc("garbage")).toBeNull();
  });
});
