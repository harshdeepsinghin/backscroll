import { useState } from "react";
import { StoreProvider, useStore } from "./store.tsx";
import { ImportView } from "./views/ImportView.tsx";
import { OverviewView } from "./views/OverviewView.tsx";
import { AttentionView } from "./views/AttentionView.tsx";
import { RelationshipsView } from "./views/RelationshipsView.tsx";
import { InterestsView } from "./views/InterestsView.tsx";
import { MirrorView } from "./views/MirrorView.tsx";
import { AdsView } from "./views/AdsView.tsx";
import { LanguageView } from "./views/LanguageView.tsx";
import { RhythmView } from "./views/RhythmView.tsx";
import { CreationView } from "./views/CreationView.tsx";
import { DiscoveryView } from "./views/DiscoveryView.tsx";
import { DataView } from "./views/DataView.tsx";
import { SettingsView } from "./views/SettingsView.tsx";
import { EvidenceDrawer } from "./components/ui.tsx";
import { t } from "./i18n.ts";
import { date } from "./format.ts";
import type { Finding } from "@backscroll/discover";

type Page =
  | "overview"
  | "discovery"
  | "attention"
  | "relationships"
  | "interests"
  | "mirror"
  | "ads"
  | "language"
  | "rhythm"
  | "creation"
  | "data"
  | "settings";

const NAV: Array<{ group: string; items: Array<{ page: Page; key: string }> }> = [
  { group: "nav.group.archive", items: [{ page: "overview", key: "nav.overview" }, { page: "data", key: "nav.data" }] },
  {
    group: "nav.group.patterns",
    items: [
      { page: "attention", key: "nav.attention" },
      { page: "relationships", key: "nav.relationships" },
      { page: "interests", key: "nav.interests" },
      { page: "rhythm", key: "nav.rhythm" },
      { page: "language", key: "nav.language" },
      { page: "creation", key: "nav.creation" },
    ],
  },
  { group: "nav.group.algorithm", items: [{ page: "mirror", key: "nav.mirror" }, { page: "ads", key: "nav.ads" }] },
  { group: "nav.group.findings", items: [{ page: "discovery", key: "nav.discovery" }] },
];

export function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

function Shell() {
  const { snapshot, stage, progress, reset, error } = useStore();
  const [page, setPage] = useState<Page>("overview");
  const [evidence, setEvidence] = useState<Finding | null>(null);
  const [navOpen, setNavOpen] = useState(false);

  if (!snapshot) {
    return (
      <>
        <ImportView />
        {stage === "scan" || stage === "read" || stage === "analyse" || stage === "discover" ? (
          <ProgressOverlay stage={stage} progress={progress} />
        ) : null}
      </>
    );
  }

  const findingCount = snapshot.discovery.findings.length;

  return (
    <div className="app">
      <nav className="rail" aria-label="Sections">
        <div className="rail__brand">
          <span className="rail__mark">
            Back<em>Scroll</em>
          </span>
          <span className="rail__sub">{t("app.tagline")}</span>
        </div>

        <button className="rail__menu" onClick={() => setNavOpen(true)}>
          Sections
        </button>

        <div className="rail__nav">
          <NavList page={page} findingCount={findingCount} onNavigate={setPage} />
        </div>

        <div className="rail__foot">
          <strong>Nothing leaves this tab unless you connect a model.</strong>
          <br />
          No account, no analytics. AGPL-3.0. Not affiliated with Instagram or Meta.
        </div>
      </nav>

      <div className="main">
        <div className="topbar">
          <div className="topbar__meta">
            <span className="chip chip--accent">● Local-first</span>
            <span className="topbar__file">{snapshot.fileName}</span>
            {snapshot.fileName.includes("sample-export") ? (
              <span className="chip" title="Generated for demonstration; no real person's data">
                Synthetic sample
              </span>
            ) : null}
            {snapshot.analysis.meta.window_start && snapshot.analysis.meta.window_end ? (
              <span className="faint">
                {date(snapshot.analysis.meta.window_start)} → {date(snapshot.analysis.meta.window_end)}
              </span>
            ) : null}
          </div>
          <div className="topbar__actions">
            <button
              className="btn btn--sm"
              onClick={() => {
                if (confirm("Delete this import from the tab? It was never stored anywhere else.")) reset();
              }}
            >
              {t("common.newImport")}
            </button>
          </div>
        </div>

        <main className="content">
          {page === "overview" ? <OverviewView onOpenFinding={setEvidence} onNavigate={(p) => setPage(p as Page)} /> : null}
          {page === "attention" ? <AttentionView /> : null}
          {page === "relationships" ? <RelationshipsView /> : null}
          {page === "interests" ? <InterestsView /> : null}
          {page === "mirror" ? <MirrorView /> : null}
          {page === "ads" ? <AdsView /> : null}
          {page === "language" ? <LanguageView /> : null}
          {page === "rhythm" ? <RhythmView /> : null}
          {page === "creation" ? <CreationView /> : null}
          {page === "discovery" ? <DiscoveryView onOpenFinding={setEvidence} /> : null}
          {page === "data" ? <DataView /> : null}
          {page === "settings" ? <SettingsView /> : null}

          <div className="footer-note">
            <span>BackScroll · AGPL-3.0 · Not affiliated with Instagram or Meta.</span>
            <span>
              Imported {date(snapshot.importedAt)} · {snapshot.data.sources.filter((s) => s.status === "ok").length}{" "}
              files read
            </span>
          </div>
        </main>
      </div>

      {navOpen ? (
        <>
          <div className="scrim" onClick={() => setNavOpen(false)} />
          <aside className="nav-sheet" role="dialog" aria-modal="true" aria-label="Sections">
            <div className="nav-sheet__head">
              <span className="rail__mark">
                Back<em>Scroll</em>
              </span>
              <button className="btn btn--ghost btn--sm" onClick={() => setNavOpen(false)}>
                Close
              </button>
            </div>
            <div className="rail__nav">
              <NavList
                page={page}
                findingCount={findingCount}
                onNavigate={(next) => {
                  setPage(next);
                  setNavOpen(false);
                }}
              />
            </div>
          </aside>
        </>
      ) : null}

      {evidence ? <EvidenceDrawer finding={evidence} data={snapshot.data} onClose={() => setEvidence(null)} /> : null}
      {error ? (
        <div className="callout" style={{ position: "fixed", bottom: 20, left: 20, right: 20, zIndex: 90 }}>
          {error}
        </div>
      ) : null}
    </div>
  );
}

