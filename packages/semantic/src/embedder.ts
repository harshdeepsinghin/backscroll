/**
 * Embeddings.
 *
 * Two tiers, both local:
 *  - the hashing embedder is the default: instant, deterministic, no download,
 *    good enough for grouping related search terms and creator names
 *  - the Transformers.js embedder is opt-in and multilingual; the model is
 *    cached by the browser after first use
 *
 * Nothing here ever sends text anywhere. The only network request is the model
 * download, and only when the user explicitly enables it.
 */

export interface Embedder {
  id: string;
  dims: number;
  embed(texts: string[], onProgress?: (done: number, total: number) => void): Promise<Float32Array[]>;
}

export interface TransformersLike {
  pipeline: (task: string, model: string, options?: Record<string, unknown>) => Promise<unknown>;
  env?: { allowLocalModels?: boolean; allowRemoteModels?: boolean; cacheDir?: string };
}

const HASH_DIMS = 256;

/** Loaded by name so bundlers do not try to resolve an optional dependency. */
const TRANSFORMERS_MODULE = "@huggingface/transformers";

/**
 * Deterministic feature hashing over character n-grams and word unigrams.
 * Character trigrams make it tolerant of code-mixing and spelling variants
 * ("sourdough" / "sour dough"), which matters for Hinglish queries.
 */
export function createHashEmbedder(dims = HASH_DIMS): Embedder {
  return {
    id: `hash-${dims}`,
    dims,
    async embed(texts, onProgress) {
      const out: Float32Array[] = [];
      texts.forEach((text, index) => {
        out.push(hashEmbed(text, dims));
        onProgress?.(index + 1, texts.length);
      });
      return out;
    },
  };
}

export function hashEmbed(text: string, dims = HASH_DIMS): Float32Array {
  const vector = new Float32Array(dims);
  const normalised = text.normalize("NFKC").toLowerCase().trim();
  if (normalised === "") return vector;

  const words = normalised.match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const word of words) {
    addFeature(vector, `w:${word}`, 1);
    const padded = `^${word}$`;
    for (let i = 0; i + 3 <= padded.length; i += 1) addFeature(vector, `c:${padded.slice(i, i + 3)}`, 0.35);
  }
  for (let i = 0; i + 1 < words.length; i += 1) addFeature(vector, `b:${words[i]} ${words[i + 1]}`, 0.5);

  return l2Normalise(vector);
}

function addFeature(vector: Float32Array, feature: string, weight: number): void {
  const h = fnv1a(feature);
  const index = h % vector.length;
  const sign = (h & 0x80000000) === 0 ? 1 : -1;
  vector[index] = (vector[index] ?? 0) + sign * weight;
}

function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function l2Normalise(vector: Float32Array): Float32Array {
  let norm = 0;
  for (const v of vector) norm += v * v;
  norm = Math.sqrt(norm);
  if (norm === 0) return vector;
  for (let i = 0; i < vector.length; i += 1) vector[i] = (vector[i] ?? 0) / norm;
  return vector;
}

/**
 * Opt-in multilingual embedder.
 *
 * The dependency is loaded at runtime so the base app stays small and works
 * offline. If the import fails (not installed, offline, old browser) the caller
 * falls back to the hashing embedder.
 */
export async function createTransformersEmbedder(
  model = "Xenova/multilingual-e5-small",
  loader?: () => Promise<TransformersLike>,
): Promise<Embedder> {
  const mod = loader
    ? await loader()
    : ((await import(/* @vite-ignore */ TRANSFORMERS_MODULE)) as unknown as TransformersLike);
  if (mod.env) {
    mod.env.allowLocalModels = true;
    mod.env.allowRemoteModels = true;
  }
  const extractor = (await mod.pipeline("feature-extraction", model, {
    dtype: "q8",
  })) as (texts: string[], options: Record<string, unknown>) => Promise<{ data: Float32Array; dims: number[] }>;

  return {
    id: `transformers:${model}`,
    dims: 384,
    async embed(texts, onProgress) {
      const batchSize = 16;
      const out: Float32Array[] = [];
      for (let start = 0; start < texts.length; start += batchSize) {
        const batch = texts.slice(start, start + batchSize);
        const result = await extractor(batch, { pooling: "mean", normalize: true });
        const width = result.dims[result.dims.length - 1] ?? 384;
        for (let i = 0; i < batch.length; i += 1) {
          out.push(result.data.slice(i * width, (i + 1) * width));
        }
        onProgress?.(Math.min(texts.length, start + batch.length), texts.length);
      }
      return out;
    },
  };
}

/** Cosine similarity for already-normalised vectors. */
export function dot(a: Float32Array, b: Float32Array): number {
  let total = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) total += (a[i] ?? 0) * (b[i] ?? 0);
  return total;
}
