import { describe, expect, it } from "vitest";
import { clusterTexts, createHashEmbedder, labelClusters, propagateCreatorLabels } from "../src/index.ts";

const embedder = createHashEmbedder();

const TEXTS = [
  "sourdough bread recipe",
  "bread baking sourdough",
  "mutual funds investing",
  "stock market portfolio",
  "goa beach trip",
  "flight booking goa",
  "gym workout plan",
  "running training plan",
];

describe("hash embedder", () => {
  it("is deterministic and normalised", async () => {
    const [a, b] = await embedder.embed(["hello world", "hello world"]);
    expect(a).toEqual(b);
    const norm = Math.sqrt((a as Float32Array).reduce((n, v) => n + v * v, 0));
    expect(norm).toBeCloseTo(1, 5);
  });

  it("puts related phrases closer than unrelated ones", async () => {
    const [bread, baking, finance] = await embedder.embed([
      "sourdough bread recipe",
      "bread baking sourdough",
      "mutual funds investing",
    ]);
    const dot = (x: Float32Array, y: Float32Array) =>
      x.reduce((total, v, i) => total + v * (y[i] ?? 0), 0);
    expect(dot(bread as Float32Array, baking as Float32Array)).toBeGreaterThan(
      dot(bread as Float32Array, finance as Float32Array),
    );
  });
});

describe("clustering", () => {
  it("separates bread, money and travel", async () => {
    const result = await clusterTexts(TEXTS, embedder, { minK: 2, maxK: 6 });
    expect(result.clusters.length).toBeGreaterThan(1);

    const clusterOf = (needle: string) => {
      const index = TEXTS.findIndex((t) => t.includes(needle));
      return result.assignments[index];
    };
    expect(clusterOf("sourdough bread")).toBe(clusterOf("bread baking"));
    expect(clusterOf("sourdough bread")).not.toBe(clusterOf("mutual funds"));
  });

  it("labels clusters with their distinctive words", async () => {
    const result = await clusterTexts(TEXTS, embedder, { minK: 2, maxK: 4 });
    const topics = labelClusters(result.clusters);
    expect(topics.length).toBe(result.clusters.length);
    expect(topics.every((t) => t.keywords.length > 0)).toBe(true);
    const bread = topics.find((t) => t.members.some((m) => m.includes("sourdough")));
    expect(bread?.keywords.some((k) => k.includes("bread") || k.includes("sourdough"))).toBe(true);
  });

  it("respects user-provided cluster names", async () => {
    const result = await clusterTexts(TEXTS, embedder, { minK: 2, maxK: 4 });
    const topics = labelClusters(result.clusters, { [result.clusters[0]?.id ?? 0]: "My topic" });
    expect(topics[0]?.label).toBe("My topic");
    expect(topics[0]?.userNamed).toBe(true);
  });
});

describe("creator label propagation", () => {
  it("labels similar creators and leaves the rest for confirmation", async () => {
    const { labelled, unlabelled } = await propagateCreatorLabels(
      ["bread baker", "sourdough studio", "stock market guy"],
      [{ name: "sourdough kitchen", topic: "Baking" }],
      embedder,
      0.4,
    );
    expect(labelled.find((l) => l.name === "sourdough studio")?.topic).toBe("Baking");
    expect(unlabelled).toContain("stock market guy");
  });
});
