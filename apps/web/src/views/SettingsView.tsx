import { useState } from "react";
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
  const { settings, updateSettings, setWeights, getProvider, reset } = useStore();
  const [status, setStatus] = useState<string | null>(null);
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
              हिन्दी
            </button>
          </div>
          <div className="card__note">
            Interface only. Your data is analysed in whatever language it was written in.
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

      <Card title={t(lang, "settings.ai")} hint="optional, off by default" className="" >
        <div className="grid grid--2">
          <label className="field">
            Provider
            <select
              value={settings.aiProvider}
              onChange={(event) => {
                updateSettings({ aiProvider: event.target.value as typeof settings.aiProvider });
                setStatus(null);
              }}
            >
              <option value="none">No model — templated explanations</option>
              <option value="chrome">Chrome built-in model (on-device)</option>
              <option value="ollama">Ollama on localhost</option>
            </select>
          </label>
          {settings.aiProvider === "ollama" ? (
            <label className="field">
              Ollama model
              <input
                type="text"
                value={settings.ollamaModel}
                onChange={(event) => updateSettings({ ollamaModel: event.target.value })}
              />
            </label>
          ) : (
            <div />
          )}
        </div>
        <div className="btn-row" style={{ marginTop: 12 }}>
          <button className="btn" onClick={() => void checkProvider()}>
            Check availability
          </button>
        </div>
        {status ? <p className="card__note">{status}</p> : null}
        <div className="card__note">
          {t(lang, "settings.aiHint")} The assistant may only quote numbers from the analysis tool results. It never
          computes statistics and never sees message bodies. Cloud providers are intentionally not offered in this build.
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
              No network calls, no analytics, no account. The Content Security Policy blocks outbound connections; the
              only exception is a local Ollama server on 127.0.0.1, and only if you enable it.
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
