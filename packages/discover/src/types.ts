export type Tier = "fact" | "pattern" | "inference";

export type Section =
  | "attention"
  | "relationships"
  | "interests"
  | "mirror"
  | "ads"
  | "rhythm"
  | "language"
  | "creation"
  | "coverage";

export interface EvidenceSpec {
  /** One line explaining what the evidence shows. */
  summary: string;
  /** Datasets the claim rests on. */
  datasets: string[];
  /** Canonical query; executed against the local store when a user opens the drawer. */
  sql: string | null;
  /** Restrict the preview to these event kinds. */
  kinds?: string[];
  /** When the claim is about labels rather than events, show these sources. */
  labelSources?: string[];
  /** Optional concrete rows for a quick preview. */
  records?: Array<{ label: string; ts?: string | null; detail?: string | null }>;
}

export interface Finding {
  id: string;
  generator: string;
  tier: Tier;
  section: Section;
  title: string;
  body: string;
  effect_size: number | null;
  n: number | null;
  window_a: { label: string; value: number } | null;
  window_b: { label: string; value: number } | null;
  p_value: number | null;
  q_value: number | null;
  evidence: EvidenceSpec;
  caveats: string[];
  score: number;
}

export interface DiscoveryResult {
  findings: Finding[];
  testsRun: number;
  kept: number;
  dropped: number;
  minN: number;
}

export interface DiscoverOptions {
  /** False-discovery rate. */
  fdr?: number;
  minN?: number;
  limit?: number;
  now?: string;
}
