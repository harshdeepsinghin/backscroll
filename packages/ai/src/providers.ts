import type { AiProvider, AiStatus, ChatMessage, ChatOptions } from "./tools.ts";

/**
 * Providers, cheapest and most private first.
 *
 * The key never leaves this device except in the request to the provider the
 * user chose. Every call is routed through a guarded fetch supplied by the app,
 * which records the destination and refuses unconfigured hosts.
 */

export type ProviderKind =
  | "none"
  | "chrome"
  | "ollama"
  | "openai"
  | "anthropic"
  | "gemini"
  | "openrouter"
  | "groq"
  | "deepseek"
  | "mistral"
  | "custom";

export interface AiConfig {
  kind: ProviderKind;
  model: string;
  baseUrl?: string;
  apiKey?: string;
}

export interface ProviderPreset {
  kind: ProviderKind;
  label: string;
  baseUrl: string;
  defaultModel: string;
  keyUrl: string | null;
  local: boolean;
  note: string;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    kind: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4.1-mini",
    keyUrl: "https://platform.openai.com/api-keys",
    local: false,
    note: "Broad model choice, strong structured output.",
  },
  {
    kind: "anthropic",
    label: "Anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-sonnet-4-5",
    keyUrl: "https://console.anthropic.com/settings/keys",
    local: false,
    note: "Careful, well-written narration.",
  },
  {
    kind: "gemini",
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-2.5-flash",
    keyUrl: "https://aistudio.google.com/app/apikey",
    local: false,
    note: "Free tier available from Google.",
  },
  {
    kind: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-4.1-mini",
    keyUrl: "https://openrouter.ai/keys",
    local: false,
    note: "One key for many providers.",
  },
  {
    kind: "groq",
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    keyUrl: "https://console.groq.com/keys",
    local: false,
    note: "Very fast, generous free tier.",
  },
  {
    kind: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    keyUrl: "https://platform.deepseek.com/api_keys",
    local: false,
    note: "Low cost, strong reasoning.",
  },
  {
    kind: "mistral",
    label: "Mistral",
    baseUrl: "https://api.mistral.ai/v1",
    defaultModel: "mistral-small-latest",
    keyUrl: "https://console.mistral.ai/api-keys",
    local: false,
    note: "European provider, small fast models.",
  },
  {
    kind: "custom",
    label: "Custom endpoint",
    baseUrl: "",
    defaultModel: "",
    keyUrl: null,
    local: false,
    note: "Any OpenAI-compatible endpoint, including a self-hosted one.",
  },
];

export function presetFor(kind: ProviderKind): ProviderPreset | undefined {
  return PROVIDER_PRESETS.find((preset) => preset.kind === kind);
}

export function noneProvider(): AiProvider {
  return {
    id: "none",
    label: "No model",
    local: true,
    async status(): Promise<AiStatus> {
      return { ok: true, detail: "Templated explanations only. Nothing leaves the device." };
    },
    async chat(): Promise<string> {
      throw new Error("No model is configured. Findings are explained with local templates.");
    },
  };
}

interface ChromeLanguageModel {
  availability?: () => Promise<string>;
  create: (options?: Record<string, unknown>) => Promise<{
    prompt: (input: string) => Promise<string>;
    destroy?: () => void;
  }>;
}

export function chromePromptProvider(): AiProvider {
  return {
    id: "chrome",
    label: "Chrome built-in model",
    local: true,
    async status(): Promise<AiStatus> {
      const model = (globalThis as { LanguageModel?: ChromeLanguageModel }).LanguageModel;
      if (!model) return { ok: false, detail: "Not available in this browser." };
      try {
        const availability = model.availability ? await model.availability() : "available";
        if (availability === "unavailable") return { ok: false, detail: "The built-in model is unavailable on this device." };
        if (availability === "downloadable" || availability === "downloading") {
          return { ok: false, detail: "The built-in model needs a one-time download." };
        }
        return { ok: true, detail: "On-device Gemini Nano." };
      } catch {
        return { ok: false, detail: "Could not query the built-in model." };
      }
    },
    async chat(messages: ChatMessage[]): Promise<string> {
      const model = (globalThis as { LanguageModel?: ChromeLanguageModel }).LanguageModel;
      if (!model) throw new Error("The built-in model is not available in this browser.");
      const session = await model.create({
        initialPrompts: messages.filter((m) => m.role === "system").map((m) => ({
          role: "system",
          content: m.content,
        })),
      });
      const user = messages.filter((m) => m.role === "user").map((m) => m.content).join("\n\n");
      const answer = await session.prompt(user);
      session.destroy?.();
      return answer;
    },
  };
}

