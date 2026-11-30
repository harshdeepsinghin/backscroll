import { useMemo, useState } from "react";
import { narrate } from "@backscroll/ai";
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
  if (!snapshot) return null;
  const lang = settings.lang;
  const discovery = snapshot.discovery;

  const filtered = useMemo(
    () =>
      discovery.findings.filter(
        (finding) => (tier === "all" || finding.tier === tier) && (section === "all" || finding.section === section),
      ),
    [discovery.findings, tier, section],
  );

  return (
    <>
      <PageHead eyebrow="Findings" title={t(lang, "discovery.title")} aside={t(lang, "discovery.lede")} />

      <div className="grid grid--4" style={{ marginBottom: 18 }}>
        <Card>
          <div className="stat">
            <span className="stat__label">Shown</span>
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
        {filtered.length === 0 ? (
          <Empty>{t(lang, "discovery.empty")}</Empty>
        ) : (
          filtered.map((finding) => <FindingCard key={finding.id} finding={finding} onEvidence={onOpenFinding} />)
        )}
      </Card>

      <AskPanel />

      <div className="callout" style={{ marginTop: 18 }}>
        Findings are generated locally, tested with Benjamini–Hochberg control, and each one carries the records it rests
        on. Marking one wrong changes its ranking next time; nothing is uploaded.
      </div>
    </>
  );
}


function AskPanel() {
  const { snapshot, settings, getProvider } = useStore();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [tools, setTools] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!snapshot) return null;

  const provider = getProvider();
  if (provider.id === "none") {
    return (
      <Card title="Ask this archive" hint="narration is off" className="">
        <p className="muted" style={{ fontSize: 12.5 }}>
          Findings are explained with local templates. To ask questions in your own words, enable the on-device model or a
          local Ollama server in Settings. Either way, only aggregate statistics are shared with the model — never message
          text.
        </p>
      </Card>
    );
  }

  const ask = async () => {
    if (question.trim().length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const result = await narrate(provider, snapshot.analysis, question.trim());
      setAnswer(result.answer);
      setTools(result.tools);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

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
            if (event.key === "Enter") void ask();
          }}
        />
        <button className="btn btn--primary" onClick={() => void ask()} disabled={busy}>
          {busy ? "Thinking…" : "Ask"}
        </button>
      </div>
      {error ? <div className="callout" style={{ marginTop: 12 }}>{error}</div> : null}
      {answer ? (
        <div style={{ marginTop: 14 }}>
          <p style={{ fontSize: 13.5, whiteSpace: "pre-wrap" }}>{answer}</p>
          <div className="faint mono" style={{ fontSize: 10 }}>
            tools used: {tools.join(", ")}
          </div>
        </div>
      ) : null}
      <div className="card__note">
        The model may only quote numbers returned by the whitelisted tools below. It never computes statistics and never
        sees message bodies.{" "}
        {settings.aiProvider === "ollama" ? "Ollama runs on this machine." : "The Chrome model runs on-device."}
      </div>
    </Card>
  );
}
