import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Finding } from "@backscroll/discover";
import type { ImportResult } from "@backscroll/schema";
import { explainFinding, previewPayload } from "@backscroll/ai";
import { useStore, type Verdict } from "../store.tsx";
import { date, fmt, pct, ratio } from "../format.ts";
import { t } from "../i18n.ts";

export function PageHead({
  eyebrow,
  title,
  aside,
}: {
  eyebrow?: string;
  title: string;
  aside?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        {eyebrow ? <div className="page-head__eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
      </div>
      {aside ? <div className="page-head__aside">{aside}</div> : null}
    </header>
  );
}

export function Card({
  title,
  hint,
  children,
  className = "",
}: {
  title?: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {title || hint ? (
        <div className="card__head">
          {title ? <h2 className="card__title">{title}</h2> : <span />}
          {hint ? <span className="card__hint">{hint}</span> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  note,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="stat">
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
      {note ? <span className="stat__note">{note}</span> : null}
    </div>
  );
}

export function TierBadge({ tier }: { tier: Finding["tier"] }) {
  const label = tier === "fact" ? "Fact" : tier === "pattern" ? "Pattern" : "Inference";
  return <span className={`badge badge--${tier}`}>{label}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Drawer({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}>
        <div className="drawer__head">
          <div className="drawer__title">{title}</div>
          <button className="btn btn--ghost btn--sm" onClick={onClose} aria-label="Close">
            Close ✕
          </button>
        </div>
        <div className="drawer__body">{children}</div>
      </aside>
    </>
  );
}

const VERDICT_KEYS: Array<{ value: Verdict; key: string }> = [
  { value: "accurate", key: "common.accurate" },
  { value: "wrong", key: "common.wrong" },
  { value: "context", key: "common.context" },
];

export function FindingCard({
  finding,
  onEvidence,
  compact = false,
}: {
  finding: Finding;
  onEvidence: (finding: Finding) => void;
  compact?: boolean;
}) {
  const { verdicts, setVerdict, settings } = useStore();
  const verdict = verdicts[finding.id];

  return (
    <article className="finding">
      <div className="finding__top">
        <TierBadge tier={finding.tier} />
        <span className="finding__section">{finding.section}</span>
      </div>
      <h3 className="finding__title">{finding.title}</h3>
      <p className="finding__body">{finding.body}</p>
      {!compact ? (
        <div className="finding__meta">
          {finding.n !== null ? (
            <span>
              n = <b>{fmt(finding.n)}</b>
            </span>
          ) : null}
          {finding.effect_size !== null ? (
            <span>
              effect <b>{ratio(Math.abs(finding.effect_size))}</b>
            </span>
          ) : null}
          {finding.q_value !== null ? (
            <span>
              q = <b>{finding.q_value.toFixed(3)}</b>
            </span>
          ) : null}
          {finding.window_a && finding.window_b ? (
            <span>
              {finding.window_a.label} <b>{ratio(finding.window_a.value)}</b> → {finding.window_b.label}{" "}
              <b>{ratio(finding.window_b.value)}</b>
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="finding__actions">
        <button className="btn btn--sm" onClick={() => onEvidence(finding)}>
          {t(settings.lang, "common.evidence")}
        </button>
        {VERDICT_KEYS.map((option) => (
          <button
            key={option.value}
            className={`btn btn--sm ${verdict === option.value ? "is-selected" : ""}`}
            onClick={() => setVerdict(finding.id, verdict === option.value ? null : option.value)}
          >
            {t(settings.lang, option.key)}
          </button>
        ))}
        {verdict ? <span className="verdict-note">saved locally</span> : null}
      </div>
    </article>
  );
}

const DATASET_ALIASES: Record<string, string[]> = {
  searches: ["searches"],
  messages: ["messages"],
  likes: ["likes"],
  saves: ["saves"],
  comments: ["comments"],
  following: ["following"],
  followers: ["followers"],
  viewed_posts: ["viewed_posts"],
  watched_videos: ["watched_videos"],
  story_likes: ["story_likes"],
  story_reactions: ["story_reactions"],
  link_history: ["link_history"],
  ads_viewed: ["ads_viewed"],
  ads_clicked: ["ads_clicked"],
  advertisers_with_contact: ["advertisers_with_contact"],
  off_meta_activity: ["off_meta_activity"],
  ai_interest_categories: ["ai_interest_categories"],
  recommended_topics: ["recommended_topics"],
  ad_preferences: ["ad_preferences"],
  posts: ["posts", "stories", "archived_posts"],
  "all activity": [],
};

export function EvidenceDrawer({
  finding,
  data,
  onClose,
}: {
  finding: Finding;
  data: ImportResult;
  onClose: () => void;
}) {
  const { settings, verdicts, setVerdict, aiReady, getProvider } = useStore();
  const [explanation, setExplanation] = useState<string | null>(null);
  const [explainBusy, setExplainBusy] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);

  const explainInput = {
    title: finding.title,
    body: finding.body,
    tier: finding.tier,
    n: finding.n,
    effect: finding.effect_size,
    qValue: finding.q_value,
    caveats: finding.caveats,
  };

  const explain = async () => {
    setExplainBusy(true);
    setExplainError(null);
    try {
      const text = await explainFinding(getProvider(), explainInput);
      setExplanation(text);
    } catch (cause) {
      setExplainError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setExplainBusy(false);
    }
  };

  const rows = useMemo(() => {
    const aliases = new Set(finding.evidence.datasets.flatMap((d) => DATASET_ALIASES[d] ?? [d]));
    const kinds = new Set(finding.evidence.kinds ?? []);
    const all = finding.evidence.datasets.includes("all activity");
    const filtered = data.events.filter(
      (event) => (all || aliases.has(event.dataset)) && (kinds.size === 0 || kinds.has(event.kind)),
    );
    return {
      total: filtered.length,
      preview: filtered.slice(0, 30),
    };
  }, [data.events, finding]);

  const labelRows = useMemo(() => {
    const sources = finding.evidence.labelSources;
    if (!sources) return null;
    return data.labels.filter((label) => sources.includes(label.source));
  }, [data.labels, finding]);

  const verdict = verdicts[finding.id];

  return (
    <Drawer title={finding.title} onClose={onClose}>
      <div className="row" style={{ marginBottom: 12 }}>
        <TierBadge tier={finding.tier} />
        <span className="muted mono">{finding.generator}</span>
      </div>
      <p className="finding__body">{finding.body}</p>

      <div className="grid grid--3" style={{ margin: "18px 0" }}>
        <Stat label="Records behind it" value={fmt(finding.n)} />
        <Stat label="Effect" value={finding.effect_size === null ? "—" : ratio(Math.abs(finding.effect_size))} />
        <Stat label="q-value" value={finding.q_value === null ? "not tested" : finding.q_value.toFixed(3)} />
      </div>

      <h3>What the evidence contains</h3>
      <p className="muted" style={{ fontSize: 12.5 }}>
        {finding.evidence.summary}
      </p>
      <p className="mono muted" style={{ fontSize: 11 }}>
        {labelRows
          ? `${labelRows.length} labels in this import`
          : `${rows.total.toLocaleString()} matching records in this import · showing ${rows.preview.length}`}
      </p>

      {labelRows ? (
        <div className="table__wrap">
          <table className="table table--tight">
            <thead>
              <tr>
                <th>Label</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {labelRows.map((label) => (
                <tr key={label.label_id}>
                  <td>{label.label}</td>
                  <td className="mono muted">{label.source.replace("meta_", "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
      <div className="table__wrap">
        <table className="table table--tight">
          <thead>
            <tr>
              <th>When</th>
              <th>What</th>
              <th>Subject</th>
            </tr>
          </thead>
          <tbody>
            {rows.preview.map((event) => (
              <tr key={event.event_id}>
                <td className="nowrap mono">{date(event.ts_utc)}</td>
                <td className="mono">{event.kind}</td>
                <td>
                  {event.target_label ?? "—"}
                  {event.text ? <span className="faint"> · {truncate(event.text, 60)}</span> : null}
                </td>
              </tr>
            ))}
            {rows.preview.length === 0 ? (
              <tr>
                <td colSpan={3} className="muted">
                  No matching records. The finding may rest on files that are absent in this export.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      )}

      {finding.caveats.length > 0 ? (
        <>
          <h3>{t(settings.lang, "common.caveats")}</h3>
          <ul>
            {finding.caveats.map((caveat) => (
              <li key={caveat}>{caveat}</li>
            ))}
          </ul>
        </>
      ) : null}

      {finding.evidence.sql ? (
        <>
          <h3>Query</h3>
          <pre className="sql">{finding.evidence.sql}</pre>
        </>
      ) : null}

      {aiReady && settings.ai.consent ? (
        <>
          <h3>Explain it in plain language</h3>
          {explanation ? (
            <p className="finding__body" style={{ whiteSpace: "pre-wrap" }}>{explanation}</p>
          ) : (
            <>
              <button className="btn btn--sm" onClick={() => void explain()} disabled={explainBusy}>
                {explainBusy ? "Thinking…" : "Explain this finding"}
              </button>
              <details style={{ marginTop: 8 }}>
                <summary className="muted" style={{ fontSize: 11, cursor: "pointer" }}>
                  What will be sent
                </summary>
                <pre className="sql">{previewPayload(explainInput)}</pre>
              </details>
            </>
          )}
          {explainError ? <div className="callout" style={{ marginTop: 8 }}>{explainError}</div> : null}
        </>
      ) : null}

      <h3>Was this right?</h3>
      <div className="btn-row">
        {VERDICT_KEYS.map((option) => (
          <button
            key={option.value}
            className={`btn btn--sm ${verdict === option.value ? "is-selected" : ""}`}
            onClick={() => setVerdict(finding.id, verdict === option.value ? null : option.value)}
          >
            {t(settings.lang, option.key)}
          </button>
        ))}
      </div>
      <p className="card__note">
        Verdicts stay in this browser. They are used to rank findings next time, and are never uploaded.
      </p>
    </Drawer>
  );
}

export function truncate(value: string, length: number): string {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

export function CoveragePill({ status }: { status: string }) {
  const label =
    status === "present"
      ? "present"
      : status === "partial"
        ? "partial"
        : status === "html_only"
          ? "HTML only"
          : "absent";
  const cls = status === "present" ? "badge--fact" : status === "absent" ? "badge--muted" : "badge--pattern";
  return <span className={`badge ${cls}`}>{label}</span>;
}

export function pctCell(value: number | null): string {
  return pct(value);
}
