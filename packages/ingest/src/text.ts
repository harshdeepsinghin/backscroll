/**
 * Text repair and language heuristics.
 *
 * Meta's JSON exporter double-encodes non-ASCII text: the UTF-8 bytes of a
 * string are interpreted as Latin-1 and then escaped as \u00XX. Every Hindi,
 * Tamil, Arabic or emoji string arrives as garbage. We repair it strictly:
 * only when every code unit fits in a byte, the re-decoded sequence is valid
 * UTF-8, and the result actually differs. Anything ambiguous is left alone.
 */

const MOJIBAKE_LIKE = /[\u0080-\u00ff]/;
const UTF8 = new TextDecoder("utf-8", { fatal: true });

export function fixMojibake(input: string): string {
  if (!MOJIBAKE_LIKE.test(input)) return input;
  let text = input;

  for (let pass = 0; pass < 2; pass += 1) {
    if (!MOJIBAKE_LIKE.test(text)) return text;

    const bytes = new Uint8Array(text.length);
    let high = false;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      if (code > 0xff) return text;
      if (code > 0x7f) high = true;
      bytes[i] = code;
    }
    if (!high) return text;

    let decoded: string;
    try {
      decoded = UTF8.decode(bytes);
    } catch {
      return text;
    }
    if (decoded === text || decoded.includes("\ufffd")) return text;
    text = decoded;
  }
  return text;
}

/**
 * Repair every string value in a parsed JSON tree, in place.
 *
 * A cache makes repeated display names cheap. Object keys are deliberately not
 * touched: a key is structure, and mangling it would hide a schema change we
 * want to notice.
 */
export function repairDeep<T>(value: T, cache = new Map<string, string>()): T {
  const walk = (node: unknown, depth: number): unknown => {
    if (typeof node === "string") {
      const hit = cache.get(node);
      if (hit !== undefined) return hit;
      const fixed = fixMojibake(node);
      if (cache.size < 20_000) cache.set(node, fixed);
      return fixed;
    }
    if (depth > 64 || node === null || typeof node !== "object") return node;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) node[i] = walk(node[i], depth + 1);
      return node;
    }
    const obj = node as Record<string, unknown>;
    for (const key of Object.keys(obj)) obj[key] = walk(obj[key], depth + 1);
    return obj;
  };
  return walk(value, 0) as T;
}

const SCRIPTS: Array<{ name: string; re: RegExp }> = [
  { name: "devanagari", re: /[\u0900-\u097f]/g },
  { name: "tamil", re: /[\u0b80-\u0bff]/g },
  { name: "bengali", re: /[\u0980-\u09ff]/g },
  { name: "telugu", re: /[\u0c00-\u0c7f]/g },
  { name: "kannada", re: /[\u0c80-\u0cff]/g },
  { name: "malayalam", re: /[\u0d00-\u0d7f]/g },
  { name: "gurmukhi", re: /[\u0a00-\u0a7f]/g },
  { name: "gujarati", re: /[\u0a80-\u0aff]/g },
  { name: "arabic", re: /[\u0600-\u06ff]/g },
  { name: "hebrew", re: /[\u0590-\u05ff]/g },
  { name: "cyrillic", re: /[\u0400-\u04ff]/g },
  { name: "han", re: /[\u4e00-\u9fff]/g },
  { name: "hiragana", re: /[\u3040-\u309f]/g },
  { name: "katakana", re: /[\u30a0-\u30ff]/g },
  { name: "hangul", re: /[\uac00-\ud7af]/g },
  { name: "thai", re: /[\u0e00-\u0e7f]/g },
];

export type ScriptName = "latin" | "mixed" | string;

export interface ScriptStats {
  script: ScriptName;
  /** Non-Latin letters as a share of all letters. */
  nonLatinShare: number;
  counts: Record<string, number>;
}

