import type { Snapshot } from "../store.tsx";

export function download(name: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Analysis export.
 *
 * Deliberately excludes message bodies and other people's text. A report you
 * share should not carry your friends' conversations.
 */
export function exportAnalysisJson(snapshot: Snapshot): void {
  const payload = {
    generated_at: new Date().toISOString(),
    app: "BackScroll",
    note: "Aggregates only. Message text and third-party content are excluded.",
    meta: snapshot.analysis.meta,
    totals: snapshot.analysis.totals,
    coverage: snapshot.analysis.coverage,
    graph: snapshot.analysis.graph,
    attention: snapshot.analysis.attention,
    messages: {
      ...snapshot.analysis.messages,
      threads: snapshot.analysis.messages.threads.map((thread) => ({
        ...thread,
        distinctive: thread.distinctive.map((term) => ({ term: term.term, count: term.countA })),
      })),
    },
    interests: snapshot.analysis.interests,
    mirror: snapshot.analysis.mirror,
    ads: snapshot.analysis.ads,
    security: snapshot.analysis.security,
    rhythm: snapshot.analysis.rhythm,
    creation: snapshot.analysis.creation,
    language: snapshot.analysis.language,
    findings: snapshot.discovery.findings,
  };
  download(`backscroll-analysis-${stamp()}.json`, JSON.stringify(payload, null, 2), "application/json");
}

export function exportEventsCsv(snapshot: Snapshot): void {
  const header = ["kind", "direction", "timestamp_utc", "dataset", "target", "url", "source_path"];
  const lines = [header.join(",")];
  for (const event of snapshot.data.events) {
    lines.push(
      [
        event.kind,
        event.direction,
        event.ts_utc ?? "",
        event.dataset,
        event.target_label ?? "",
        event.url ?? "",
        event.source_path,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  download(`backscroll-events-${stamp()}.csv`, lines.join("\n"), "text/csv");
}

export function exportShapeReport(snapshot: Snapshot): void {
  const files = snapshot.data.sources.map((source) => ({
    path: source.path,
    dataset: source.dataset,
    adapter: source.adapter,
    adapter_version: source.adapter_version,
    status: source.status,
    records: source.records,
    error: source.error,
  }));
  const kinds = new Map<string, number>();
  for (const event of snapshot.data.events) kinds.set(event.kind, (kinds.get(event.kind) ?? 0) + 1);

  const payload = {
    generated_at: new Date().toISOString(),
    note: "Shape report: paths, statuses and counts only. No values, text, names or URLs.",
    format: snapshot.analysis.meta.format,
    file_count: snapshot.analysis.meta.file_count,
    window_start: snapshot.analysis.meta.window_start,
    window_end: snapshot.analysis.meta.window_end,
    files,
    event_kinds: [...kinds.entries()].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count),
    labels: [...new Set(snapshot.data.labels.map((label) => label.source))].sort(),
  };
  download(`backscroll-shape-${stamp()}.json`, JSON.stringify(payload, null, 2), "application/json");
}

export function exportFindingsCsv(snapshot: Snapshot): void {
  const header = ["tier", "section", "generator", "title", "n", "effect_size", "q_value"];
  const lines = [header.join(",")];
  for (const finding of snapshot.discovery.findings) {
    lines.push(
      [
        finding.tier,
        finding.section,
        finding.generator,
        finding.title,
        finding.n ?? "",
        finding.effect_size ?? "",
        finding.q_value ?? "",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  download(`backscroll-findings-${stamp()}.csv`, lines.join("\n"), "text/csv");
}

function csvCell(value: string | number): string {
  const text = String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function stamp(): string {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
}
