import type { ProviderKind } from "@backscroll/ai";

export interface AiSettings {
  kind: ProviderKind;
  model: string;
  baseUrl: string;
  /** Persist the key in localStorage instead of sessionStorage. */
  rememberKey: boolean;
  /** Explicit consent for aggregates and handles to leave the device. */
  consent: boolean;
}

export const DEFAULT_AI: AiSettings = {
  kind: "none",
  model: "",
  baseUrl: "",
  rememberKey: false,
  consent: false,
};

const SETTINGS_KEY = "backscroll.ai.v1";
const KEY_NAME = "backscroll.ai.key.v1";

export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_AI;
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    return { ...DEFAULT_AI, ...parsed };
  } catch {
    return DEFAULT_AI;
  }
}

export function saveAiSettings(settings: AiSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // storage can be unavailable in private modes
  }
}

/**
 * Keys live in sessionStorage by default and are gone when the tab closes.
 * "Remember" is an explicit, separate choice. Keys are never exported.
 */
export function loadApiKey(remember: boolean): string {
  try {
    return (remember ? localStorage : sessionStorage).getItem(KEY_NAME) ?? "";
  } catch {
    return "";
  }
}

export function saveApiKey(key: string, remember: boolean): void {
  try {
    const primary = remember ? localStorage : sessionStorage;
    const secondary = remember ? sessionStorage : localStorage;
    if (key) primary.setItem(KEY_NAME, key);
    else primary.removeItem(KEY_NAME);
    secondary.removeItem(KEY_NAME);
  } catch {
    // ignore
  }
}

export function forgetApiKey(): void {
  try {
    localStorage.removeItem(KEY_NAME);
    sessionStorage.removeItem(KEY_NAME);
  } catch {
    // ignore
  }
}
