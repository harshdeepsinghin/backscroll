import { parseJsonLoose } from "./providers.ts";
import type { AiProvider, ChatMessage } from "./tools.ts";

/**
 * Small, single-purpose AI tasks.
 *
 * Each one sends the minimum needed for the job: a finding, cluster keywords,
 * creator handles, or aggregate counts. Never message bodies. Every prompt is
 * explicit that the model may not invent figures.
 */

const NEUTRAL = `You are a careful analyst writing inside BackScroll, a local-first tool for a person's own Instagram export.

Rules:
1. Never invent a number. Only use figures present in the input. If a figure is absent, do not estimate it.
2. Describe behaviour, never character. No motive words about people.
3. Do not diagnose mental health, personality or relationships.
4. Be concrete and brief. Plain language beats jargon.
5. Never claim certainty about why something happened.`;

export interface FindingExplainInput {
  title: string;
  body: string;
  tier: string;
  n: number | null;
  effect: number | null;
  qValue: number | null;
  caveats: string[];
}

export async function explainFinding(
  provider: AiProvider,
  finding: FindingExplainInput,
  options: { signal?: AbortSignal } = {},
): Promise<string> {
  const { title, body, tier, n, effect, qValue, caveats } = finding;
  const payload = { title, body, tier, n, effect, qValue, caveats };
  return provider.chat(
    [
      { role: "system", content: `${NEUTRAL}\nExplain one finding in 2 short paragraphs. Say what it means and what it does not mean. Do not repeat every number; use at most three.` },
      {
        role: "user",
        content: `Finding JSON (the only source of numbers):\n${JSON.stringify(payload)}`,
      },
    ],
    { signal: options.signal, temperature: 0.3, maxTokens: 350 },
  );
}

export interface ClusterInput {
  id: number;
  keywords: string[];
  members: string[];
}

export async function nameClusters(
  provider: AiProvider,
  clusters: ClusterInput[],
  options: { signal?: AbortSignal } = {},
): Promise<Array<{ id: number; label: string }>> {
  const trimmed = clusters.slice(0, 12).map((cluster) => ({
    id: cluster.id,
    keywords: cluster.keywords.slice(0, 6),
    members: cluster.members.slice(0, 8),
  }));
  const raw = await provider.chat(
    [
      {
        role: "system",
        content: `${NEUTRAL}\nName each cluster with a 2–4 word topic, in sentence case. Return only JSON: {"topics":[{"id":0,"label":"..."}]}. No commentary.`,
      },
      { role: "user", content: `Clusters:\n${JSON.stringify(trimmed)}` },
    ],
    { signal: options.signal, json: true, temperature: 0.2, maxTokens: 500 },
  );
  const parsed = parseJsonLoose<{ topics?: Array<{ id?: number; label?: string }> }>(raw);
  return (parsed?.topics ?? [])
    .filter((t) => typeof t.id === "number" && typeof t.label === "string")
    .map((t) => ({ id: t.id as number, label: (t.label as string).slice(0, 60) }));
}

export interface CreatorInput {
  name: string;
  signals: Record<string, number>;
}

export async function labelCreators(
  provider: AiProvider,
  creators: CreatorInput[],
  options: { signal?: AbortSignal } = {},
): Promise<Array<{ name: string; topic: string; confidence?: number }>> {
  const trimmed = creators.slice(0, 40).map((creator) => ({
    name: creator.name,
    signals: creator.signals,
  }));
  const raw = await provider.chat(
    [
      {
        role: "system",
        content: `${NEUTRAL}\nYou are given Instagram handles and how often the person engaged with them. Infer the creator's broad topic from the handle alone (food, finance, travel, fitness, design, technology, cricket, film, books, photography, music, news, comedy, fashion, gaming, other). If the handle is ambiguous or opaque, use "Unknown". Return only JSON: {"creators":[{"name":"handle","topic":"Food","confidence":0.8}]}. Do not invent facts about the creator.`,
      },
      { role: "user", content: JSON.stringify(trimmed) },
    ],
    { signal: options.signal, json: true, temperature: 0.1, maxTokens: 1200 },
  );
  const parsed = parseJsonLoose<{ creators?: Array<{ name?: string; topic?: string; confidence?: number }> }>(raw);
  return (parsed?.creators ?? [])
    .filter((c) => typeof c.name === "string" && typeof c.topic === "string")
    .map((c) => ({
      name: c.name as string,
      topic: (c.topic as string).slice(0, 40),
      confidence: typeof c.confidence === "number" ? c.confidence : undefined,
    }));
}

export interface StoryInput {
  window: { start: string | null; end: string | null; events: number; active_days: number; messages: number; threads: number; posts: number };
  top_creators: Array<{ name: string; score: number }>;
  categories: Array<{ category: string; count: number }>;
  mirror: { labels: number; supported: number; unexplained: number; unexplained_examples: string[] };
  language: Array<{ lang: string; share: number }>;
  findings: Array<{ id: string; title: string; tier: string; n: number | null }>;
}

export interface StoryChapter {
  title: string;
  body: string;
  finding_ids: string[];
}

export async function writeStory(
  provider: AiProvider,
  input: StoryInput,
  options: { signal?: AbortSignal } = {},
): Promise<{ chapters: StoryChapter[]; note: string | null }> {
  const raw = await provider.chat(
    [
      {
        role: "system",
        content: `${NEUTRAL}\nWrite a short private annual-style narrative from the aggregate summary. 4 to 5 chapters. Each chapter: a 2–5 word title, then 2–3 sentences. You may reference finding ids that exist in the input. Do not add numbers that are not in the input. Do not moralise. Return only JSON: {"chapters":[{"title":"...","body":"...","finding_ids":["..."]}],"note":"..."} .`,
      },
      { role: "user", content: JSON.stringify(input) },
    ],
    { signal: options.signal, json: true, temperature: 0.4, maxTokens: 1400 },
  );
  const parsed = parseJsonLoose<{ chapters?: StoryChapter[]; note?: string }>(raw);
  return {
    chapters: (parsed?.chapters ?? [])
      .filter((c) => typeof c.title === "string" && typeof c.body === "string")
      .slice(0, 6)
      .map((c) => ({
        title: c.title.slice(0, 80),
        body: c.body.slice(0, 700),
        finding_ids: Array.isArray(c.finding_ids) ? c.finding_ids.slice(0, 5) : [],
      })),
    note: typeof parsed?.note === "string" ? parsed.note : null,
  };
}

/** Exactly what a task sends, for the consent panel. */
export function previewPayload(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function messagePreview(messages: ChatMessage[]): string {
  return messages
    .map((m) => `${m.role.toUpperCase()}:\n${m.content}`)
    .join("\n\n")
    .slice(0, 4000);
}
