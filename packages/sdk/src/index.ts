import type {
  DatasetId,
  EntityRow,
  EventRow,
  IdentityRow,
  LabelRow,
  MediaRow,
  MessageRow,
  ThreadRow,
} from "@backscroll/schema";

/**
 * The plugin surface.
 *
 * An adapter is a pure function over one file's parsed JSON. It does no I/O and
 * never throws: the pipeline wraps every call so one broken dataset can never
 * break an import. Adapters are versioned because Meta renames things, and the
 * version is surfaced in the coverage report so users can tell which parser
 * produced a number.
 */
export interface ParseContext {
  import_id: string;
  /** Normalised path of the file being parsed; recorded on every event. */
  source_path: string;
  /** Account UI language inferred from the export, e.g. "en", "hi". */
  locale: string | null;
  /** Display name of the exporting account, if we know it. */
  self_name: string | null;
  /** Handle of the exporting account, if we know it. */
  self_handle: string | null;
}

export interface AdapterOutput {
  events?: EventRow[];
  messages?: MessageRow[];
  threads?: ThreadRow[];
  entities?: EntityRow[];
  identities?: IdentityRow[];
  labels?: LabelRow[];
  media?: MediaRow[];
  /** Records the adapter understood, before any dedupe. */
  records: number;
  /** Per-file notes surfaced in the coverage centre. */
  notes?: string[];
}

export interface Adapter {
  /** Stable identifier, e.g. "ig.likes". */
  id: string;
  version: string;
  dataset: DatasetId;
  title: string;
  /** One line for the coverage UI, in plain language. */
  description: string;
  formats: Array<"json" | "html">;
  /** Locale- and root-folder-tolerant path match. */
  match(path: string): boolean;
  /** Pure. Receives already-decoded JSON. */
  parse(raw: unknown, ctx: ParseContext): AdapterOutput;
  /** Honest empty shape: "we looked, there was nothing" — not an error. */
  emptyShape(): AdapterOutput;
  /** Fixtures that exercise this adapter. */
  fixtures: string[];
  /** Known limitations shown next to results. */
  caveats?: string[];
  /**
   * Optional: identify the exporting account from this dataset. Used to learn
   * the account's own display name before message parsing, so "sent" vs
   * "received" is correct rather than guessed.
   */
  detectIdentity?(raw: unknown): SelfIdentity | null;
}

export interface SelfIdentity {
  display_name: string | null;
  handle: string | null;
}

export class AdapterRegistry {
  readonly adapters: Adapter[] = [];
  private byId = new Map<string, Adapter>();

  register(adapter: Adapter): this {
    if (this.byId.has(adapter.id)) {
      throw new Error(`Duplicate adapter id: ${adapter.id}`);
    }
    this.byId.set(adapter.id, adapter);
    this.adapters.push(adapter);
    return this;
  }

  get(id: string): Adapter | undefined {
    return this.byId.get(id);
  }

  /** First adapter that claims the path. Adapters are ordered most-specific first. */
  match(path: string): Adapter | undefined {
    return this.adapters.find((a) => a.match(path));
  }

  datasets(): DatasetId[] {
    return [...new Set(this.adapters.map((a) => a.dataset))];
  }
}

export function emptyOutput(): AdapterOutput {
  return { records: 0 };
}
