import { useMemo, useState } from "react";
import { buildContext, narrate, previewPayload, writeStory, type StoryChapter, type StoryInput } from "@backscroll/ai";
import { useStore } from "../store.tsx";
import { Card, Empty, FindingCard, PageHead } from "../components/ui.tsx";
import { fmt } from "../format.ts";
import { t } from "../i18n.ts";
import type { Finding } from "@backscroll/discover";

const TIERS = ["all", "fact", "pattern", "inference"] as const;
const SECTIONS = ["all", "attention", "relationships", "interests", "mirror", "ads", "rhythm", "language", "creation", "coverage"] as const;

export function DiscoveryView({ onOpenFinding }: { onOpenFinding: (finding: Finding) => void }) {
  const { snapshot, settings } = useStore();
  const [tier, setTier] = useState<(typeof TIERS)[number]>("all");
  const [section, setSection] = useState<(typeof SECTIONS)[number]>("all");
  const [mode, setMode] = useState<"highlights" | "all">("highlights");
  if (!snapshot) return null;
  const discovery = snapshot.discovery;

  const filtered = useMemo(
    () =>
      discovery.findings.filter(
        (finding) => (tier === "all" || finding.tier === tier) && (section === "all" || finding.section === section),
      ),
    [discovery.findings, tier, section],
  );

  const highlights = useMemo(() => {
    const seen = new Set<string>();
    return filtered.filter((finding) => {
      if (seen.has(finding.section)) return false;
      seen.add(finding.section);
      return true;
    });
  }, [filtered]);

  const visible = mode === "highlights" ? highlights : filtered;

  return (
    <>
      <PageHead eyebrow="Findings" title={t("discovery.title")} aside={t("discovery.lede")} />

      <div className="grid grid--4" style={{ marginBottom: 18 }}>
        <Card>
          <div className="stat">
            <span className="stat__label">Total findings</span>
            <span className="stat__value">{fmt(discovery.findings.length)}</span>
            <span className="stat__note">after evidence thresholds</span>
          </div>
        </Card>
        <Card>
          <div className="stat">
            <span className="stat__label">Tests run</span>
            <span className="stat__value">{fmt(discovery.testsRun)}</span>
            <span className="stat__note">statistical candidates</span>
          </div>
        </Card>
        <Card>
          <div className="stat">
            <span className="stat__label">Dropped</span>
            <span className="stat__value">{fmt(discovery.dropped)}</span>
            <span className="stat__note">failed FDR or minimum sample</span>
          </div>
        </Card>
        <Card>
          <div className="stat">
            <span className="stat__label">Minimum n</span>
            <span className="stat__value">{fmt(discovery.minN)}</span>
            <span className="stat__note">for a statistical claim</span>
          </div>
        </Card>
      </div>

      <div className="row" style={{ marginBottom: 6 }}>
        <span className="segmented">
          <button aria-pressed={mode === "highlights"} onClick={() => setMode("highlights")}>
            Highlights
          </button>
          <button aria-pressed={mode === "all"} onClick={() => setMode("all")}>
            All {filtered.length}
          </button>
        </span>
        <span className="muted" style={{ fontSize: 11.5 }}>
          {mode === "highlights"
            ? `One representative finding from each of ${highlights.length} sections.`
            : `${filtered.length} findings after the current filters.`}
        </span>
      </div>

      <div className="row" style={{ marginBottom: 14 }}>
        <span className="segmented">
          {TIERS.map((option) => (
            <button key={option} aria-pressed={tier === option} onClick={() => setTier(option)}>
              {option === "all" ? "All tiers" : option}
            </button>
          ))}
        </span>
        <span className="segmented">
          {SECTIONS.map((option) => (
            <button key={option} aria-pressed={section === option} onClick={() => setSection(option)}>
              {option === "all" ? "All sections" : option}
            </button>
          ))}
        </span>
      </div>

      <Card>
        {visible.length === 0 ? (
          <Empty>{t("discovery.empty")}</Empty>
        ) : (
          visible.map((finding) => <FindingCard key={finding.id} finding={finding} onEvidence={onOpenFinding} />)
        )}
      </Card>

      <AskPanel />
      <NarrativeCard />

      <div className="callout" style={{ marginTop: 18 }}>
        Findings are generated locally, tested with Benjamini–Hochberg control, and each one carries the records it rests
        on. Marking one wrong changes its ranking next time; nothing is uploaded.
      </div>
    </>
  );
}


