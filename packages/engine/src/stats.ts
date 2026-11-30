/**
 * Statistics used by the analytics layer.
 *
 * Everything here is deterministic and dependency-free. Functions return plain
 * numbers and handle empty inputs explicitly, because "no data" must never
 * silently become a zero that looks like a measurement.
 */

export function sum(values: number[]): number {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return sum(values) / values.length;
}

export function median(values: number[]): number | null {
  return quantile(values, 0.5);
}

export function quantile(values: number[], q: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const clamped = Math.min(1, Math.max(0, q));
  const pos = (sorted.length - 1) * clamped;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo] ?? 0;
  const b = sorted[hi] ?? a;
  return a + (b - a) * (pos - lo);
}

/** Gini coefficient, 0 = perfectly even, approaching 1 = fully concentrated. */
export function gini(values: number[]): number | null {
  const xs = values.filter((v) => v >= 0).sort((a, b) => a - b);
  const n = xs.length;
  if (n === 0) return null;
  const total = sum(xs);
  if (total === 0) return null;
  let weighted = 0;
  for (let i = 0; i < n; i += 1) weighted += (i + 1) * (xs[i] ?? 0);
  return (2 * weighted) / (n * total) - (n + 1) / n;
}

/** Herfindahl-Hirschman index, 0..1. */
export function hhi(values: number[]): number | null {
  const total = sum(values);
  if (total === 0) return null;
  let acc = 0;
  for (const v of values) acc += (v / total) ** 2;
  return acc;
}

export function topKShare(values: number[], k: number): number | null {
  const total = sum(values);
  if (total === 0) return null;
  const top = [...values].sort((a, b) => b - a).slice(0, k);
  return sum(top) / total;
}

export function entropy(values: number[]): number | null {
  const total = sum(values);
  if (total === 0) return null;
  let h = 0;
  for (const v of values) {
    if (v <= 0) continue;
    const p = v / total;
    h -= p * Math.log2(p);
  }
  return h;
}

export function jaccard<T>(a: Iterable<T>, b: Iterable<T>): number | null {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 && setB.size === 0) return null;
  let intersection = 0;
  for (const value of setA) if (setB.has(value)) intersection += 1;
  return intersection / (setA.size + setB.size - intersection);
}

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / Math.sqrt(na * nb);
}

/** Least-squares slope per unit x. */
export function linearSlope(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;
  const mx = sum(xs.slice(0, n)) / n;
  const my = sum(ys.slice(0, n)) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = (xs[i] ?? 0) - mx;
    num += dx * ((ys[i] ?? 0) - my);
    den += dx * dx;
  }
  return den === 0 ? null : num / den;
}

/** Robust z-score using median and MAD. */
export function robustZ(value: number, series: number[]): number | null {
  if (series.length < 3) return null;
  const med = median(series);
  if (med === null) return null;
  const deviations = series.map((v) => Math.abs(v - med));
  const mad = median(deviations);
  if (mad === null || mad === 0) return null;
  return (0.6745 * (value - med)) / mad;
}

/** Circular mean and concentration for hour-of-day data. */
export function circularHour(hours: number[]): { meanHour: number | null; variance: number | null } {
  if (hours.length === 0) return { meanHour: null, variance: null };
  let sin = 0;
  let cos = 0;
  for (const h of hours) {
    const angle = (h / 24) * Math.PI * 2;
    sin += Math.sin(angle);
    cos += Math.cos(angle);
  }
  const n = hours.length;
  sin /= n;
  cos /= n;
  const r = Math.hypot(sin, cos);
  let meanAngle = Math.atan2(sin, cos);
  if (meanAngle < 0) meanAngle += Math.PI * 2;
  return {
    meanHour: (meanAngle / (Math.PI * 2)) * 24,
    variance: 1 - r,
  };
}

/** Two-sided p-value from a z score. */
export function twoSidedP(z: number): number {
  return Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(z)))));
}

export function normalCdf(z: number): number {
  // Abramowitz & Stegun 7.1.26 on erf.
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const erf =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-(z * z) / 2);
  return 0.5 * (1 + (z >= 0 ? erf : -erf));
}

/**
 * Benjamini–Hochberg q-values in the input order.
 * Hundreds of tests run per import; without this, noise becomes "discovery".
 */
export function benjaminiHochberg(pValues: number[]): number[] {
  const n = pValues.length;
  if (n === 0) return [];
  const indexed = pValues.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const q = new Array<number>(n).fill(1);
  let previous = 1;
  for (let rank = n; rank >= 1; rank -= 1) {
    const entry = indexed[rank - 1];
    if (!entry) continue;
    const value = Math.min(previous, (entry.p * n) / rank);
    q[entry.i] = value;
    previous = value;
  }
  return q;
}

