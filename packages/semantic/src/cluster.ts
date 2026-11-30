import { dot, l2Normalise, type Embedder } from "./embedder.ts";

export interface Cluster {
  id: number;
  members: string[];
  centroid: Float32Array;
  /** Average cosine similarity of members to the centroid. */
  coherence: number;
}

export interface ClusterResult {
  clusters: Cluster[];
  assignments: number[];
  k: number;
}

export interface ClusterOptions {
  /** Try every k in [minK, maxK] and pick the best separated. */
  minK?: number;
  maxK?: number;
  /** Assignments below this cosine similarity are left unclustered. */
  minSimilarity?: number;
  seed?: number;
}

/**
 * Spherical k-means with k-means++ seeding.
 *
 * Personal-scale data is small (hundreds to low thousands of vectors), so we
 * try a few values of k and choose by mean silhouette on cosine distance rather
 * than guessing. Deterministic seed keeps results reproducible across reloads.
 */
export async function clusterTexts(
  texts: string[],
  embedder: Embedder,
  options: ClusterOptions = {},
): Promise<ClusterResult> {
  const vectors = await embedder.embed(texts);
  return clusterVectors(vectors, texts, options);
}

export function clusterVectors(
  vectors: Float32Array[],
  labels: string[],
  options: ClusterOptions = {},
): ClusterResult {
  const n = vectors.length;
  if (n === 0) return { clusters: [], assignments: [], k: 0 };

  const normalised = vectors.map((v) => l2Normalise(v));
  const minK = Math.max(1, options.minK ?? 2);
  const maxK = Math.min(options.maxK ?? 8, Math.max(1, Math.floor(n / 3)));

  if (n < 4 || maxK < minK) {
    const centroid = centroidOf(normalised);
    const members = labels.slice();
    return {
      clusters: [{ id: 0, members, centroid, coherence: meanCoherence(normalised, centroid) }],
      assignments: new Array<number>(n).fill(0),
      k: 1,
    };
  }

  let best: { assignments: number[]; score: number; k: number } | null = null;
  for (let k = minK; k <= maxK; k += 1) {
    const assignments = kmeans(normalised, k, options.seed ?? 42);
    const score = silhouette(normalised, assignments, k);
    if (!best || score > best.score) best = { assignments, score, k };
  }

  const k = best?.k ?? 1;
  const assignments = best?.assignments ?? new Array<number>(n).fill(0);
  const clusters: Cluster[] = [];

  for (let id = 0; id < k; id += 1) {
    const memberVectors = normalised.filter((_, i) => assignments[i] === id);
    if (memberVectors.length === 0) continue;
    const centroid = centroidOf(memberVectors);
    const memberLabels = labels.filter((_, i) => assignments[i] === id);
    clusters.push({
      id,
      members: memberLabels,
      centroid,
      coherence: meanCoherence(memberVectors, centroid),
    });
  }

  return { clusters, assignments, k: clusters.length };
}

function kmeans(vectors: Float32Array[], k: number, seed: number): number[] {
  const rng = mulberry32(seed);
  const centroids = kmeansPlusPlus(vectors, k, rng);
  const assignments = new Array<number>(vectors.length).fill(0);

  for (let iteration = 0; iteration < 40; iteration += 1) {
    let changed = false;
    vectors.forEach((vector, i) => {
      let best = 0;
      let bestScore = -Infinity;
      centroids.forEach((centroid, c) => {
        const score = dot(vector, centroid);
        if (score > bestScore) {
          bestScore = score;
          best = c;
        }
      });
      if (assignments[i] !== best) changed = true;
      assignments[i] = best;
    });

    for (let c = 0; c < k; c += 1) {
      const group = vectors.filter((_, i) => assignments[i] === c);
      if (group.length === 0) continue;
      centroids[c] = centroidOf(group);
    }
    if (!changed) break;
  }

  return assignments;
}

function kmeansPlusPlus(vectors: Float32Array[], k: number, rng: () => number): Float32Array[] {
  const centroids: Float32Array[] = [vectors[Math.floor(rng() * vectors.length)] as Float32Array];
  while (centroids.length < k) {
    const distances = vectors.map((vector) => {
      let best = 1;
      for (const centroid of centroids) best = Math.min(best, 1 - dot(vector, centroid));
      return Math.max(best, 0);
    });
    const total = distances.reduce((a, b) => a + b, 0);
    let target = rng() * total;
    let index = 0;
    for (let i = 0; i < distances.length; i += 1) {
      target -= distances[i] ?? 0;
      if (target <= 0) {
        index = i;
        break;
      }
    }
    centroids.push(vectors[index] as Float32Array);
  }
  return centroids;
}

function centroidOf(vectors: Float32Array[]): Float32Array {
  const dims = vectors[0]?.length ?? 0;
  const centroid = new Float32Array(dims);
  for (const vector of vectors) {
    for (let i = 0; i < dims; i += 1) centroid[i] = (centroid[i] ?? 0) + (vector[i] ?? 0);
  }
  return l2Normalise(centroid);
}

function meanCoherence(vectors: Float32Array[], centroid: Float32Array): number {
  if (vectors.length === 0) return 0;
  let total = 0;
  for (const vector of vectors) total += dot(vector, centroid);
  return total / vectors.length;
}

function silhouette(vectors: Float32Array[], assignments: number[], k: number): number {
  if (k <= 1) return 0;
  const scores: number[] = [];
  const sample = Math.min(vectors.length, 300);
  const step = Math.max(1, Math.floor(vectors.length / sample));

  for (let i = 0; i < vectors.length; i += step) {
    const own = assignments[i] ?? 0;
    const a = meanDistanceToOwn(vectors, assignments, i, own);
    let b = Infinity;
    for (let c = 0; c < k; c += 1) {
      if (c === own) continue;
      b = Math.min(b, meanDistanceToCluster(vectors, assignments, i, c));
    }
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const denom = Math.max(a, b);
    scores.push(denom === 0 ? 0 : (b - a) / denom);
  }
  if (scores.length === 0) return 0;
  return scores.reduce((x, y) => x + y, 0) / scores.length;
}

function meanDistanceToOwn(vectors: Float32Array[], assignments: number[], index: number, cluster: number): number {
  let total = 0;
  let count = 0;
  for (let j = 0; j < vectors.length; j += 1) {
    if (j === index || assignments[j] !== cluster) continue;
    total += 1 - dot(vectors[index] as Float32Array, vectors[j] as Float32Array);
    count += 1;
  }
  return count === 0 ? 0 : total / count;
}

function meanDistanceToCluster(
  vectors: Float32Array[],
  assignments: number[],
  index: number,
  cluster: number,
): number {
  let total = 0;
  let count = 0;
  for (let j = 0; j < vectors.length; j += 1) {
    if (assignments[j] !== cluster) continue;
    total += 1 - dot(vectors[index] as Float32Array, vectors[j] as Float32Array);
    count += 1;
  }
  return count === 0 ? Infinity : total / count;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
