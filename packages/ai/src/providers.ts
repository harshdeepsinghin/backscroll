import type { AiProvider, AiStatus, ChatMessage } from "./tools.ts";

/**
 * Providers, cheapest and most private first.
 *
 *  - none: no model. The app still explains every finding from templates.
 *  - Chrome Prompt API: built into Chrome desktop, fully on-device.
 *  - Ollama / LM Studio: localhost, user-managed.
 *  - OpenAI-compatible: explicit opt-in BYO key, with a visible payload preview.
 */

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
    id: "chrome-prompt",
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

export function ollamaProvider(options: { baseUrl?: string; model?: string } = {}): AiProvider {
  const baseUrl = (options.baseUrl ?? "http://127.0.0.1:11434").replace(/\/$/, "");
  const model = options.model ?? "llama3.2";
  return {
    id: "ollama",
    label: `Ollama (${model})`,
    local: true,
    async status(): Promise<AiStatus> {
      try {
        const response = await fetch(`${baseUrl}/api/tags`, { method: "GET" });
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
      const response = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, stream: false, messages }),
        signal: opts?.signal,
      });
      if (!response.ok) throw new Error(`Ollama responded ${response.status}`);
      const body = (await response.json()) as { message?: { content?: string } };
      return body.message?.content ?? "";
    },
  };
}

export function openAiCompatibleProvider(options: {
  baseUrl: string;
  model: string;
  apiKey: string;
}): AiProvider {
  const baseUrl = options.baseUrl.replace(/\/$/, "");
  return {
    id: "openai-compatible",
    label: `Cloud (${options.model})`,
    local: false,
    async status(): Promise<AiStatus> {
      return options.apiKey
        ? { ok: true, detail: "Sends only the previewed aggregate context." }
        : { ok: false, detail: "An API key is required." };
    },
    async chat(messages: ChatMessage[], opts): Promise<string> {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${options.apiKey}`,
        },
        body: JSON.stringify({ model: options.model, messages, temperature: 0.2 }),
        signal: opts?.signal,
      });
      if (!response.ok) throw new Error(`Provider responded ${response.status}`);
      const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      return body.choices?.[0]?.message?.content ?? "";
    },
  };
}
