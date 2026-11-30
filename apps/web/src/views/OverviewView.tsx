import { useStore } from "../store.tsx";
import { Bars, DayClock, LineChart, MonthStrip, SplitBar } from "../components/charts.tsx";
import { Card, CoveragePill, FindingCard, PageHead, Stat } from "../components/ui.tsx";
import { date, fmt, hour, month, pct } from "../format.ts";
import { t } from "../i18n.ts";
import type { Finding } from "@backscroll/discover";
import { monthsBetween } from "@backscroll/engine";

export function OverviewView({
  onOpenFinding,
  onNavigate,
}: {
  onOpenFinding: (finding: Finding) => void;
  onNavigate: (page: string) => void;
}) {
  const { snapshot } = useStore();
  if (!snapshot) return null;
  const { analysis, discovery } = snapshot;

  const coverage = analysis.coverage;
  const totalDatasets = coverage.entries.length;
  const topFindings = discovery.findings.slice(0, 3);
  const monthlySignals = analysis.attention.monthly.map((row) =>
    Object.entries(row).reduce((n, [key, value]) => (key === "month" ? n : n + Number(value ?? 0)), 0),
  );
  const monthCounts = new Map(analysis.totals.byMonth.map((row) => [row.month, row.count]));
  const monthRows = monthsBetween(
    analysis.meta.window_start ?? "",
    analysis.meta.window_end ?? "",
  ).map((month) => ({ month, count: monthCounts.get(month) ?? 0 }));
  const peakSignalIndex = monthlySignals.indexOf(Math.max(...monthlySignals, 0));
  const peakSignalLabel = analysis.attention.monthly[peakSignalIndex]?.month;

  return (
    <>
      <PageHead
        eyebrow="Your archive"
        title={t("overview.title")}
        aside={
          <>
            {analysis.meta.window_start ? `${date(analysis.meta.window_start)} → ${date(analysis.meta.window_end)}` : "Window unknown"}
            <br />
            {analysis.meta.format.toUpperCase()} · {snapshot.data.sources.filter((s) => s.status === "ok").length} files ·{" "}
            {fmt(analysis.totals.undatedEvents)} undated records
          </>
        }
      />

      <div className="grid grid--4" style={{ marginBottom: 18 }}>
        <Card>
          <Stat
            label="Recorded events"
            value={fmt(analysis.totals.events)}
            note={`${fmt(analysis.totals.activeDays)} active days across ${fmt(analysis.totals.spanDays)} days`}
          />
        </Card>
        <Card>
          <Stat
            label="Messages"
            value={fmt(analysis.totals.messages)}
            note={`${fmt(analysis.totals.threads)} conversations · ${pct(
              analysis.messages.sent / Math.max(1, analysis.messages.messageCount),
            )} sent by you`}
          />
        </Card>
        <Card>
          <Stat
            label="Creators with signals"
            value={fmt(analysis.attention.creatorCount)}
            note={`Top 10 take ${pct(analysis.attention.concentration?.top10Share ?? null)} of recorded attention`}
          />
        </Card>
        <Card>
          <Stat
            label="Datasets found"
            value={`${coverage.present + coverage.partial}/${totalDatasets}`}
            note={`${coverage.absent} absent · ${coverage.htmlOnly} HTML only`}
          />
        </Card>
      </div>

      <Card
        title={t("overview.findings")}
        hint={
          <button className="btn btn--ghost btn--sm" onClick={() => onNavigate("discovery")}>
            All {discovery.findings.length} findings →
          </button>
        }
      >
        {topFindings.length === 0 ? (
          <div className="empty">{t("discovery.empty")}</div>
        ) : (
          topFindings.map((finding) => <FindingCard key={finding.id} finding={finding} onEvidence={onOpenFinding} compact />)
        )}
      </Card>

      <div className="grid grid--2" style={{ marginBottom: 18 }}>
        <Card title={t("overview.coverage")} hint={`${Math.round(coverage.score * 100)}% complete`}>
          <SplitBar
            parts={[
              { label: "Present", value: coverage.present, color: "var(--accent)" },
              { label: "Partial", value: coverage.partial, color: "var(--gold)" },
              { label: "HTML only", value: coverage.htmlOnly, color: "#b9a58a" },
              { label: "Absent", value: coverage.absent, color: "var(--surface-2)" },
            ]}
          />
          <div className="table__wrap" style={{ marginTop: 16 }}>
            <table className="table table--tight">
              <tbody>
                {coverage.entries.slice(0, 6).map((entry) => (
                  <tr key={entry.dataset}>
                    <td>{entry.title}</td>
                    <td className="right">
                      <CoveragePill status={entry.status} />
                    </td>
                    <td className="num">{fmt(entry.records)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button className="btn btn--sm" onClick={() => onNavigate("data")}>
              Full coverage
            </button>
          </div>
        </Card>

        <Card title="Archive" hint="What this export covers">
          <dl className="kv">
            <dt>Export requested</dt>
            <dd>{analysis.meta.export_date ?? "not stated in the export"}</dd>
            <dt>First record</dt>
            <dd>{date(analysis.totals.firstRecord)}</dd>
            <dt>Last record</dt>
            <dd>{date(analysis.totals.lastRecord)}</dd>
            <dt>Files</dt>
            <dd>{fmt(analysis.meta.file_count)}</dd>
            <dt>Archive size</dt>
            <dd>{fmt(analysis.meta.bytes / 1_000_000)} MB</dd>
            <dt>Most active month</dt>
            <dd>{mostActiveMonth(analysis.totals.byMonth)}</dd>
            <dt>Busiest day</dt>
            <dd>{analysis.messages.busiestDay ? `${date(analysis.messages.busiestDay.day)} · ${fmt(analysis.messages.busiestDay.count)} messages` : "—"}</dd>
          </dl>
          <div className="stat__label" style={{ marginTop: 14 }}>Activity by month</div>
          <MonthStrip rows={monthRows} />
          <div className="callout callout--teal" style={{ marginTop: 14 }}>
            The export records <strong>who</strong> and <b>when</b>, not <b>what</b>. Topic claims are inferred from creators,
            searches and your own words, and are labelled as inferences.
          </div>
        </Card>
      </div>

      <div className="grid grid--2" style={{ marginTop: 18 }}>
        <Card title="Attention over time" hint="Monthly weighted signals">
          <LineChart
            values={monthlySignals}
            labels={analysis.attention.monthly.map((m) => m.month)}
            height={230}
            annotations={
              peakSignalLabel
                ? [{ index: peakSignalIndex, label: `${month(peakSignalLabel)}` }]
                : []
            }
          />
          <div className="card__note">
            The marked month is the highest weighted signal. Views and watches are under-recorded, so this is a floor, not
            a total.
          </div>
          <div className="mini-stats">
            <div>
              <span>Peak attention month</span>
              <strong>{peakSignalLabel ? month(peakSignalLabel) : "—"}</strong>
            </div>
            <div>
              <span>Busiest day</span>
              <strong>{analysis.messages.busiestDay ? date(analysis.messages.busiestDay.day) : "—"}</strong>
            </div>
            <div>
              <span>Actions / active day</span>
              <strong>
                {analysis.totals.activeDays > 0
                  ? (analysis.totals.events / analysis.totals.activeDays).toFixed(1)
                  : "—"}
              </strong>
            </div>
          </div>
        </Card>
        <Card title="When you are active" hint={`peak ${hour(analysis.rhythm.peakHour)} · local time`}>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <div style={{ width: "100%", maxWidth: 300 }}>
              <DayClock hours={analysis.rhythm.hourTotals} size={230} />
            </div>
          </div>
        </Card>
      </div>

      <div className="grid grid--2" style={{ marginTop: 18 }}>
        <Card title="Firsts and anniversaries" hint="facts from the archive">
          {analysis.memories.length === 0 ? (
            <div className="empty">No dated firsts in this export.</div>
          ) : (
            <ul className="list-reset">
              {analysis.memories.slice(0, 5).map((memory) => (
                <li
                  key={`${memory.kind}-${memory.ts}-${memory.title}`}
                  style={{ display: "flex", gap: 12, padding: "8px 0", borderBottom: "1px solid var(--rule)" }}
                >
                  <span className="mono faint" style={{ fontSize: 10, minWidth: 74 }}>
                    {date(memory.ts)}
                  </span>
                  <span>
                    <strong style={{ fontWeight: 500, fontSize: 13 }}>{memory.title}</strong>
                    <span className="muted" style={{ display: "block", fontSize: 11.5 }}>
                      {memory.detail}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Recorded bursts" hint="not screen time">
          <div className="grid grid--2">
            <Stat label="Bursts" value={fmt(analysis.attention.sessions.count)} note="separated by 10+ minutes" />
            <Stat
              label="Median"
              value={
                analysis.attention.sessions.medianMinutes === null
                  ? "—"
                  : analysis.attention.sessions.medianMinutes < 1
                    ? "<1 min"
                    : `${Math.round(analysis.attention.sessions.medianMinutes)} min`
              }
            />
            <Stat label="Longest" value={analysis.attention.sessions.longestMinutes === null ? "—" : `${Math.round(analysis.attention.sessions.longestMinutes)} min`} />
            <Stat label="Active days" value={fmt(analysis.attention.sessions.activeDays)} />
          </div>
          <div className="card__note">
            A burst is a run of recorded actions. Gaps may be breaks or simply unrecorded time, so this is not screen time.
          </div>
        </Card>
      </div>

      <div className="grid grid--3" style={{ marginTop: 18 }}>
        <Card title="Top creators">
          <Bars
            rows={analysis.attention.creators.slice(0, 6).map((c) => ({ label: c.name, value: c.score }))}
            color="accent"
          />
        </Card>
        <Card title="Interests from links">
          <Bars
            rows={analysis.interests.links.categories.slice(0, 6).map((c) => ({ label: c.category, value: c.count }))}
            color="teal"
          />
        </Card>
        <Card title="Meta's view of you">
          <Stat
            label="Unexplained labels"
            value={`${analysis.mirror.unexplainedCount}`}
            note={`out of ${analysis.mirror.labels.length} interest labels`}
          />
          <div className="card__note">
            Labels Meta assigned that no search, link or caption in your export supports.{" "}
            <button className="btn btn--ghost btn--sm" onClick={() => onNavigate("mirror")}>
              Open the mirror
            </button>
          </div>
        </Card>
      </div>
    </>
  );
}

function mostActiveMonth(byMonth: Array<{ month: string; count: number }>): string {
  const top = [...byMonth].sort((a, b) => b.count - a.count)[0];
  return top ? `${month(top.month)} · ${fmt(top.count)} events` : "—";
}
