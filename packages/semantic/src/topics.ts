import { tokenize } from "@backscroll/engine";
import { dot, type Embedder } from "./embedder.ts";
import type { Cluster } from "./cluster.ts";

export interface ClusterTopic {
  clusterId: number;
  label: string;
  keywords: string[];
  members: string[];
  size: number;
  coherence: number;
  /** True when a person named this cluster; false when generated. */
  userNamed: boolean;
}

/**
 * Label clusters with c-TF-IDF: terms that are frequent inside a cluster and
 * rare across clusters. No model needed, and the label is always traceable to
 * the actual words in the cluster.
 */
export function labelClusters(clusters: Cluster[], overrides: Record<number, string> = {}): ClusterTopic[] {
  const termCounts = clusters.map((cluster) => {
    const counts = new Map<string, number>();
    for (const member of cluster.members) {
      for (const token of tokenize(member)) counts.set(token, (counts.get(token) ?? 0) + 1);
    }
    return counts;
  });

  const documentFrequency = new Map<string, number>();
  for (const counts of termCounts) {
    for (const term of counts.keys()) documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
  }

  return clusters.map((cluster, index) => {
    const counts = termCounts[index] ?? new Map<string, number>();
    const total = [...counts.values()].reduce((a, b) => a + b, 0) || 1;
    const scored = [...counts.entries()]
      .map(([term, count]) => {
        const idf = Math.log(1 + clusters.length / (documentFrequency.get(term) ?? 1));
        return { term, score: (count / total) * idf, count };
      })
      .filter((t) => t.term.length >= 3)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    const keywords = scored.map((s) => s.term);
    const generated = keywords.slice(0, 3).join(", ") || `cluster ${cluster.id + 1}`;
    return {
      clusterId: cluster.id,
      label: overrides[cluster.id] ?? generated,
      keywords,
      members: cluster.members,
      size: cluster.members.length,
      coherence: cluster.coherence,
      userNamed: overrides[cluster.id] !== undefined,
    };
  });
}

export interface CreatorLabel {
  name: string;
  topic: string | null;
  confidence: number;
}

/**
 * "Teach me" propagation: the user names a handful of creators, and
 * similar creators inherit the label. Anything below the threshold stays
 * unlabelled and is surfaced for confirmation rather than guessed.
 */
export async function propagateCreatorLabels(
  creators: string[],
  seeds: Array<{ name: string; topic: string }>,
  embedder: Embedder,
  threshold = 0.55,
): Promise<{ labelled: CreatorLabel[]; unlabelled: string[] }> {
  if (creators.length === 0) return { labelled: [], unlabelled: [] };
  const vectors = await embedder.embed([...creators, ...seeds.map((s) => s.name)]);
  const creatorVectors = vectors.slice(0, creators.length);
  const seedVectors = vectors.slice(creators.length);

  const labelled: CreatorLabel[] = [];
  const unlabelled: string[] = [];

  creators.forEach((name, i) => {
    const scores = seeds.map((seed, j) => ({
      topic: seed.topic,
      score: dot(creatorVectors[i] as Float32Array, seedVectors[j] as Float32Array),
    }));
    const best = scores.sort((a, b) => b.score - a.score)[0];
    if (best && best.score >= threshold) {
      labelled.push({ name, topic: best.topic, confidence: best.score });
    } else {
      unlabelled.push(name);
    }
  });

  return { labelled, unlabelled };
}

/** Nearest topic label for any text, used to place a creator in a known cluster. */
export async function assignTopic(text: string, topics: ClusterTopic[], embedder: Embedder): Promise<CreatorLabel> {
  if (topics.length === 0) return { name: text, topic: null, confidence: 0 };
  const vectors = await embedder.embed([text, ...topics.map((t) => t.label)]);
  const target = vectors[0] as Float32Array;
  const scores = topics.map((topic, index) => ({
    topic: topic.label,
    score: dot(target, vectors[index + 1] as Float32Array),
  }));
  const best = scores.sort((a, b) => b.score - a.score)[0];
  return {
    name: text,
    topic: best?.topic ?? null,
    confidence: best?.score ?? 0,
  };
}
