import { useEffect, useRef, useState } from "react";
import { useStore } from "../store.tsx";
import { t } from "../i18n.ts";

export function ImportView() {
  const { importFile, error, stage } = useStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const demoLoaded = useRef(false);

  const loadSample = async () => {
    setSampleBusy(true);
    try {
      const response = await fetch("/demo/sample-export.zip");
      if (!response.ok) throw new Error("The sample archive is missing from this build.");
      const blob = await response.blob();
      await importFile(new File([blob], "sample-export.zip", { type: "application/zip" }));
    } finally {
      setSampleBusy(false);
    }
  };

  useEffect(() => {
    if (demoLoaded.current) return;
    if (new URLSearchParams(window.location.search).get("demo") !== "1") return;
    demoLoaded.current = true;
    window.history.replaceState({}, "", window.location.pathname);
    void loadSample();
    // The sample is only loaded once, even under StrictMode double effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const accept = (file: File | undefined) => {
    if (!file) return;
    if (!/\.zip$/i.test(file.name)) {
      alert("Instagram exports are ZIP files. Choose the .zip you downloaded from Accounts Center.");
      return;
    }
    void importFile(file);
  };

  return (
    <div className="intro">
      <div className="intro__kicker">Local-first · No account · AGPL-3.0</div>
      <h1>
        Read your archive,
        <br />
        not just your <em>counts.</em>
      </h1>
      <p className="intro__lede">
        {t("import.lede")}
      </p>

      <div className="intro__row">
        <div
          className="dropzone"
          data-drag={dragging}
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") inputRef.current?.click();
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            accept(event.dataTransfer.files[0]);
          }}
        >
          <div className="dropzone__title">{t("import.drop")}</div>
          <div className="dropzone__hint">{t("import.hint")}</div>
          <button
            className="btn btn--primary"
            onClick={(event) => {
              event.stopPropagation();
              inputRef.current?.click();
            }}
            disabled={stage === "scan" || stage === "read"}
          >
            {t("import.choose")}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".zip,application/zip"
            className="sr-only"
            onChange={(event) => accept(event.target.files?.[0])}
          />
        </div>

        <div className="stack" style={{ gap: 12 }}>
          <ul className="privacy-list">
          <li>Your export is read in this tab. Nothing is uploaded, ever.</li>
          <li>No account, no analytics, no third-party requests.</li>
          <li>Close the tab and the import is gone. Export a report if you want to keep it.</li>
          <li>Other people's message content is never published or included in exports.</li>
          </ul>
          <div className="row" style={{ paddingTop: 4 }}>
            <span className="muted" style={{ fontSize: 12.5 }}>
              No export yet?
            </span>
            <button
              className="btn btn--ghost btn--sm"
              onClick={() => void loadSample()}
              disabled={sampleBusy}
            >
              {sampleBusy ? "Opening sample…" : "Explore a synthetic sample →"}
            </button>
          </div>
        </div>
      </div>

      {error ? (
        <div className="callout" style={{ marginTop: 22 }}>
          <strong>{t("import.failed")}.</strong> {error}
        </div>
      ) : null}

      <div className="steps">
        <div className="step">
          <strong>{t("import.step1")}</strong>
          HTML exports carry a fraction of the data.
        </div>
        <div className="step">
          <strong>{t("import.step2")}</strong>
          The default is about one year. Choose all time.
        </div>
        <div className="step">
          <strong>{t("import.step3")}</strong>
          Media is not analysed and dominates the file size.
        </div>
        <div className="step">
          <strong>{t("import.step4")}</strong>
          Accounts Center → Export your information.
        </div>
      </div>

      <div className="footer-note">
        <span>BackScroll · AGPL-3.0 · Not affiliated with Instagram or Meta.</span>
        <span>Built to be checked, not believed.</span>
      </div>
    </div>
  );
}