function AskPanel() {
  const { snapshot, settings, getProvider, aiReady, setAi } = useStore();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [tools, setTools] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!snapshot) return null;

  const provider = getProvider();

  if (provider.id === "none" || !aiReady) {
    return (
      <Card title="Ask this archive" hint="no model connected">
        <p className="muted" style={{ fontSize: 13 }}>
          Connect a model in Settings to ask questions in your own words and get plain-language explanations. Bring your
          own key for OpenAI, Anthropic, Gemini, OpenRouter, Groq, DeepSeek or Mistral, or use a local Ollama server. The
          key stays in this browser.
        </p>
        <p className="muted" style={{ fontSize: 12 }}>
          Without a model, every finding still carries its numbers and its evidence.
        </p>
      </Card>
    );
  }

  if (!settings.ai.consent) {
    return (
      <Card title="Ask this archive" hint={provider.label}>
        <p style={{ fontSize: 13 }}>
          Before the first AI request, confirm what leaves this device: only aggregate tool results — counts, names of
          creators you engage with, topic labels — never message text or captions.
        </p>
        <button className="btn btn--primary" onClick={() => setAi({ consent: true })}>
          I understand — enable AI actions
        </button>
      </Card>
    );
  }

  const suggestions = [
    "What changed most in the last year?",
    "Which creators get most of my attention?",
    "How much of Meta's model do my records support?",
    "Describe my messaging rhythm without judging anyone.",
  ];

  const ask = async (text: string) => {
    const value = text.trim();
    if (value.length === 0) return;
    setQuestion(value);
    setBusy(true);
    setError(null);
    try {
      const result = await narrate(provider, snapshot.analysis, value);
      setAnswer(result.answer);
      setTools(result.tools);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const preview = question.trim()
    ? previewPayload(buildContext(snapshot.analysis, question).map((r) => ({ tool: r.tool, data: r.data })))
    : null;

  return (
    <Card title="Ask this archive" hint={provider.label}>
      <div className="row">
        <input
          className="field"
          style={{ flex: 1, minWidth: 220 }}
          type="text"
          placeholder="e.g. what changed in my conversations this year?"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void ask(question);
          }}
        />
        <button className="btn btn--primary" onClick={() => void ask(question)} disabled={busy || question.trim().length === 0}>
          {busy ? "Thinking…" : "Ask"}
        </button>
      </div>

      <div className="chip-row" style={{ marginTop: 10 }}>
        {suggestions.map((suggestion) => (
          <button key={suggestion} className="chip" onClick={() => void ask(suggestion)} disabled={busy}>
            {suggestion}
          </button>
        ))}
      </div>

      {preview ? (
        <details style={{ marginTop: 12 }}>
          <summary className="muted" style={{ fontSize: 12, cursor: "pointer" }}>
            What will be sent
          </summary>
          <pre className="sql" style={{ maxHeight: 220 }}>{preview}</pre>
        </details>
      ) : null}

      {error ? <div className="callout" style={{ marginTop: 12 }}>{error}</div> : null}
      {answer ? (
        <div style={{ marginTop: 14 }}>
          <p style={{ fontSize: 14, whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{answer}</p>
          <div className="faint" style={{ fontSize: 11 }}>
            Tools used: {tools.join(", ")}. Numbers come only from those results.
          </div>
        </div>
      ) : null}
      <div className="card__note">
        The model may only quote numbers returned by the whitelisted tools. It never computes statistics and never sees
        message bodies. Every request is listed in the network log in Settings.
      </div>
    </Card>
  );
}


function NarrativeCard() {
  const { snapshot, settings, aiReady, getProvider } = useStore();
  const [chapters, setChapters] = useState<StoryChapter[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!snapshot) return null;

  const analysis = snapshot.analysis;
  const input: StoryInput = {
    window: {
      start: analysis.meta.window_start,
      end: analysis.meta.window_end,
      events: analysis.totals.events,
      active_days: analysis.totals.activeDays,
      messages: analysis.totals.messages,
      threads: analysis.totals.threads,
      posts: analysis.totals.posts,
    },
    top_creators: analysis.attention.creators.slice(0, 8).map((c) => ({ name: c.name, score: c.score })),
    categories: analysis.interests.links.categories.slice(0, 6).map((c) => ({ category: c.category, count: c.count })),
    mirror: {
      labels: analysis.mirror.labels.length,
      supported: analysis.mirror.supportedCount,
      unexplained: analysis.mirror.unexplainedCount,
      unexplained_examples: analysis.mirror.metaOnly.slice(0, 5),
    },
    language: analysis.language.messages.slice(0, 4).map((l) => ({ lang: l.lang, share: l.share })),
    findings: snapshot.discovery.findings.slice(0, 10).map((f) => ({ id: f.id, title: f.title, tier: f.tier, n: f.n })),
  };

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await writeStory(getProvider(), input);
      setChapters(result.chapters);
      setNote(result.note);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Write the narrative" hint="a private chapter summary, generated locally with your model">
      {!aiReady ? (
        <p className="muted" style={{ fontSize: 12.5 }}>
          Connect a model in Settings to turn the findings into a short narrative. The model receives only the aggregate
          summary below — no message text, no captions.
        </p>
      ) : !settings.ai.consent ? (
        <p className="muted" style={{ fontSize: 12.5 }}>
          Enable AI actions in Settings to generate a narrative.
        </p>
      ) : chapters === null ? (
        <>
          <p className="muted" style={{ fontSize: 12.5 }}>
            Four or five chapters, built only from the counts and findings on this page. Every number it may use is in the
            payload; it cannot invent new figures.
          </p>
          <button className="btn btn--primary" onClick={() => void generate()} disabled={busy}>
            {busy ? "Writing…" : "Generate a narrative"}
          </button>
          <details style={{ marginTop: 8 }}>
            <summary className="muted" style={{ fontSize: 11, cursor: "pointer" }}>
              What will be sent
            </summary>
            <pre className="sql">{previewPayload(input)}</pre>
          </details>
        </>
      ) : (
        <>
          <div className="stack">
            {chapters.map((chapter, index) => (
              <article key={`${chapter.title}-${index}`}>
                <h3 style={{ fontFamily: "var(--display)", fontSize: 20, marginBottom: 4 }}>{chapter.title}</h3>
                <p style={{ fontSize: 13.5, whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{chapter.body}</p>
                {chapter.finding_ids.length > 0 ? (
                  <div className="chip-row">
                    {chapter.finding_ids.map((id) => {
                      const finding = snapshot.discovery.findings.find((f) => f.id === id);
                      return finding ? (
                        <span className="chip" key={id}>
                          {finding.title}
                        </span>
                      ) : null;
                    })}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
          {note ? <p className="card__note">{note}</p> : null}
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button className="btn btn--sm" onClick={() => void generate()} disabled={busy}>
              Regenerate
            </button>
            <button className="btn btn--sm btn--ghost" onClick={() => setChapters(null)}>
              Clear
            </button>
          </div>
          <div className="card__note">
            Generated text, not a record. The numbers it cites came from the tool results; the framing is the model's.
          </div>
        </>
      )}
      {error ? <div className="callout" style={{ marginTop: 8 }}>{error}</div> : null}
    </Card>
  );
}
