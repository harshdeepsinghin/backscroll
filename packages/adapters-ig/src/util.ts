import { asArray, isRecord, toUtc } from "@backscroll/ingest";
import type { EntityRow, EventRow, EventKind } from "@backscroll/schema";
import { entityId, makeEvent, safeUrl } from "@backscroll/ingest";
import type { ParseContext } from "@backscroll/sdk";

/**
 * Helpers for Instagram's export dialects.
 *
 * The same logical record shows up in at least four shapes across datasets and
 * years: bare objects, `string_list_data`, `string_map_data`, and `label_values`.
 * Labels are localised into the account's UI language, so we match English
 * labels when we can and fall back to structure (the field holding a timestamp
 * is the time; the field starting with http is the link). If Meta renames a key,
 * the adapter degrades to partial data instead of failing.
 */

export interface LabeledField {
  label: string;
  value: string | null;
  href: string | null;
  timestamp: number | null;
}

export function normalizeLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function readNode(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (isRecord(value)) {
    for (const key of ["value", "text", "title", "name"]) {
      const inner = value[key];
      if (typeof inner === "string") return inner;
    }
  }
  return null;
}

function readTimestamp(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  return null;
}

/** Flatten every labelled-value dialect into one list. */
export function labeledFields(record: Record<string, unknown>): LabeledField[] {
  const fields: LabeledField[] = [];

  const map = record.string_map_data;
  if (isRecord(map)) {
    for (const [label, raw] of Object.entries(map)) {
      const node = isRecord(raw) ? raw : {};
      fields.push({
        label,
        value: readNode(node["value"]),
        href: typeof node["href"] === "string" ? node["href"] : null,
        timestamp: readTimestamp(node["timestamp"]),
      });
    }
  }

  const list = record.string_list_data;
  if (Array.isArray(list)) {
    list.forEach((raw) => {
      const node = isRecord(raw) ? raw : {};
      fields.push({
        label: "item",
        value: readNode(node["value"]) ?? readNode(node["title"]),
        href: typeof node["href"] === "string" ? node["href"] : null,
        timestamp: readTimestamp(node["timestamp"]),
      });
    });
  }

  const labelValues = record.label_values;
  if (Array.isArray(labelValues)) {
    labelValues.forEach((raw) => {
      if (!isRecord(raw)) return;
      const label = String(raw["label"] ?? raw["title"] ?? raw["name"] ?? "item");
      fields.push({
        label,
        value: readNode(raw["value"]),
        href: typeof raw["href"] === "string" ? raw["href"] : null,
        timestamp: readTimestamp(raw["timestamp"]),
      });
    });
  }

  const dict = record.dict;
  if (Array.isArray(dict)) {
    dict.forEach((raw) => {
      if (!isRecord(raw)) return;
      for (const [label, value] of Object.entries(raw)) {
        fields.push({
          label,
          value: readNode(value),
          href: typeof value === "string" && /^https?:\/\//i.test(value) ? value : null,
          timestamp: readTimestamp(value),
        });
      }
    });
  }

  // Flat `{ label, value }` pairs, used by ad preferences and older exports.
  if (typeof record["label"] === "string") {
    fields.push({
      label: record["label"],
      value: readNode(record["value"]),
      href: typeof record["href"] === "string" ? record["href"] : null,
      timestamp: readTimestamp(record["timestamp"]),
    });
  }

  return fields;
}

export function pickField(
  fields: LabeledField[],
  aliases: string[],
): LabeledField | undefined {
  const wanted = aliases.map(normalizeLabel);
  for (const alias of wanted) {
    const exact = fields.find((f) => normalizeLabel(f.label) === alias);
    if (exact) return exact;
  }
  for (const alias of wanted) {
    const partial = fields.find((f) => normalizeLabel(f.label).includes(alias));
    if (partial) return partial;
  }
  return undefined;
}

/** First labelled value whose label matches, else any non-empty value. */
export function fieldValue(fields: LabeledField[], aliases: string[]): string | null {
  const hit = pickField(fields, aliases);
  if (hit?.value) return hit.value;
  return fields.find((f) => f.value)?.value ?? null;
}

export function fieldHref(fields: LabeledField[], aliases: string[] = []): string | null {
  if (aliases.length > 0) {
    const hit = pickField(fields, aliases);
    if (hit?.href) return hit.href;
  }
  return fields.find((f) => f.href)?.href ?? null;
}

export function fieldTimestamp(fields: LabeledField[]): number | null {
  // `timestamp: 0` is a placeholder on settings fields, not 1970.
  const hit = fields.find((f) => f.timestamp !== null && f.timestamp > 0);
  return hit?.timestamp ?? null;
}