export function ollamaProvider(
  options: { baseUrl?: string; model?: string; fetchImpl?: typeof fetch } = {},
): AiProvider {
  const baseUrl = (options.baseUrl ?? "http://127.0.0.1:11434").replace(/\/$/, "");
  const model = options.model ?? "llama3.2";
  const doFetch = options.fetchImpl ?? fetch;
  return {
    id: "ollama",
    label: `Ollama (${model})`,
    local: true,
    endpoint: baseUrl,
    async status(): Promise<AiStatus> {
      try {
        const response = await doFetch(`${baseUrl}/api/tags`, { method: "GET" });
        if (!response.ok) return { ok: false, detail: `Ollama responded ${response.status}.` };
        const body = (await response.json()) as { models?: Array<{ name?: string }> };
        const installed = body.models?.some((m) => m.name?.startsWith(model.split(":")[0] ?? model));
        return installed
          ? { ok: true, detail: "Local Ollama server reachable." }
          : { ok: false, detail: `Server reachable, but ${model} is not installed.` };
      } catch {
        return { ok: false, detail: "Ollama is not running on this machine." };
      }
    },
    async chat(messages: ChatMessage[], opts): Promise<string> {
      const response = await doFetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, stream: false, messages, format: opts?.json ? "json" : undefined }),
        signal: opts?.signal,
      });
      if (!response.ok) throw await httpError(response, "Ollama");
      const body = (await response.json()) as { message?: { content?: string } };
      return body.message?.content ?? "";
    },
  };
}

interface OpenAiLikeOptions {
  kind: "openai" | "openrouter" | "groq" | "deepseek" | "mistral" | "custom";
  label: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  fetchImpl: typeof fetch;
  extraHeaders?: Record<string, string>;
}

function openAiCompatible(options: OpenAiLikeOptions): AiProvider {
  const baseUrl = options.baseUrl.replace(/\/$/, "");
  return {
    id: options.kind,
    label: options.label,
    local: false,
    endpoint: baseUrl,
    async status(): Promise<AiStatus> {
      if (!options.apiKey) return { ok: false, detail: "An API key is required." };
      if (!options.model) return { ok: false, detail: "A model name is required." };
      return { ok: true, detail: "Key present. Nothing is sent until you use an AI action." };
    },
    async chat(messages, opts): Promise<string> {
      if (!options.apiKey) throw new Error("Add an API key for this provider in Settings.");
      const response = await options.fetchImpl(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${options.apiKey}`,
          ...(options.extraHeaders ?? {}),
        },
        body: JSON.stringify({
          model: options.model,
          messages,
          temperature: opts?.temperature ?? 0.2,
          max_tokens: opts?.maxTokens ?? 1200,
          ...(opts?.json ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: opts?.signal,
      });
      if (!response.ok) throw await httpError(response, options.label);
      const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      return body.choices?.[0]?.message?.content ?? "";
    },
  };
}

function anthropicProvider(options: {
  apiKey: string;
  model: string;
  baseUrl?: string;
  fetchImpl: typeof fetch;
}): AiProvider {
  const baseUrl = (options.baseUrl ?? "https://api.anthropic.com/v1").replace(/\/$/, "");
  return {
    id: "anthropic",
    label: "Anthropic",
    local: false,
    endpoint: baseUrl,
    async status(): Promise<AiStatus> {
      if (!options.apiKey) return { ok: false, detail: "An API key is required." };
      if (!options.model) return { ok: false, detail: "A model name is required." };
      return { ok: true, detail: "Key present. Nothing is sent until you use an AI action." };
    },
    async chat(messages, opts): Promise<string> {
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const rest = messages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));
      const response = await options.fetchImpl(`${baseUrl}/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": options.apiKey,
          "anthropic-version": "2023-06-01",
          // Required for browser-origin requests; the key still goes only to Anthropic.
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model: options.model,
          system,
          messages: rest,
          max_tokens: opts?.maxTokens ?? 1200,
          temperature: opts?.temperature ?? 0.2,
        }),
        signal: opts?.signal,
      });
      if (!response.ok) throw await httpError(response, "Anthropic");
      const body = (await response.json()) as { content?: Array<{ type?: string; text?: string }> };
      return body.content?.filter((c) => c.type === "text").map((c) => c.text ?? "").join("") ?? "";
    },
  };
}

