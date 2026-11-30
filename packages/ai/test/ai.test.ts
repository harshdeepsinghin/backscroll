import { describe, expect, it } from "vitest";
import {
  createProvider,
  explainFinding,
  labelCreators,
  nameClusters,
  parseJsonLoose,
  writeStory,
  type AiProvider,
  type ChatMessage,
} from "../src/index.ts";

function fake(response: string, capture?: ChatMessage[][]): AiProvider {
  return {
    id: "custom",
    label: "Fake",
    local: false,
    async status() {
      return { ok: true, detail: "fake" };
    },
    async chat(messages) {
      capture?.push(messages);
      return response;
    },
  };
}

describe("JSON parsing", () => {
  it("unwraps fenced JSON", () => {
    expect(parseJsonLoose('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it("finds the object inside prose", () => {
    expect(parseJsonLoose('Here you go: {"ok":true} — done')).toEqual({ ok: true });
  });

  it("returns null for junk", () => {
    expect(parseJsonLoose("not json")).toBeNull();
  });
});

describe("cluster names", () => {
  it("parses and filters model output", async () => {
    const result = await nameClusters(
      fake('{"topics":[{"id":0,"label":"Baking"},{"id":"x","label":"Bad"},{"id":1,"label":"Finance"}]}'),
      [
        { id: 0, keywords: ["sourdough", "bread"], members: ["sourdough starter"] },
        { id: 1, keywords: ["fund", "invest"], members: ["mutual funds"] },
      ],
    );
    expect(result).toEqual([
      { id: 0, label: "Baking" },
      { id: 1, label: "Finance" },
    ]);
  });
});

describe("creator labels", () => {
  it("keeps only valid entries", async () => {
    const result = await labelCreators(
      fake('{"creators":[{"name":"theslowloaf","topic":"Food","confidence":0.9},{"name":"x"}]}'),
      [{ name: "theslowloaf", signals: { like: 4 } }],
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.topic).toBe("Food");
  });
});

describe("story", () => {
  it("returns chapters with referenced findings", async () => {
    const result = await writeStory(
      fake('{"chapters":[{"title":"A quiet year","body":"You saved more than you posted.","finding_ids":["f_1"]}],"note":"n"}'),
      {
        window: { start: null, end: null, events: 0, active_days: 0, messages: 0, threads: 0, posts: 0 },
        top_creators: [],
        categories: [],
        mirror: { labels: 0, supported: 0, unexplained: 0, unexplained_examples: [] },
        language: [],
        findings: [],
      },
    );
    expect(result.chapters[0]?.title).toBe("A quiet year");
    expect(result.chapters[0]?.finding_ids).toEqual(["f_1"]);
  });
});

describe("finding explanation", () => {
  it("sends only the finding payload", async () => {
    const calls: ChatMessage[][] = [];
    await explainFinding(fake("plain explanation", calls), {
      title: "Attention is concentrated",
      body: "83% of signals go to ten accounts.",
      tier: "pattern",
      n: 5603,
      effect: 0.83,
      qValue: null,
      caveats: ["Views are under-recorded."],
    });
    const payload = calls[0]?.map((m) => m.content).join("\n") ?? "";
    expect(payload).toContain("Attention is concentrated");
    expect(payload).toContain("5603");
    expect(payload).not.toContain("message_sent");
  });
});

describe("provider factory", () => {
  it("requires a key for cloud providers but does not make a request", async () => {
    const without = createProvider({ kind: "openai", model: "gpt-4.1-mini" });
    expect((await without.status()).ok).toBe(false);
    const withKey = createProvider({ kind: "openai", model: "gpt-4.1-mini", apiKey: "sk-test" });
    expect((await withKey.status()).ok).toBe(true);
    expect(withKey.endpoint).toBe("https://api.openai.com/v1");
  });

  it("defaults to no model", async () => {
    const provider = createProvider({ kind: "none", model: "" });
    expect(provider.id).toBe("none");
    expect((await provider.status()).ok).toBe(true);
  });
});
