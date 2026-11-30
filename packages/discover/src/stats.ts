import { normalCdf } from "@backscroll/engine";

/** Two-sided p-value for a difference of proportions (pooled). */
export function twoProportionP(
  successesA: number,
  totalA: number,
  successesB: number,
  totalB: number,
): number | null {
  if (totalA === 0 || totalB === 0) return null;
  const pA = successesA / totalA;
  const pB = successesB / totalB;
  const pooled = (successesA + successesB) / (totalA + totalB);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / totalA + 1 / totalB));
  if (se === 0) return null;
  return 2 * (1 - normalCdf(Math.abs((pA - pB) / se)));
}

/** Welch's t statistic, normal approximation for p. */
export function welchP(a: number[], b: number[]): { t: number; p: number } | null {
  if (a.length < 2 || b.length < 2) return null;
  const meanA = a.reduce((x, y) => x + y, 0) / a.length;
  const meanB = b.reduce((x, y) => x + y, 0) / b.length;
  const varA = variance(a, meanA);
  const varB = variance(b, meanB);
  const se = Math.sqrt(varA / a.length + varB / b.length);
  if (se === 0) return null;
  const t = (meanA - meanB) / se;
  return { t, p: 2 * (1 - normalCdf(Math.abs(t))) };
}

function variance(values: number[], mean: number): number {
  if (values.length < 2) return 0;
  let total = 0;
  for (const v of values) total += (v - mean) ** 2;
  return total / (values.length - 1);
}

/** Binomial test against p0 via a normal approximation, with continuity ignored. */
export function binomialP(successes: number, n: number, p0 = 0.5): number | null {
  if (n === 0) return null;
  const p = successes / n;
  const se = Math.sqrt((p0 * (1 - p0)) / n);
  if (se === 0) return null;
  return 2 * (1 - normalCdf(Math.abs((p - p0) / se)));
}

export function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

export function pct(value: number | null, digits = 0): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export function ratio(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value >= 10 ? value.toFixed(0) : value.toFixed(1);
}

export function monthLabel(month: string): string {
  const [year, m] = month.split("-");
  const date = new Date(Date.UTC(Number(year), Number(m) - 1, 1));
  return date.toLocaleDateString("en", { month: "short", year: "numeric", timeZone: "UTC" });
}

export function dateLabel(iso: string | null): string {
  if (!iso) return "unknown";
  return new Date(iso).toLocaleDateString("en", { month: "short", year: "numeric", timeZone: "UTC" });
}
