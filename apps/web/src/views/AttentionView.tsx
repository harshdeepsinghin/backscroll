import { useStore } from "../store.tsx";
import { Gauge, LineChart, SplitBar, Treemap } from "../components/charts.tsx";
import { Card, Empty, PageHead, Stat } from "../components/ui.tsx";
import { date, fmt, minutes, month, pct, ratio } from "../format.ts";
import { t } from "../i18n.ts";

export function AttentionView() {
  const { snapshot } = useStore();
  if (!snapshot) return null;
  const { analysis } = snapshot;
  const attention = analysis.attention;

  const monthly = attention.monthly.map((row) =>
    Object.entries(row).reduce((n, [key, value]) => (key === "month" ? n : n + Number(value ?? 0)), 0),
  );
  const weights = attention.weights;
  const peakIndex = monthly.indexOf(Math.max(...monthly, 0));
  const peakMonth = attention.monthly[peakIndex]?.month;
  const treemapTop = attention.creators.slice(0, 7).map((creator) => ({ label: creator.name, value: creator.score }));
  const restScore = attention.creators.slice(7).reduce((n, creator) => n + creator.score, 0);
  const treemapRows = restScore > 0
    ? [...treemapTop, { label: `${attention.creators.length - 7} others`, value: Math.round(restScore) }]
    : treemapTop;
  const medianBurst = attention.sessions.medianMinutes === null
    ? "—"
    : attention.sessions.medianMinutes < 1
      ? "<1 min"
      : `${Math.round(attention.sessions.medianMinutes)} min`;
  const longestBurst = attention.sessions.longestMinutes === null
    ? "—"
    : `${Math.round(attention.sessions.longestMinutes)} min`;

  return (
    <>
      <PageHead
        eyebrow="Patterns"
        title={t("attention.title")}
        aside={t("attention.lede")}
      />

      <div className="grid grid--4" style={{ marginBottom: 18 }}>
        <Card>
          <Stat label="Recorded signals" value={fmt(attention.totalSignals)} note="likes, saves, views, watches, comments, reactions, searches" />
        </Card>
        <Card>
          <Stat label="Creators" value={fmt(attention.creatorCount)} note={`top creator takes ${pct(attention.topCreatorShare)}`} />
        </Card>
        <Card>
          <Stat label="Top-10 share" value={pct(attention.concentration?.top10Share ?? null)} note="of all weighted attention" />
        </Card>
        <Card>
          <Stat label="Gini" value={ratio(attention.concentration?.gini ?? null)} note="0 even · 1 fully concentrated" />
        </Card>
      </div>

      <div className="grid grid--2" style={{ marginBottom: 18 }}>
        <Card title={t("attention.top")} hint="area = score">
          <Treemap rows={treemapRows} height={280} />
          <div className="card__note">
            Weights: like {weights.like} · save {weights.save} · comment {weights.comment} · view {weights.view} · watch{" "}
            {weights.watch} · story {weights.story} · profile search {weights.profile_search}. Adjust them in Settings.
          </div>
        </Card>

        <div className="stack">
          <Card title={t("attention.concentration")} hint={`HHI ${ratio(attention.concentration?.hhi ?? null)}`}>
            <SplitBar
              parts={[
                {
                  label: "Top 10",
                  value: (attention.concentration?.top10Share ?? 0) * attention.totalSignals,
                  color: "var(--accent)",
                },
                {
                  label: "Everyone else",
                  value: (1 - (attention.concentration?.top10Share ?? 0)) * attention.totalSignals,
                  color: "var(--surface-2)",
                },
              ]}
            />
            <div className="card__note">
              The Gini coefficient is {ratio(attention.concentration?.gini ?? null)}. A high value means a small number of
              accounts absorb most of what you engage with; it is not a judgement about those accounts.
            </div>
          </Card>

          <Card title={t("attention.sessions")} hint="gap-based, not screen time">
            {attention.sessions.count === 0 ? (
              <Empty>No timestamped activity.</Empty>
            ) : (
              <div className="grid grid--2">
                <Stat label="Bursts" value={fmt(attention.sessions.count)} note="separated by 10+ minutes" />
                <Stat label="Median length" value={medianBurst} note={`longest ${longestBurst}`} />
              </div>
            )}
            <div className="card__note">
              A burst is a run of recorded actions. A gap may be a break or simply unrecorded time, so this is not screen
              time.
            </div>
          </Card>
        </div>
      </div>

      <Card title="Attention over time" hint="monthly weighted signals" className="" >
        <LineChart
          values={monthly}
          labels={attention.monthly.map((m) => m.month)}
          height={170}
          annotations={peakMonth ? [{ index: peakIndex, label: month(peakMonth) }] : []}
        />
      </Card>

      <div className="grid grid--2" style={{ marginTop: 18 }}>
        <Card title={t("attention.faded")} hint="no signal in 90 days">
          {attention.faded.length === 0 ? (
            <Empty>Every creator with at least three signals is still active in the window.</Empty>
          ) : (
            <div className="table__wrap">
              <table className="table table--tight">
                <thead>
                  <tr>
                    <th>Creator</th>
                    <th className="num">Score</th>
                    <th>Last signal</th>
                  </tr>
                </thead>
                <tbody>
                  {attention.faded.slice(0, 12).map((creator) => (
                    <tr key={creator.name}>
                      <td>{creator.name}</td>
                      <td className="num">{ratio(creator.score)}</td>
                      <td className="nowrap">{date(creator.last)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title={t("attention.overlap")} hint="Jaccard similarity">
          <Gauge
            value={attention.messagesOverlap}
            label="Overlap between the people in your DMs and the accounts you consume. A low number means your conversations and your feed are different worlds."
          />
          <div className="card__note">
            {attention.creators.slice(0, 5).map((c) => c.name).join(", ")} are your strongest recorded attention signals.
            Conversation titles are display names, so this comparison is conservative.
          </div>
        </Card>
      </div>

      <Card title="Creator lifecycles" hint="first seen · peak · last seen" className="" >
        <div className="table__wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Creator</th>
                <th className="num">Score</th>
                <th className="num">Signals</th>
                <th>First</th>
                <th>Peak month</th>
                <th>Last</th>
              </tr>
            </thead>
            <tbody>
              {attention.creators.slice(0, 20).map((creator) => (
                <tr key={creator.name}>
                  <td>{creator.name}</td>
                  <td className="num">{ratio(creator.score)}</td>
                  <td className="num">{fmt(creator.total)}</td>
                  <td className="nowrap">{date(creator.first)}</td>
                  <td className="nowrap">{creator.peakMonth ?? "—"}</td>
                  <td className="nowrap">{date(creator.last)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