function NavList({
  page,
  findingCount,
  onNavigate,
}: {
  page: Page;
  findingCount: number;
  onNavigate: (page: Page) => void;
}) {
  return (
    <>
      {NAV.map((group) => (
        <div className="rail__group" key={group.group}>
          <span className="rail__label">{t(group.group)}</span>
          {group.items.map((item) => (
            <button
              key={item.page}
              className="nav-link"
              aria-current={page === item.page ? "page" : undefined}
              onClick={() => onNavigate(item.page)}
            >
              <span>{t(item.key)}</span>
              {item.page === "discovery" ? <span className="nav-link__count">{findingCount}</span> : null}
            </button>
          ))}
        </div>
      ))}
      <div className="rail__group">
        <span className="rail__label">Preferences</span>
        <button
          className="nav-link"
          aria-current={page === "settings" ? "page" : undefined}
          onClick={() => onNavigate("settings")}
        >
          {t("nav.settings")}
        </button>
      </div>
    </>
  );
}

function ProgressOverlay({
  stage,
  progress,
}: {
  stage: string;
  progress: { file: string | null; index: number; total: number; records: number; label: string } | null;
}) {
  const labels: Record<string, string> = {
    scan: "Opening the archive",
    read: "Reading and parsing files",
    analyse: "Computing statistics",
    discover: "Testing findings",
  };
  const percent =
    stage === "scan"
      ? 6
      : stage === "analyse"
        ? 82
        : stage === "discover"
          ? 94
          : progress && progress.total > 0
            ? 10 + (progress.index / progress.total) * 70
            : 20;

  return (
    <div className="overlay">
      <div className="progress-card">
        <h2>Reading your export</h2>
        <p>
          {labels[stage] ?? "Working"} · {Math.round(percent)}%
        </p>
        <div className="progress">
          <div className="progress__fill" style={{ width: `${percent}%` }} />
        </div>
        <p className="mono faint" style={{ fontSize: 11 }}>
          {progress?.file ?? "Preparing"} {progress?.total ? `(${progress.index}/${progress.total})` : ""}
        </p>
        <p className="card__note">
          Everything runs on this device. Large exports can take a few seconds per hundred files.
        </p>
      </div>
    </div>
  );
}