function geminiProvider(options: {
  apiKey: string;
  model: string;
  fetchImpl: typeof fetch;
}): AiProvider {
  return {
    id: "gemini",
    label: "Google Gemini",
    local: false,
    endpoint: "https://generativelanguage.googleapis.com",
    async status(): Promise<AiStatus> {
      if (!options.apiKey) return { ok: false, detail: "An API key is required." };
      if (!options.model) return { ok: false, detail: "A model name is required." };
      return { ok: true, detail: "Key present. Nothing is sent until you use an AI action." };
    },
    async chat(messages, opts): Promise<string> {
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const contents = messages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
      const response = await options.fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(options.model)}:generateContent?key=${encodeURIComponent(options.apiKey)}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            systemInstruction: system ? { parts: [{ text: system }] } : undefined,
            contents,
            generationConfig: {
              temperature: opts?.temperature ?? 0.2,
              maxOutputTokens: opts?.maxTokens ?? 1200,
              ...(opts?.json ? { responseMimeType: "application/json" } : {}),
            },
          }),
          signal: opts?.signal,
        },
      );
      if (!response.ok) throw await httpError(response, "Gemini");
      const body = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      return body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    },
  };
}

export function createProvider(config: AiConfig, options: { fetchImpl?: typeof fetch } = {}): AiProvider {
  const doFetch = options.fetchImpl ?? fetch;
  const preset = presetFor(config.kind);
  const baseUrl = config.baseUrl || preset?.baseUrl || "";
  const model = config.model || preset?.defaultModel || "";
  switch (config.kind) {
    case "openai":
    case "openrouter":
    case "groq":
    case "deepseek":
    case "mistral":
    case "custom":
      return openAiCompatible({
        kind: config.kind,
        label: preset?.label ?? "Custom endpoint",
        baseUrl,
        apiKey: config.apiKey ?? "",
        model,
        fetchImpl: doFetch,
        extraHeaders:
          config.kind === "openrouter"
            ? { "HTTP-Referer": "https://github.com/harshdeepsinghin/backscroll", "X-Title": "BackScroll" }
            : undefined,
      });
    case "anthropic":
      return anthropicProvider({ apiKey: config.apiKey ?? "", model, baseUrl, fetchImpl: doFetch });
    case "gemini":
      return geminiProvider({ apiKey: config.apiKey ?? "", model, fetchImpl: doFetch });
    case "ollama":
      return ollamaProvider({ baseUrl: baseUrl || "http://127.0.0.1:11434", model: model || "llama3.2", fetchImpl: doFetch });
    case "chrome":
      return chromePromptProvider();
    default:
      return noneProvider();
  }
}

async function httpError(response: Response, label: string): Promise<Error> {
  let detail = "";
  try {
    const text = await response.text();
    detail = text.slice(0, 300).replace(/\s+/g, " ");
  } catch {
    detail = "";
  }
  return new Error(`${label} responded ${response.status}${detail ? ` — ${detail}` : ""}`);
}

/** Parse a JSON response that may be wrapped in prose or a code fence. */
export function parseJsonLoose<T>(text: string): T | null {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? (fenced[1] ?? "").trim() : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

export const COMMON_MODELS: Record<string, string[]> = {
  openai: ["gpt-4.1-mini", "gpt-4.1", "gpt-4o-mini", "o4-mini"],
  anthropic: ["claude-sonnet-4-5", "claude-haiku-4-5", "claude-opus-4-1"],
  gemini: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
  openrouter: ["openai/gpt-4.1-mini", "anthropic/claude-sonnet-4.5", "google/gemini-2.5-flash"],
  groq: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
  deepseek: ["deepseek-chat", "deepseek-reasoner"],
  mistral: ["mistral-small-latest", "mistral-large-latest"],
  ollama: ["llama3.2", "qwen2.5:7b", "mistral"],
};

