import { describe, expect, it } from "vitest";
import {
  detectWrapper,
  isIgnoredPath,
  isJsonPath,
  logicalGroup,
  normalizePath,
  stripWrapper,
} from "../src/paths.ts";

describe("normalizePath", () => {
  it("fixes backslashes and duplicate slashes", () => {
    expect(normalizePath("your_instagram_activity\\\\likes\\liked_posts.json")).toBe(
      "your_instagram_activity/likes/liked_posts.json",
    );
    expect(normalizePath("./a//b.json")).toBe("a/b.json");
  });
});

describe("isIgnoredPath", () => {
  it("drops macOS debris and directories", () => {
    expect(isIgnoredPath("__MACOSX/._foo.json")).toBe(true);
    expect(isIgnoredPath("a/")).toBe(true);
    expect(isIgnoredPath("your_instagram_activity/likes/liked_posts.json")).toBe(false);
  });
});

describe("detectWrapper", () => {
  it("strips an instagram-* wrapper", () => {
    const paths = [
      "instagram-anna-2026-11-27-abc123/your_instagram_activity/likes/liked_posts.json",
      "instagram-anna-2026-11-27-abc123/connections/followers_and_following/followers_1.json",
    ];
    expect(detectWrapper(paths)).toBe("instagram-anna-2026-11-27-abc123/");
  });

  it("does not strip a dataset root", () => {
    const paths = [
      "your_instagram_activity/likes/liked_posts.json",
      "personal_information/personal_information/personal_information.json",
    ];
    expect(detectWrapper(paths)).toBe("");
  });

  it("does not strip when there are multiple roots", () => {
    const paths = ["a/x.json", "b/y.json"];
    expect(detectWrapper(paths)).toBe("");
  });

  it("round-trips through stripWrapper", () => {
    expect(stripWrapper("wrap/a.json", "wrap/")).toBe("a.json");
    expect(stripWrapper("other/a.json", "wrap/")).toBe("other/a.json");
  });
});

describe("helpers", () => {
  it("recognises JSON and groups split files", () => {
    expect(isJsonPath("a/b.JSON")).toBe(true);
    expect(logicalGroup("followers_12.json")).toBe("followers.json");
    expect(logicalGroup("message_3.json")).toBe("message.json");
  });
});
