import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createIgRegistry } from "@backscroll/adapters-ig";
import { analyse, DEFAULT_WEIGHTS, type Analysis, type AttentionWeights } from "@backscroll/engine";
import { discover, type DiscoveryResult } from "@backscroll/discover";
import { openZip, runImport, type ImportProgress } from "@backscroll/ingest";
import type { ImportResult } from "@backscroll/schema";
import {
  chromePromptProvider,
  noneProvider,
  ollamaProvider,
  type AiProvider,
} from "@backscroll/ai";
import type { Lang } from "./i18n.ts";

export type Verdict = "accurate" | "wrong" | "context";
export type Stage = "idle" | "scan" | "read" | "analyse" | "discover" | "ready" | "error";

export interface Settings {
  lang: Lang;
  weights: AttentionWeights;
  sessionGap: number;
  initiationGap: number;
  aiProvider: "none" | "chrome" | "ollama";
  ollamaModel: string;
}

export interface Snapshot {
  fileName: string;
  importedAt: string;
  data: ImportResult;
  analysis: Analysis;
  discovery: DiscoveryResult;
}

interface StoreValue {
  stage: Stage;
  progress: { file: string | null; index: number; total: number; records: number; label: string } | null;
  error: string | null;
  snapshot: Snapshot | null;
  settings: Settings;
  verdicts: Record<string, Verdict>;
  importFile: (file: File) => Promise<void>;
  reset: () => void;
  updateSettings: (patch: Partial<Settings>) => void;
  setWeights: (weights: Partial<AttentionWeights>) => void;
  setVerdict: (findingId: string, verdict: Verdict | null) => void;
  getProvider: () => AiProvider;
}

const SETTINGS_KEY = "backscroll.settings.v1";
const VERDICTS_KEY = "backscroll.verdicts.v1";

const DEFAULT_SETTINGS: Settings = {
  lang: "en",
  weights: DEFAULT_WEIGHTS,
  sessionGap: 10,
  initiationGap: 6,
  aiProvider: "none",
  ollamaModel: "llama3.2",
};

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [stage, setStage] = useState<Stage>("idle");
  const [progress, setProgress] = useState<StoreValue["progress"]>(null);
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>(() => loadVerdicts());

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Settings are a convenience; storage can be unavailable in private modes.
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(VERDICTS_KEY, JSON.stringify(verdicts));
    } catch {
      // ignore
    }
  }, [verdicts]);

  const importFile = useCallback(
    async (file: File) => {
      setError(null);
      setStage("scan");
      setProgress({ file: file.name, index: 0, total: 0, records: 0, label: "scan" });
      const archive = await openZip(file).catch((cause: unknown) => {
        throw new Error(
          cause instanceof Error
            ? cause.message
            : "Could not open that file. Instagram exports are ZIP archives — make sure it finished downloading.",
        );
      });

      try {
        const adapters = createIgRegistry().adapters;
        const onProgress = (p: ImportProgress) => {
          setStage(p.phase === "parse" ? "read" : "read");
          setProgress({
            file: p.file,
            index: p.index,
            total: p.total,
            records: p.records,
            label: p.phase,
          });
        };

        const data = await runImport({
          archive,
          adapters,
          onProgress,
        });

        setStage("analyse");
        setProgress({ file: null, index: 0, total: 0, records: data.events.length, label: "analyse" });
        await tick();

        const analysis = analyse(data, {
          weights: settings.weights,
          session_gap_minutes: settings.sessionGap,
          initiation_gap_hours: settings.initiationGap,
          timezone_offset_minutes: -new Date().getTimezoneOffset(),
        });

        setStage("discover");
        await tick();
        const discovery = discover(analysis, data);

        setSnapshot({
          fileName: file.name,
          importedAt: new Date().toISOString(),
          data,
          analysis,
          discovery,
        });
        setStage("ready");
        setProgress(null);
      } finally {
        await archive.close();
      }
    },
    [settings.weights, settings.sessionGap, settings.initiationGap],
  );

  const reset = useCallback(() => {
    setSnapshot(null);
    setStage("idle");
    setError(null);
    setProgress(null);
  }, []);

  const recompute = useCallback((next: Settings, current: Snapshot | null) => {
    if (!current) return;
    const analysis = analyse(current.data, {
      weights: next.weights,
      session_gap_minutes: next.sessionGap,
      initiation_gap_hours: next.initiationGap,
      timezone_offset_minutes: -new Date().getTimezoneOffset(),
    });
    const discovery = discover(analysis, current.data);
    setSnapshot({ ...current, analysis, discovery });
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      setSettings((previous) => {
        const next = { ...previous, ...patch };
        if (patch.weights || patch.sessionGap !== undefined || patch.initiationGap !== undefined) {
          recompute(next, snapshot);
        }
        return next;
      });
    },
    [recompute, snapshot],
  );

  const setWeights = useCallback(
    (weights: Partial<AttentionWeights>) => {
      setSettings((previous) => {
        const next = { ...previous, weights: { ...previous.weights, ...weights } };
        recompute(next, snapshot);
        return next;
      });
    },
    [recompute, snapshot],
  );

  const setVerdict = useCallback((findingId: string, verdict: Verdict | null) => {
    setVerdicts((previous) => {
      const next = { ...previous };
      if (verdict === null) delete next[findingId];
      else next[findingId] = verdict;
      return next;
    });
  }, []);

  const getProvider = useCallback((): AiProvider => {
    if (settings.aiProvider === "chrome") return chromePromptProvider();
    if (settings.aiProvider === "ollama") return ollamaProvider({ model: settings.ollamaModel });
    return noneProvider();
  }, [settings.aiProvider, settings.ollamaModel]);

  const value = useMemo<StoreValue>(
    () => ({
      stage,
      progress,
      error,
      snapshot,
      settings,
      verdicts,
      importFile: async (file: File) => {
        try {
          await importFile(file);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
          setStage("error");
          setProgress(null);
        }
      },
      reset,
      updateSettings,
      setWeights,
      setVerdict,
      getProvider,
    }),
    [stage, progress, error, snapshot, settings, verdicts, importFile, reset, updateSettings, setWeights, setVerdict, getProvider],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error("useStore must be used inside StoreProvider");
  return value;
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      weights: { ...DEFAULT_WEIGHTS, ...(parsed.weights ?? {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadVerdicts(): Record<string, Verdict> {
  try {
    const raw = localStorage.getItem(VERDICTS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, Verdict>;
  } catch {
    return {};
  }
}

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 30));
}
