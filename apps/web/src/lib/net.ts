/**
 * Network guard.
 *
 * The app is local-first, so an outbound request is an event worth showing.
 * This wrapper allows only the configured AI provider host (plus local model
 * servers) and records every attempt in a visible log. The CSP is a second
 * layer; this is the layer that checks intent.
 */

export interface NetworkEntry {
  id: string;
  at: string;
  host: string;
  path: string;
  status: "pending" | "ok" | "error" | "blocked";
  httpStatus?: number;
  durationMs?: number;
  bytes?: number;
  error?: string;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

const PROVIDER_HOSTS = new Set([
  "api.openai.com",
  "api.anthropic.com",
  "generativelanguage.googleapis.com",
  "openrouter.ai",
  "api.groq.com",
  "api.deepseek.com",
  "api.mistral.ai",
]);

export function createGuardedFetch(
  options: { baseUrl?: string; onLog: (entry: NetworkEntry) => void },
): typeof fetch {
  const configuredHost = (() => {
    try {
      return options.baseUrl ? new URL(options.baseUrl).hostname : null;
    } catch {
      return null;
    }
  })();

  const guarded = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    let url: URL;
    try {
      url = new URL(rawUrl, window.location.href);
    } catch {
      throw new Error("Blocked: malformed URL");
    }

    const local = LOCAL_HOSTS.has(url.hostname);
    const allowed =
      url.protocol === "https:"
        ? PROVIDER_HOSTS.has(url.hostname) || url.hostname === configuredHost
        : local && (url.protocol === "http:" || url.protocol === "https:");

    const entry: NetworkEntry = {
      id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      at: new Date().toISOString(),
      host: url.hostname,
      path: url.pathname,
      status: allowed ? "pending" : "blocked",
    };
    options.onLog(entry);

    if (!allowed) {
      throw new Error(
        `Blocked an outbound request to ${url.hostname}. Add this host as your provider endpoint in Settings if it is intentional.`,
      );
    }

    const body = init?.body;
    const bytes = typeof body === "string" ? new TextEncoder().encode(body).length : undefined;
    const started = performance.now();
    try {
      const response = await fetch(input, init);
      options.onLog({
        ...entry,
        status: response.ok ? "ok" : "error",
        httpStatus: response.status,
        durationMs: Math.round(performance.now() - started),
        bytes,
      });
      return response;
    } catch (cause) {
      options.onLog({
        ...entry,
        status: "error",
        durationMs: Math.round(performance.now() - started),
        bytes,
        error: cause instanceof Error ? cause.message : String(cause),
      });
      throw cause;
    }
  };

  return guarded as typeof fetch;
}