/** Timestamp from any of the shapes, in epoch seconds/ms as written. */
export function recordTimestamp(record: Record<string, unknown>): number | null {
  const direct = ["timestamp", "creation_timestamp", "creation_time", "taken_at", "time"];
  for (const key of direct) {
    const ts = readTimestamp(record[key]);
    if (ts !== null && ts > 0) return ts;
  }
  const fromFields = fieldTimestamp(labeledFields(record));
  if (fromFields !== null) return fromFields;
  for (const value of Object.values(record)) {
    if (!isRecord(value)) continue;
    const ts = readTimestamp(value["timestamp"]);
    if (ts !== null && ts > 0) return ts;
  }
  return null;
}

export function recordTimestampIso(record: Record<string, unknown>): string | null {
  return toUtc(recordTimestamp(record));
}

export function recordText(record: Record<string, unknown>): string | null {
  for (const key of ["title", "value", "content", "text", "caption", "name"]) {
    const direct = readNode(record[key]);
    if (direct !== null && direct.trim() !== "") return direct;
  }
  const values = labeledFields(record);
  return values.find((f) => f.value && f.value.trim() !== "")?.value ?? null;
}

export function recordHref(record: Record<string, unknown>): string | null {
  if (typeof record["href"] === "string") return record["href"];
  for (const key of ["url", "link"]) {
    if (typeof record[key] === "string") return record[key] as string;
  }
  return fieldHref(labeledFields(record));
}

/** Find the payload array regardless of its (frequently renamed) key. */
export function findArray(
  root: unknown,
  nameHints: string[],
  minLength = 1,
): Array<Record<string, unknown>> {
  if (Array.isArray(root)) {
    return root.filter(isRecord);
  }
  if (!isRecord(root)) return [];

  const keys = Object.keys(root);
  for (const hint of nameHints) {
    const key = keys.find((k) => k.toLowerCase().includes(hint.toLowerCase()));
    if (!key) continue;
    const rows = asArray(root[key]).filter(isRecord);
    if (rows.length >= minLength) return rows;
  }

  // Structural fallback: the largest array of objects in the file.
  let best: Array<Record<string, unknown>> = [];
  for (const key of keys) {
    const rows = asArray(root[key]).filter(isRecord);
    if (rows.length > best.length) best = rows;
  }
  return best;
}

export function directArray(root: unknown, key: string): Array<Record<string, unknown>> {
  if (!isRecord(root)) return [];
  return asArray(root[key]).filter(isRecord);
}

/** Person reference plus the entity row that should accompany any event. */
export interface PersonRef {
  id: string;
  entity: EntityRow;
}

export function person(name: string, now?: string): PersonRef {
  const clean = name.trim().replace(/^@/, "");
  const id = entityId("person", clean);
  return {
    id,
    entity: {
      entity_id: id,
      kind: "person",
      canonical_name: clean,
      is_self: false,
    },
  };
}

export function accountName(record: Record<string, unknown>): string | null {
  for (const key of ["title", "username", "handle"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  const fields = labeledFields(record);
  const labeled = fieldValue(fields, ["username", "user name", "name", "account"]);
  if (labeled) return labeled;
  // Followers/following put the handle in the single string_list_data value.
  const first = fields.find((f) => f.value);
  return first?.value ?? null;
}

export interface AdapterEmit {
  events: EventRow[];
  entities: EntityRow[];
  people: Map<string, EntityRow>;
}

export function emptyEmit(): AdapterEmit {
  return { events: [], entities: [], people: new Map() };
}

export interface SimpleEventInput {
  ctx: ParseContext;
  pointer: string;
  kind: EventKind;
  dataset: EventRow["dataset"];
  ts: string | null;
  target?: string | null;
  text?: string | null;
  url?: string | null;
  payload?: Record<string, unknown> | null;
  direction?: EventRow["direction"];
  actor_entity?: string | null;
}

export function simpleEvent(input: SimpleEventInput, emit: AdapterEmit): EventRow {
  let targetEntity: string | null = null;
  if (input.target) {
    const ref = person(input.target);
    targetEntity = ref.id;
    if (!emit.people.has(ref.id)) {
      emit.people.set(ref.id, ref.entity);
      emit.entities.push(ref.entity);
    }
  }
  const event = makeEvent({
    import_id: input.ctx.import_id,
    kind: input.kind,
    direction: input.direction ?? "out",
    ts_utc: input.ts,
    actor_entity: input.actor_entity ?? "self",
    target_entity: targetEntity,
    target_label: input.target ?? null,
    url: safeUrl(input.url),
    text: input.text ?? null,
    dataset: input.dataset,
    source_path: input.ctx.source_path,
    source_pointer: input.pointer,
    payload: input.payload ?? null,
  });
  emit.events.push(event);
  return event;
}

/** Natural sort for `message_1.json`, `message_2.json`, ... */
export function splitIndex(path: string): number {
  const match = path.match(/_(\d+)\.json$/i);
  return match ? Number(match[1]) : 0;
}
