import { useState } from "react";
import { COMMON_MODELS, PROVIDER_PRESETS, presetFor, type ProviderKind } from "@backscroll/ai";
import { useStore } from "../store.tsx";
import { Card, PageHead } from "../components/ui.tsx";
import { t } from "../i18n.ts";

const WEIGHT_FIELDS = [
  { key: "view", label: "Post view", hint: "least deliberate" },
  { key: "watch", label: "Video watch", hint: "least deliberate" },
  { key: "like", label: "Like", hint: "one tap" },
  { key: "save", label: "Save", hint: "intent to return" },
  { key: "comment", label: "Comment", hint: "your words" },
  { key: "story", label: "Story reaction", hint: "private signal" },
  { key: "profile_search", label: "Profile search", hint: "you looked for them" },
] as const;

export function SettingsView() {
  const { settings, updateSettings, setWeights, getProvider, reset, aiKey, setAiKey, setAi, network, clearNetwork } = useStore();
  const [status, setStatus] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const cloud = !["none", "chrome", "ollama"].includes(settings.ai.kind);
  const preset = presetFor(settings.ai.kind);
  const models = COMMON_MODELS[settings.ai.kind] ?? [];
  const lang = settings.lang;

  const checkProvider = async () => {
    setStatus("Checking…");
    const provider = getProvider();
    const result = await provider.status();
    setStatus(`${result.ok ? "Ready" : "Not ready"} — ${result.detail}`);
  };

  return (
    <>
      <PageHead eyebrow="BackScroll" title={t(lang, "settings.title")} aside="All preferences stay in this browser." />

      <div className="grid grid--2" style={{ marginBottom: 18 }}>
        <Card title={t(lang, "settings.language")}>
          <div className="segmented">
            <button aria-pressed={lang === "en"} onClick={() => updateSettings({ lang: "en" })}>
              English
            </button>
            <button aria-pressed={lang === "hi"} onClick={() => updateSettings({ lang: "hi" })}>
              हिंदी
            </button>
          </div>
          <div className="card__note">
            Interface only. Your data is analysed in whatever language it was written in — including code-mixed
            Hinglish and Tanglish. Devanagari, Tamil, Bengali, Arabic, CJK and emoji are repaired before analysis.
          </div>
        </Card>

        <Card title="Conversation thresholds">
          <div className="grid grid--2">
            <label className="field">
              New conversation after
              <input
                type="number"
                min={1}
                max={72}
                value={settings.initiationGap}
                onChange={(event) => updateSettings({ initiationGap: Number(event.target.value) || 6 })}
              />
              hours of silence
            </label>
            <label className="field">
              Activity burst gap
              <input
                type="number"
                min={1}
                max={120}
                value={settings.sessionGap}
                onChange={(event) => updateSettings({ sessionGap: Number(event.target.value) || 10 })}
              />
              minutes
            </label>
          </div>
          <div className="card__note">
            These are conventions, not facts about your conversations. Changing them recomputes the analysis.
          </div>
        </Card>
      </div>

      <Card title={t(lang, "settings.weights")} hint={t(lang, "settings.weightsHint")}>
        <div className="grid grid--2">
          {WEIGHT_FIELDS.map((field) => (
            <label className="field" key={field.key}>
              <span className="row" style={{ justifyContent: "space-between" }}>
                <span>
                  {field.label} <span className="faint">· {field.hint}</span>
                </span>
                <span className="mono">{settings.weights[field.key].toFixed(1)}</span>
              </span>
              <input
                className="range"
                type="range"
                min={0}
                max={5}
                step={0.5}
                value={settings.weights[field.key]}
                onChange={(event) => setWeights({ [field.key]: Number(event.target.value) })}
              />
            </label>
          ))}
        </div>
        <div className="card__note">
          Weights change the creator ranking and the attention findings, never the raw counts. The defaults treat a save as
          twice a like and a comment as three times a like.
        </div>
      </Card>

      <Card title={t(lang, "settings.ai")} hint="optional, off by default">
        <div className="grid grid--2">
          <label className="field">
            Provider
            <select
              value={settings.ai.kind}
              onChange={(event) => {
                const kind = event.target.value as ProviderKind;
                const next = presetFor(kind);
                setAi({
                  kind,
                  model: next?.defaultModel ?? (kind === "ollama" ? "llama3.2" : ""),
                  baseUrl: next?.baseUrl ?? (kind === "ollama" ? "http://127.0.0.1:11434" : ""),
                  consent: settings.ai.consent,
                });
                setStatus(null);
              }}
            >
              <option value="none">No model — templated explanations</option>
              <option value="chrome">Chrome built-in model (on-device)</option>
              <option value="ollama">Ollama on localhost</option>
              {PROVIDER_PRESETS.map((option) => (
                <option key={option.kind} value={option.kind}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            Model
            <input
              type="text"
              list="ai-models"
              placeholder={preset?.defaultModel || (settings.ai.kind === "ollama" ? "llama3.2" : "model name")}
              value={settings.ai.model}
              onChange={(event) => setAi({ model: event.target.value })}
              disabled={settings.ai.kind === "none" || settings.ai.kind === "chrome"}
            />
            <datalist id="ai-models">
              {models.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
          </label>
        </div>

        {settings.ai.kind !== "none" && settings.ai.kind !== "chrome" ? (
          <div className="grid grid--2" style={{ marginTop: 10 }}>
            <label className="field">
              Endpoint
              <input
                type="text"
                value={settings.ai.baseUrl}
                onChange={(event) => setAi({ baseUrl: event.target.value })}
                placeholder="https://api.openai.com/v1"
              />
            </label>
            {cloud ? (
              <label className="field">
                API key
                <span className="row">
                  <input
                    style={{ flex: 1 }}
                    type={showKey ? "text" : "password"}
                    value={aiKey}
                    onChange={(event) => setAiKey(event.target.value, settings.ai.rememberKey)}
                    placeholder="sk-…"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button className="btn btn--sm" onClick={() => setShowKey((v) => !v)} type="button">
                    {showKey ? "Hide" : "Show"}
                  </button>
                </span>
              </label>
            ) : (
              <div className="card__note" style={{ alignSelf: "end" }}>
                Local endpoints do not need a key.
              </div>
            )}
          </div>
        ) : null}

        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn" onClick={() => void checkProvider()}>
            Test connection
          </button>
          {cloud && aiKey ? (
            <button
              className="btn btn--ghost"
              onClick={() => {
                setAiKey("", settings.ai.rememberKey);
                setStatus("Key removed from this browser.");
              }}
            >
              Remove key
            </button>
          ) : null}
          {preset?.keyUrl ? (
            <a className="btn btn--ghost" href={preset.keyUrl} target="_blank" rel="noreferrer">
              Get a key ↗
            </a>
          ) : null}
          {settings.ai.kind === "chrome" ? (
            <span className="muted" style={{ fontSize: 12 }}>
              Runs on-device in Chrome. No key.
            </span>
          ) : null}
        </div>

        {status ? <p className="card__note">{status}</p> : null}

        {cloud && aiKey ? (
          <label className="toggle" style={{ marginTop: 10 }}>
            <input
              type="checkbox"
              checked={settings.ai.rememberKey}
              onChange={(event) => setAiKey(aiKey, event.target.checked)}
            />
            Remember this key on this device (stored in localStorage). Off means it is forgotten when the tab closes.
          </label>
        ) : null}

        <div className="callout callout--teal" style={{ marginTop: 14 }}>
          <strong>What leaves the device:</strong> only what each action previews — the finding text and numbers, cluster
          keywords, creator handles, or monthly totals. Findings can include display names of people you interact with.
          Never message bodies, captions or other people's text. The key goes straight from this tab to the provider you
          chose; there is no BackScroll server.
        </div>

        <label className="toggle" style={{ marginTop: 12 }}>
          <input
            type="checkbox"
            checked={settings.ai.consent}
            onChange={(event) => setAi({ consent: event.target.checked })}
          />
          I understand what is sent and want to enable AI actions.
        </label>

        <h3 style={{ fontFamily: "var(--display)", fontSize: 16, margin: "20px 0 8px" }}>Network log</h3>
        {network.length === 0 ? (
          <p className="muted" style={{ fontSize: 12 }}>
            No outbound requests. Everything so far ran on this device.
          </p>
        ) : (
          <>
            <div className="table__wrap">
              <table className="table table--tight">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Host</th>
                    <th>Status</th>
                    <th className="num">ms</th>
                    <th className="num">bytes</th>
                  </tr>
                </thead>
                <tbody>
                  {network.slice(0, 12).map((entry) => (
                    <tr key={entry.id}>
                      <td className="nowrap">{new Date(entry.at).toLocaleTimeString()}</td>
                      <td>{entry.host}</td>
                      <td>
                        <span className={`badge ${entry.status === "ok" ? "badge--fact" : entry.status === "blocked" ? "badge--inference" : "badge--pattern"}`}>
                          {entry.status}
                        </span>
                      </td>
                      <td className="num">{entry.durationMs ?? "—"}</td>
                      <td className="num">{entry.bytes ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="btn btn--sm btn--ghost" style={{ marginTop: 8 }} onClick={clearNetwork}>
              Clear log
            </button>
          </>
        )}

        <div className="card__note">
          {t(lang, "settings.aiHint")} Once connected: plain-language finding explanations, automatic cluster names,
          creator topics from handles, a generated narrative, and “ask this archive”. The assistant may only quote
          numbers from the analysis tool results. It never computes statistics and never sees message bodies.
        </div>
      </Card>

      <Card title={t(lang, "settings.about")} className="" >
        <div className="grid grid--2">
          <div>
            <p style={{ fontSize: 13 }}>
              <strong>BackScroll</strong> reads the official Instagram data export on your device and reports what the
              records support. Every claim is labelled fact, pattern or inference, and carries its evidence.
            </p>
            <p style={{ fontSize: 12.5, color: "var(--muted)" }}>
              AGPL-3.0-or-later. Contributions under the CLA. Not affiliated with, endorsed by or sponsored by Instagram or
              Meta.
            </p>
            <p style={{ fontSize: 12.5 }}>
              <a href="https://github.com/harshdeepsinghin/backscroll" target="_blank" rel="noreferrer">
                Source code
              </a>{" "}
              ·{" "}
              <a href="https://github.com/harshdeepsinghin/backscroll/blob/main/SECURITY.md" target="_blank" rel="noreferrer">
                Security policy
              </a>
            </p>
          </div>
          <div>
            <div className="callout callout--teal">
              The analysis makes no network calls. If you connect a model, requests go only to the endpoint you configure,
              every request is listed in the network log, and message text is never included. No analytics, no account.
            </div>
            <div className="btn-row" style={{ marginTop: 14 }}>
              <button
                className="btn"
                onClick={() => {
                  if (confirm("Delete the current import from this tab?")) reset();
                }}
              >
                Delete current import
              </button>
            </div>
          </div>
        </div>
      </Card>
    </>
  );
}
