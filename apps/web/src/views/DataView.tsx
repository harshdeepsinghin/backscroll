import { useStore } from "../store.tsx";
import { Card, CoveragePill, PageHead, Stat } from "../components/ui.tsx";
import { bytes, date, fmt } from "../format.ts";
import { t } from "../i18n.ts";
import { exportAnalysisJson, exportEventsCsv, exportFindingsCsv, exportShapeReport } from "../lib/export.ts";

export function DataView() {
  const { snapshot, settings, reset } = useStore();
  if (!snapshot) return null;
  const lang = settings.lang;
  const { analysis } = snapshot;
  const coverage = analysis.coverage;
  const ok = snapshot.data.sources.filter((s) => s.status === "ok").length;
  const unreadable = snapshot.data.sources.filter((s) => s.status === "unreadable").length;

  return (
    <>
      <PageHead
        eyebrow="Your archive"
        title={t(lang, "data.title")}
        aside={t(lang, "data.lede")}
      />

      <div className="grid grid--4" style={{ marginBottom: 18 }}>
        <Card>
          <Stat label="Files in archive" value={fmt(analysis.meta.file_count)} note={`${fmt(ok)} read successfully`} />
        </Card>
        <Card>
          <Stat label="Archive size" value={bytes(analysis.meta.bytes)} note={`${fmt(unreadable)} unreadable files`} />
        </Card>
        <Card>
          <Stat label="Datasets present" value={`${coverage.present + coverage.partial}`} note={`${coverage.absent} absent`} />
        </Card>
        <Card>
          <Stat label="Records" value={fmt(analysis.totals.events)} note={`${fmt(analysis.totals.undatedEvents)} without a timestamp`} />
        </Card>
      </div>

      <Card title="Take it with you" hint="everything is generated locally">
        <div className="btn-row">
          <button className="btn" onClick={() => exportAnalysisJson(snapshot)}>
            Analysis JSON
          </button>
          <button className="btn" onClick={() => exportFindingsCsv(snapshot)}>
            Findings CSV
          </button>
          <button className="btn" onClick={() => exportEventsCsv(snapshot)}>
            Events CSV
          </button>
          <button className="btn" onClick={() => exportShapeReport(snapshot)}>
            {t(lang, "data.shape")}
          </button>
          <button className="btn" onClick={() => window.print()}>
            Print / PDF
          </button>
        </div>
        <div className="card__note">
          The analysis export excludes message bodies and other people's text. The shape report contains file paths,
          statuses and counts only — no values — and is safe to paste into an issue. The events CSV includes target names;
          treat it as personal data.
        </div>
      </Card>

      <Card title="Datasets" hint="what the importer looked for" className="" >
        <div className="table__wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Dataset</th>
                <th>Status</th>
                <th className="num">Files</th>
                <th className="num">Records</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {coverage.entries.map((entry) => (
                <tr key={entry.dataset}>
                  <td>
                    <strong style={{ fontWeight: 500 }}>{entry.title}</strong>
                    <div className="faint mono" style={{ fontSize: 10 }}>
                      {entry.dataset}
                    </div>
                  </td>
                  <td>
                    <CoveragePill status={entry.status} />
                  </td>
                  <td className="num">{fmt(entry.files)}</td>
                  <td className="num">{fmt(entry.records)}</td>
                  <td className="muted" style={{ fontSize: 11.5 }}>
                    {entry.errors.length > 0
                      ? entry.errors
                          .slice(0, 2)
                          .map((error) => `${error.status}: ${error.error ?? "no detail"}`)
                          .join(" · ")
                      : entry.caveats[0] ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid--2" style={{ marginTop: 18 }}>
        <Card title="Archive details">
          <dl className="kv">
            <dt>Format</dt>
            <dd>{analysis.meta.format}</dd>
            <dt>Export date</dt>
            <dd>{analysis.meta.export_date ?? "not stated"}</dd>
            <dt>Window start</dt>
            <dd>{date(analysis.meta.window_start)}</dd>
            <dt>Window end</dt>
            <dd>{date(analysis.meta.window_end)}</dd>
            <dt>Imported</dt>
            <dd>{date(analysis.meta.imported_at)}</dd>
            <dt>Import id</dt>
            <dd className="mono">{analysis.meta.import_id}</dd>
          </dl>
        </Card>

        <Card title="Delete this import">
          <p style={{ fontSize: 13, color: "var(--ink-soft)" }}>
            The import lives only in this tab's memory. Deleting it now removes the parsed records, the analysis and the
            findings. Settings and verdicts stay in local storage.
          </p>
          <button
            className="btn btn--primary"
            onClick={() => {
              if (confirm("Delete this import from the tab? This cannot be undone.")) reset();
            }}
          >
            {t(lang, "data.wipe")}
          </button>
          <div className="card__note">
            Reloading the page also discards it. That is deliberate: there is no archive on disk to leak.
          </div>
        </Card>
      </div>
    </>
  );
}