export interface LogOddsTerm {
  term: string;
  countA: number;
  countB: number;
  logOdds: number;
  z: number;
  p: number;
}

/**
 * Monroe et al. weighted log-odds with an informative Dirichlet prior. Used to
 * find the words that distinguish one person's conversation (or one year) from
 * the rest, without over-rewarding rare words.
 */
export function distinctiveTerms(
  countA: Map<string, number>,
  totalA: number,
  countB: Map<string, number>,
  totalB: number,
  options: { prior?: number; minCount?: number; limit?: number } = {},
): LogOddsTerm[] {
  const prior = options.prior ?? 0.5;
  const minCount = options.minCount ?? 2;
  const limit = options.limit ?? 25;
  const vocab = new Set([...countA.keys(), ...countB.keys()]);
  const terms: LogOddsTerm[] = [];

  for (const term of vocab) {
    const a = countA.get(term) ?? 0;
    const b = countB.get(term) ?? 0;
    if (a + b < minCount) continue;
    const oddsA = (a + prior) / (totalA - a + prior);
    const oddsB = (b + prior) / (totalB - b + prior);
    const logOdds = Math.log(oddsA) - Math.log(oddsB);
    const variance =
      1 / (a + prior) + 1 / (totalA - a + prior) + 1 / (b + prior) + 1 / (totalB - b + prior);
    const z = logOdds / Math.sqrt(variance);
    terms.push({ term, countA: a, countB: b, logOdds, z, p: twoSidedP(z) });
  }

  return terms.sort((x, y) => Math.abs(y.z) - Math.abs(x.z)).slice(0, limit);
}

export interface ChangePoint {
  index: number;
  before: number;
  after: number;
  gain: number;
}

/**
 * Binary segmentation on a univariate series with a BIC-style penalty.
 * Deliberately simple and inspectable: the UI shows the windows compared, so a
 * user can check the claim rather than trust a black box.
 */
export function changepoints(
  values: number[],
  options: { minSize?: number; penalty?: number; maxPoints?: number } = {},
): ChangePoint[] {
  const minSize = options.minSize ?? 3;
  const penaltyFactor = options.penalty ?? 2;
  const maxPoints = options.maxPoints ?? 6;
  const found: ChangePoint[] = [];

  const sse = (from: number, to: number): number => {
    const slice = values.slice(from, to);
    if (slice.length === 0) return 0;
    const m = sum(slice) / slice.length;
    let acc = 0;
    for (const v of slice) acc += (v - m) ** 2;
    return acc;
  };

  const recurse = (from: number, to: number, depth: number): void => {
    if (depth > maxPoints || to - from < minSize * 2) return;
    const base = sse(from, to);
    if (base === 0) return;
    const sigma2 = base / (to - from);
    const penalty = penaltyFactor * Math.log(to - from) * Math.max(sigma2, 1e-6);

    let bestIndex = -1;
    let bestGain = 0;
    let bestBefore = 0;
    let bestAfter = 0;
    for (let split = from + minSize; split <= to - minSize; split += 1) {
      const left = sse(from, split);
      const right = sse(split, to);
      const improvement = base - (left + right);
      if (improvement > bestGain) {
        bestGain = improvement;
        bestIndex = split;
        const a = values.slice(from, split);
        const b = values.slice(split, to);
        bestBefore = sum(a) / a.length;
        bestAfter = sum(b) / b.length;
      }
    }

    if (bestIndex < 0 || bestGain < penalty) return;
    found.push({ index: bestIndex, before: bestBefore, after: bestAfter, gain: bestGain });
    recurse(from, bestIndex, depth + 1);
    recurse(bestIndex, to, depth + 1);
  };

  recurse(0, values.length, 0);
  return found.sort((a, b) => a.index - b.index);
}

/** Proportional change with a guard for zero baselines. */
export function relativeChange(before: number, after: number): number | null {
  if (before === 0) return after === 0 ? 0 : null;
  return (after - before) / before;
}

/** Wilson score interval, used for share estimates with small samples. */
export function wilsonInterval(successes: number, n: number, z = 1.96): { low: number; high: number } | null {
  if (n === 0) return null;
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const centre = p + (z * z) / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return {
    low: Math.max(0, (centre - margin) / denom),
    high: Math.min(1, (centre + margin) / denom),
  };
}

/** Shannon diversity normalised by log(k), for comparing category mixes. */
export function diversity(values: number[]): number | null {
  const positive = values.filter((v) => v > 0);
  if (positive.length === 0) return null;
  const h = entropy(positive);
  if (h === null) return null;
  return positive.length === 1 ? 0 : h / Math.log2(positive.length);
}
