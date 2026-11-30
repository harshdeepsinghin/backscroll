import { useStore } from "../store.tsx";
import { Gauge } from "../components/charts.tsx";
import { Card, Empty, PageHead, Stat } from "../components/ui.tsx";
import { fmt, pct } from "../format.ts";
import { t } from "../i18n.ts";

export function MirrorView() {
  const { snapshot, settings } = useStore();
  if (!snapshot) return null;
  const { analysis } = snapshot;
  const lang = settings.lang;
  const mirror = analysis.mirror;

  return (
    <>
      <PageHead eyebrow="The algorithm" title={t(lang, "mirror.title")} aside={t(lang, "mirror.lede")} />

      <div className="grid grid--4" style={{ marginBottom: 18 }}>
        <Card>
          <Stat label="Meta's labels" value={fmt(mirror.labels.length)} note="interest, topic and ad categories" />
        </Card>
        <Card>
          <Stat label="Supported" value={fmt(mirror.supportedCount)} note="a token appears in your own records" />
        </Card>
        <Card>
          <Stat label="Unexplained" value={fmt(mirror.unexplainedCount)} note="no supporting activity in this export" />
        </Card>
        <Card>
          <Stat label="Overlap" value={pct(mirror.overlap)} note="Jaccard over label tokens" />
        </Card>
      </div>

      <div className="grid grid--2" style={{ marginBottom: 18 }}>
        <Card title={t(lang, "mirror.alignment")} hint="Meta's vocabulary vs your signals">
          <Gauge
            value={mirror.overlap}
            label="Token overlap between Meta's interest labels and the topics inferred from your searches, links and writing. A coarse but honest measure of how much of Meta's model is visible in your data."
          />
          <dl className="kv" style={{ marginTop: 14 }}>
            <dt>Labels Meta-only</dt>
            <dd>{fmt(mirror.metaOnly.length)}</dd>
            <dt>Topics only you show</dt>
            <dd>{fmt(mirror.youOnly.length)}</dd>
            <dt>Distinct tokens in your records</dt>
            <dd>{fmt(mirror.corpusTokens)}</dd>
          </dl>
        </Card>

        <Card title="Where the models disagree" hint="token level">
          <h3 style={{ fontFamily: "var(--display)", fontSize: 15, marginBottom: 6 }}>Meta says, your records don't show</h3>
          {mirror.metaOnly.length === 0 ? (
            <Empty>Every Meta label has some support in your records.</Empty>
          ) : (
            <div className="chip-row">
              {mirror.metaOnly.slice(0, 18).map((label) => (
                <span className="chip" key={label}>
                  {label}
                </span>
              ))}
            </div>
          )}
          <h3 style={{ fontFamily: "var(--display)", fontSize: 15, margin: "16px 0 6px" }}>
            Your records show, Meta doesn't name
          </h3>
          {mirror.youOnly.length === 0 ? (
            <Empty>No unmatched topics.</Empty>
          ) : (
            <div className="chip-row">
              {mirror.youOnly.slice(0, 18).map((topic) => (
                <span className="chip chip--accent" key={topic}>
                  {topic}
                </span>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card title={t(lang, "mirror.labels")} hint="each label checked against your own text">
        {mirror.labels.length === 0 ? (
          <Empty>No interest categories in this export. Re-export as JSON with all time selected.</Empty>
        ) : (
          <div className="table__wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Label</th>
                  <th>Source</th>
                  <th>Supported?</th>
                  <th>Evidence in your records</th>
                </tr>
              </thead>
              <tbody>
                {mirror.labels.map((label) => (
                  <tr key={`${label.source}-${label.label}`}>
                    <td>{label.label}</td>
                    <td className="mono muted">{label.source.replace("meta_", "")}</td>
                    <td>
                      <span className={`badge ${label.supported ? "badge--fact" : "badge--pattern"}`}>
                        {label.supported ? "supported" : "unexplained"}
                      </span>
                    </td>
                    <td className="muted">
                      {label.evidence.length > 0 ? label.evidence.slice(0, 3).join(" · ") : "no matching token"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="callout" style={{ marginTop: 18 }}>
        An unexplained label is not proof that Meta is wrong. Meta may have learned it from activity outside this export,
        from other people's contact lists, or from signals it does not disclose. What this shows is narrower and more
        useful: <strong>which parts of its model your own data can account for.</strong>
      </div>
      <div className="footer-note">
        <span>Labels are facts: Meta wrote them.</span>
        <span>Support is a pattern: token matching, not semantic understanding.</span>
      </div>
    </>
  );
}
