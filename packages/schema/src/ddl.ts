/**
 * DuckDB DDL for the canonical store.
 *
 * Kept in SQL rather than generated from the row types so that the same
 * statements work in DuckDB-Wasm, in a Node test harness, and in any future
 * export tooling. Column names, types and primary keys mirror
 * `types.ts`; the two must move together.
 */
export const SCHEMA_VERSION = 1;

export const DDL = /* sql */ `
CREATE TABLE IF NOT EXISTS imports (
  import_id      TEXT PRIMARY KEY,
  export_date    DATE,
  window_start   TIMESTAMP,
  window_end     TIMESTAMP,
  format         TEXT,
  locale         TEXT,
  file_count     INTEGER,
  bytes          BIGINT,
  imported_at    TIMESTAMP
);

CREATE TABLE IF NOT EXISTS source_files (
  import_id       TEXT,
  path            TEXT,
  dataset         TEXT,
  adapter         TEXT,
  adapter_version TEXT,
  status          TEXT,
  records         INTEGER,
  error           TEXT,
  PRIMARY KEY (import_id, path)
);

CREATE TABLE IF NOT EXISTS entities (
  entity_id      TEXT PRIMARY KEY,
  kind           TEXT,
  canonical_name TEXT,
  is_self        BOOLEAN
);

CREATE TABLE IF NOT EXISTS identities (
  identity_id    TEXT PRIMARY KEY,
  entity_id      TEXT,
  handle         TEXT,
  display_name   TEXT,
  source         TEXT,
  confidence     DOUBLE,
  user_confirmed BOOLEAN
);

CREATE TABLE IF NOT EXISTS events (
  event_id       TEXT PRIMARY KEY,
  import_id      TEXT,
  kind           TEXT,
  direction      TEXT,
  actor_entity   TEXT,
  target_entity  TEXT,
  target_label   TEXT,
  ts_utc         TIMESTAMP,
  url            TEXT,
  text           TEXT,
  dataset        TEXT,
  source_path    TEXT,
  source_pointer TEXT,
  payload        JSON
);

CREATE TABLE IF NOT EXISTS messages (
  event_id     TEXT PRIMARY KEY,
  thread_id    TEXT,
  sender_entity TEXT,
  is_self      BOOLEAN,
  msg_type     TEXT,
  text         TEXT,
  lang         TEXT,
  script       TEXT,
  reactions    JSON,
  share_url    TEXT
);

CREATE TABLE IF NOT EXISTS threads (
  thread_id     TEXT PRIMARY KEY,
  title         TEXT,
  is_group      BOOLEAN,
  participants  JSON,
  first_ts      TIMESTAMP,
  last_ts       TIMESTAMP,
  message_count INTEGER
);

CREATE TABLE IF NOT EXISTS media (
  media_id TEXT PRIMARY KEY,
  path     TEXT,
  kind     TEXT,
  taken_at TIMESTAMP,
  lat      DOUBLE,
  lon      DOUBLE,
  exif     JSON,
  event_id TEXT
);

CREATE TABLE IF NOT EXISTS labels (
  label_id     TEXT,
  source       TEXT,
  subject_type TEXT,
  subject_id   TEXT,
  label        TEXT,
  score        DOUBLE,
  ts_utc       TIMESTAMP
);

CREATE TABLE IF NOT EXISTS embeddings (
  object_type TEXT,
  object_id   TEXT,
  model       TEXT,
  vec         FLOAT[],
  PRIMARY KEY (object_type, object_id, model)
);

CREATE TABLE IF NOT EXISTS findings (
  finding_id  TEXT PRIMARY KEY,
  generator   TEXT,
  tier        TEXT,
  section     TEXT,
  title       TEXT,
  body        TEXT,
  effect_size DOUBLE,
  n           INTEGER,
  window_a    JSON,
  window_b    JSON,
  q_value     DOUBLE,
  evidence_sql TEXT,
  caveats     JSON,
  created_at  TIMESTAMP,
  user_verdict TEXT
);

CREATE TABLE IF NOT EXISTS journal (
  note_id    TEXT PRIMARY KEY,
  finding_id TEXT,
  ts_utc     TIMESTAMP,
  body       TEXT,
  life_event BOOLEAN
);

CREATE INDEX IF NOT EXISTS events_kind_ts ON events (kind, ts_utc);
CREATE INDEX IF NOT EXISTS events_target ON events (target_entity, kind);
CREATE INDEX IF NOT EXISTS messages_thread ON messages (thread_id);
CREATE INDEX IF NOT EXISTS labels_source ON labels (source);
`;

/** Ordered list of tables; used by the wipe/export routines. */
export const TABLES = [
  "journal",
  "findings",
  "embeddings",
  "labels",
  "media",
  "threads",
  "messages",
  "events",
  "identities",
  "entities",
  "source_files",
  "imports",
] as const;
