import type { ImportResult } from "@backscroll/schema";
import { benjaminiHochberg, type Analysis } from "@backscroll/engine";
import { generateFindings, scoreFinding } from "./generators.ts";
import type { DiscoverOptions, DiscoveryResult, Finding } from "./types.ts";

export * from "./types.ts";
export { generateFindings, scoreFinding } from "./generators.ts";

/**
 * The discovery pass.
 *
 * Hundreds of candidate findings are generated, then tested. Statistical claims
 * go through Benjamini–Hochberg so that a large archive does not produce a pile
 * of coincidences dressed as insight. Facts skip the test but still need a
 * minimum sample and always carry evidence.
 */
export function discover(
  analysis: Analysis,
  data: ImportResult,
  options: DiscoverOptions = {},
): DiscoveryResult {
  const fdr = options.fdr ?? 0.1;
  const minN = options.minN ?? 8;
  const limit = options.limit ?? 40;

  const drafts = generateFindings({ analysis, data, now: options.now ?? new Date().toISOString() });

  const tested = drafts.filter((d) => d.p_value !== null);
  const qValues = benjaminiHochberg(tested.map((d) => d.p_value as number));
  const qByIndex = new Map<number, number>();
  tested.forEach((d, i) => qByIndex.set(drafts.indexOf(d), qValues[i] ?? 1));

  const candidates: Finding[] = [];
  let dropped = 0;

  drafts.forEach((draft, index) => {
    const q = qByIndex.get(index) ?? null;
    const n = draft.n;
    if (draft.p_value !== null) {
      if (q === null || q > fdr) {
        dropped += 1;
        return;
      }
      if (n !== null && n < minN) {
        dropped += 1;
        return;
      }
    }

    const finding: Finding = {
      id: `f_${stableHash(`${draft.generator}|${draft.title}`)}`,
      generator: draft.generator,
      tier: draft.tier,
      section: draft.section,
      title: draft.title,
      body: draft.body,
      effect_size: draft.effect_size,
      n: n,
      window_a: draft.window_a,
      window_b: draft.window_b,
      p_value: draft.p_value,
      q_value: q,
      evidence: draft.evidence,
      caveats: draft.caveats ?? [],
      score: 0,
    };
    finding.score = scoreFinding(finding);
    candidates.push(finding);
  });

  const seen = new Set<string>();
  const findings = candidates
    .sort((a, b) => b.score - a.score)
    .filter((f) => {
      const key = f.title.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);

  return {
    findings,
    testsRun: tested.length,
    kept: findings.length,
    dropped,
    minN,
  };
}

function stableHash(value: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < value.length; i += 1) {
    h1 = Math.imul(h1 ^ value.charCodeAt(i), 0x01000193);
    h2 = Math.imul(h2 ^ (value.charCodeAt(i) + i), 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}
