import { useState } from "react";
import { useStore } from "../store.tsx";
import { DayClock, Heatmap, LineChart } from "../components/charts.tsx";
import { Card, Empty, PageHead, Stat } from "../components/ui.tsx";
import { fmt, hour, pct, weekdayName } from "../format.ts";
import { t } from "../i18n.ts";

const KIND_LABELS: Record<string, string> = {
  messages: "Messages",
  searches: "Searches",
  consumption: "Consumption",
  creation: "Creation",
};

export function RhythmView() {
  const { snapshot, settings } = useStore();
  const [kind, setKind] = useState<string>("all");
  if (!snapshot) return null;
  const { analysis } = snapshot;
  const lang = settings.lang;
  const rhythm = analysis.rhythm;

  const active = kind === "all" ? null : rhythm.byKind.find((k) => k.kind === kind);

  return (
    <>
      <PageHead eyebrow="Patterns" title={t(lang, "rhythm.title")} aside={t(lang, "rhythm.lede")} />

      <div className="grid grid--4" style={{ marginBottom: 18 }}>
        <Card>
          <Stat label="Peak hour" value={hour(rhythm.peakHour)} note={`${fmt(rhythm.total)} timestamped actions`} />
        </Card>
        <Card>
          <Stat label="Peak day" value={weekdayName(rhythm.peakWeekday)} note="by recorded action count" />
        </Card>
        <Card>
          <Stat label="Late night" value={pct(rhythm.lateNightShare)} note="midnight to 6am" />
        </Card>
        <Card>
          <Stat label="Mean hour" value={hour(rhythm.meanHour)} note={`circular variance ${rhythm.hourVariance?.toFixed(2) ?? "—"}`} />
        </Card>
      </div>

      <Card
        title="Week by hour"
        hint={
          <span className="segmented">
            <button aria-pressed={kind === "all"} onClick={() => setKind("all")}>
              All
            </button>
            {rhythm.byKind.map((k) => (
              <button key={k.kind} aria-pressed={kind === k.kind} onClick={() => setKind(k.kind)}>
                {KIND_LABELS[k.kind] ?? k.kind}
              </button>
            ))}
          </span>
        }
      >
        <Heatmap cells={active ? active.cells : rhythm.cells} />
        <div className="card__note">
          Local time. Rows are weekdays, columns are hours. Empty cells mean no recorded action, not no activity.
        </div>
      </Card>

      <div className="grid grid--2" style={{ marginTop: 18 }}>
        <Card title="Searches vs messages" hint="circular means">
          {rhythm.searchVsMessageShift === null ? (
            <Empty>Needs both search and message history.</Empty>
          ) : (
            <>
              <Stat
                label="Daily shift"
                value={`${Math.abs(rhythm.searchVsMessageShift).toFixed(1)} h`}
                note={`searches ${rhythm.searchVsMessageShift > 0 ? "later" : "earlier"} than messages`}
              />
              <div className="card__note">
                Both are circular means over a 24-hour clock. A negative shift means your searching happens earlier in the
                day than your messaging.
              </div>
            </>
          )}
        </Card>

        <Card title="Drift by year" hint="mean activity hour">
          {rhythm.yearlyMeanHour.length === 0 ? (
            <Empty>Not enough history.</Empty>
          ) : (
            <div className="table__wrap">
              <table className="table table--tight">
                <thead>
                  <tr>
                    <th>Year</th>
                    <th className="num">Mean hour</th>
                    <th className="num">Variance</th>
                  </tr>
                </thead>
                <tbody>
                  {rhythm.yearlyMeanHour.map((row) => (
                    <tr key={row.year}>
                      <td>{row.year}</td>
                      <td className="num">{hour(row.meanHour)}</td>
                      <td className="num">{row.variance?.toFixed(2) ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid--2" style={{ marginTop: 18 }}>
        <Card title="Day clock" hint="all actions, local time">
          <div style={{ display: "flex", justifyContent: "center" }}>
            <DayClock hours={rhythm.hourTotals} size={220} />
          </div>
        </Card>
        <Card title="Activity by weekday" hint="all actions">
          <LineChart
            values={rhythm.weekdayTotals}
            labels={["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]}
            height={150}
            color="teal"
            format={(v) => fmt(v)}
          />
        </Card>
      </div>

      <div className="callout" style={{ marginTop: 18 }}>
        This is <strong>recorded activity</strong>, not screen time. A quiet hour may be an hour without a logged action:
        reading, watching without liking, or simply being elsewhere. BackScroll does not estimate screen time because the
        export cannot support it.
      </div>
    </>
  );
}