export function scriptStats(input: string): ScriptStats {
  const counts: Record<string, number> = {};
  let total = 0;
  for (const { name, re } of SCRIPTS) {
    const n = (input.match(re) ?? []).length;
    if (n > 0) {
      counts[name] = n;
      total += n;
    }
  }
  const letters = (input.match(/\p{L}/gu) ?? []).length;
  if (total === 0 || letters === 0) {
    return { script: "latin", nonLatinShare: 0, counts };
  }
  let best = "latin";
  let bestCount = 0;
  for (const [name, n] of Object.entries(counts)) {
    if (n > bestCount) {
      best = name;
      bestCount = n;
    }
  }
  const share = total / letters;
  const script: ScriptName = share < 0.05 ? "latin" : Object.keys(counts).length > 1 ? "mixed" : best;
  return { script, nonLatinShare: share, counts };
}

/**
 * Cheap romanised-Indic signal. This is a heuristic, not a language classifier:
 * it only helps separate "Hinglish" from plain English in a UI badge. The
 * semantic layer does the real work with a multilingual embedder.
 */
const HINGLISH_TOKENS = new Set([
  "hai", "hain", "nahi", "nahin", "kya", "kyu", "kyun", "bhai", "yaar", "bro",
  "acha", "achha", "matlab", "toh", "bhi", "mera", "meri", "tum", "aap", "hum",
  "karo", "kar", "raha", "rahi", "gaya", "gayi", "abhi", "kal", "aaj", "bohot",
  "bahut", "thoda", "sahi", "bata", "bol", "dekh", "chal", "haan", "han", "kyunki",
  "lekin", "phir", "sab", "kuch", "kaise", "kahan", "kitna", "paisa", "kaam",
]);

const TANGLISH_TOKENS = new Set([
  "enna", "epdi", "eppadi", "illai", "illa", "seri", "da", "di", "poda", "vanakkam",
  "nalla", "romba", "konjam", "enna", "sollu", "pesu", "thaan", "irukku", "poi",
]);

export interface LanguageGuess {
  /** ISO 639-1-ish code, or "und" when undetermined. */
  lang: string;
  script: ScriptName;
  /** 0..1 confidence in the code-mixing guess. */
  codeMixScore: number;
  hinglish: boolean;
  tanglish: boolean;
}

export function guessLanguage(text: string): LanguageGuess {
  const stats = scriptStats(text);
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  if (stats.script === "devanagari") {
    return { lang: "hi", script: "devanagari", codeMixScore: 0, hinglish: false, tanglish: false };
  }
  if (stats.script === "tamil") {
    return { lang: "ta", script: "tamil", codeMixScore: 0, hinglish: false, tanglish: false };
  }
  if (stats.script === "bengali") {
    return { lang: "bn", script: "bengali", codeMixScore: 0, hinglish: false, tanglish: false };
  }
  if (stats.script === "arabic") {
    return { lang: "ar", script: "arabic", codeMixScore: 0, hinglish: false, tanglish: false };
  }
  if (stats.script === "han") {
    return { lang: "zh", script: "han", codeMixScore: 0, hinglish: false, tanglish: false };
  }
  if (stats.script === "latin" || words.length > 0) {
    let hi = 0;
    let ta = 0;
    for (const w of words) {
      if (HINGLISH_TOKENS.has(w)) hi += 1;
      if (TANGLISH_TOKENS.has(w)) ta += 1;
    }
    const hits = Math.max(hi, ta);
    const score = words.length === 0 ? 0 : Math.min(1, (hits / words.length) * 3);
    if (hits >= 2 && score > 0.25) {
      return {
        lang: hi >= ta ? "hi-Latn" : "ta-Latn",
        script: "latin",
        codeMixScore: score,
        hinglish: hi >= ta,
        tanglish: ta > hi,
      };
    }
    return { lang: words.length > 0 ? "en" : "und", script: stats.script, codeMixScore: 0, hinglish: false, tanglish: false };
  }
  return {
    lang: "und",
    script: stats.script,
    codeMixScore: 0,
    hinglish: false,
    tanglish: false,
  };
}

/** Remove control characters that break rendering, keep newlines and tabs. */
export function cleanText(input: string): string {
  return input.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}
