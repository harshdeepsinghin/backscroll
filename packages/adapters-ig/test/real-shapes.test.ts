import { describe, expect, it } from "vitest";
import { memoryArchive, runImport } from "@backscroll/ingest";
import { createIgRegistry } from "../src/index.ts";

const adapters = createIgRegistry().adapters;

function importFiles(files: Record<string, unknown>) {
  const text: Record<string, string> = {};
  for (const [path, value] of Object.entries(files)) text[path] = JSON.stringify(value);
  return runImport({ archive: memoryArchive(text), adapters });
}

/** Shapes copied from a documented 2024–2026 export, not invented. */
describe("real export shapes", () => {
  it("parses a bare followers array", async () => {
    const result = await importFiles({
      "connections/followers_and_following/followers_1.json": [
        { string_list_data: [{ href: "https://instagram.com/anna", value: "anna", timestamp: 1718409600 }] },
        { string_list_data: [{ href: "https://instagram.com/ravi", value: "ravi", timestamp: 0 }] },
      ],
    });
    const follows = result.events.filter((e) => e.kind === "follow" && e.direction === "in");
    expect(follows).toHaveLength(2);
    const anna = follows.find((f) => f.target_label === "anna");
    expect(anna?.ts_utc).toBe("2024-06-15T00:00:00.000Z");
    expect(follows.find((f) => f.target_label === "ravi")?.ts_utc).toBeNull();
  });

  it("ignores placeholder timestamp 0 on comments and uses the Time field", async () => {
    const result = await importFiles({
      "your_instagram_activity/comments/post_comments_1.json": [
        {
          media_owner: "jane_doe",
          string_map_data: {
            Comment: { value: "Beautiful shot!", timestamp: 0 },
            Time: { value: "", timestamp: 1718409600 },
            "Media Owner": { value: "jane_doe", timestamp: 0 },
          },
        },
      ],
    });
    const comment = result.events.find((e) => e.kind === "comment");
    expect(comment?.target_label).toBe("jane_doe");
    expect(comment?.text).toBe("Beautiful shot!");
    expect(comment?.ts_utc).toBe("2024-06-15T00:00:00.000Z");
  });

  it("parses posts as a bare array with nested media and EXIF GPS", async () => {
    const result = await importFiles({
      "your_instagram_activity/media/posts_1.json": [
        {
          media: [
            {
              uri: "media/posts/202406/IMG_1234.jpg",
              creation_timestamp: 1718409600,
              title: "",
              media_metadata: {
                photo_metadata: {
                  exif_data: [
                    {
                      latitude: 45.5152,
                      longitude: -122.6784,
                      lens_make: "Apple",
                      lens_model: "iPhone 14 Pro back camera",
                      iso: 100,
                      date_time_original: "2024:06:15 18:42:11",
                    },
                  ],
                },
              },
            },
          ],
          title: "Sunset at the lake #pdx",
          creation_timestamp: 1718409600,
        },
      ],
    });
    const post = result.events.find((e) => e.kind === "post");
    expect(post?.text).toBe("Sunset at the lake #pdx");
    expect(result.media).toHaveLength(1);
    expect(result.media[0]?.path).toBe("media/posts/202406/IMG_1234.jpg");
    expect(result.media[0]?.lat).toBeCloseTo(45.5152, 4);
    expect(result.media[0]?.lon).toBeCloseTo(-122.6784, 4);
    expect(result.media[0]?.exif?.["camera_model"]).toContain("iPhone");
  });

  it("parses ig_stories as flat media entries", async () => {
    const result = await importFiles({
      "your_instagram_activity/media/stories.json": {
        ig_stories: [
          {
            uri: "media/stories/202406/story_001.jpg",
            creation_timestamp: 1718409600,
            media_metadata: { photo_metadata: {} },
          },
        ],
      },
    });
    expect(result.events.filter((e) => e.kind === "story_post")).toHaveLength(1);
    expect(result.media[0]?.path).toBe("media/stories/202406/story_001.jpg");
  });

  it("parses the documented search file names", async () => {
    const result = await importFiles({
      "logged_information/recent_searches/word_or_phrase_searches.json": {
        searches: [
          { string_map_data: { Search: { value: "sourdough" }, Time: { timestamp: 1718409600 } } },
        ],
      },
      "logged_information/recent_searches/account_searches.json": {
        searches: [{ string_map_data: { Query: { value: "jane_doe" }, Time: { timestamp: 1718409601 } } }],
      },
      "your_instagram_activity/searches/hashtag_searches.json": {
        searches: [{ string_map_data: { Query: { value: "#bread" }, Time: { timestamp: 1718409602 } } }],
      },
    });
    const kinds = new Set(result.events.filter((e) => e.dataset === "searches").map((e) => e.kind));
    expect(kinds).toEqual(new Set(["search_keyword", "search_profile", "search_hashtag"]));
  });

  it("parses received follow requests and message requests", async () => {
    const result = await importFiles({
      "connections/followers_and_following/follow_requests_you've_received.json": [
        { string_list_data: [{ href: "https://instagram.com/x", value: "x", timestamp: 1718409600 }] },
      ],
      "your_instagram_activity/messages/message_requests/x_123/message_1.json": {
        participants: [{ name: "Me" }, { name: "x" }],
        messages: [{ sender_name: "x", timestamp_ms: 1718409600000, content: "hey" }],
        title: "x",
      },
    });
    expect(result.events.some((e) => e.kind === "follow_request")).toBe(true);
    expect(result.messages).toHaveLength(1);
  });

  it("parses profile changes and ad preferences", async () => {
    const result = await importFiles({
      "personal_information/profile_changes.json": {
        profile_profile_change: [
          {
            string_map_data: {
              "New Value": { value: "new bio", timestamp: 0 },
              "Previous Value": { value: "old bio", timestamp: 0 },
              Time: { timestamp: 1718409600 },
            },
          },
        ],
      },
      "ads_information/instagram_ads_and_businesses/ad_preferences.json": {
        label_values: [{ label: "Interest", value: "Personal finance" }],
      },
    });
    expect(result.events.some((e) => e.dataset === "profile_changes")).toBe(true);
    expect(result.labels.some((l) => l.label === "Personal finance")).toBe(true);
  });
});
