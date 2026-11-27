// The state store. One SQLite file, outside any agent harness.
//
// Two kinds of table live here:
//   events      — the ledger. Append-only (enforced by triggers), hash-chained.
//   everything else — projections of the ledger for fast reads (runs, cursors,
//                 gates, decisions, evidence, outputs, memories, artifacts).
// Every mutation writes its event and its projection in one transaction.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { RigError } from './util.js';

export const SCHEMA_VERSION = 1;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS events (
  seq        INTEGER PRIMARY KEY,
  run_id     TEXT,
  kind       TEXT NOT NULL,
  actor      TEXT NOT NULL,
  payload    TEXT NOT NULL,
  created_at TEXT NOT NULL,
  prev_hash  TEXT NOT NULL,
  hash       TEXT NOT NULL UNIQUE,
  idem_key   TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS events_run  ON events(run_id, seq);
CREATE INDEX IF NOT EXISTS events_kind ON events(kind, seq);
CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events
  BEGIN SELECT RAISE(ABORT, 'looprig ledger is append-only'); END;
CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events
  BEGIN SELECT RAISE(ABORT, 'looprig ledger is append-only'); END;

CREATE TABLE IF NOT EXISTS cursors (
  id         TEXT PRIMARY KEY,
  epoch      INTEGER NOT NULL DEFAULT 1,
  status     TEXT NOT NULL,            -- idle | running | done | halted
  loop       TEXT,
  run_id     TEXT,
  phase      TEXT,
  route      TEXT,
  goal       TEXT,
  hops       INTEGER NOT NULL DEFAULT 0,
  version    INTEGER NOT NULL DEFAULT 0,
  reason     TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runs (
  id            TEXT PRIMARY KEY,
  loop          TEXT NOT NULL,
  loop_version  TEXT,
  loop_hash     TEXT NOT NULL,
  goal          TEXT,
  status        TEXT NOT NULL,         -- active | paused | escalated | completed | failed | aborted
  phase_index   INTEGER NOT NULL DEFAULT 0,
  phase         TEXT,
  attempt       INTEGER NOT NULL DEFAULT 0,
  iteration     INTEGER NOT NULL DEFAULT 0,
  harness       TEXT,
  cursor_id     TEXT,
  cursor_epoch  INTEGER,
  lease_owner   TEXT,
  lease_expires TEXT,
  reason        TEXT,
  input         TEXT,
  started_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  ended_at      TEXT
);
CREATE INDEX IF NOT EXISTS runs_status ON runs(status, started_at);
CREATE INDEX IF NOT EXISTS runs_cursor ON runs(cursor_id, cursor_epoch, started_at);

CREATE TABLE IF NOT EXISTS gate_results (
  id         INTEGER PRIMARY KEY,
  run_id     TEXT NOT NULL,
  phase      TEXT NOT NULL,
  attempt    INTEGER NOT NULL,
  gate       TEXT NOT NULL,
  pass       INTEGER NOT NULL,
  message    TEXT,
  evidence   TEXT,
  event_seq  INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS gate_results_run ON gate_results(run_id, phase, id);

CREATE TABLE IF NOT EXISTS decisions (
  id            TEXT PRIMARY KEY,
  run_id        TEXT,
  phase         TEXT,
  source        TEXT NOT NULL,         -- policy | agent | orchestrator
  question      TEXT NOT NULL,
  chosen        TEXT NOT NULL,
  options       TEXT,
  rationale     TEXT,
  reversibility TEXT,
  confidence    REAL,
  status        TEXT NOT NULL,         -- applied | pending-approval | approved | rejected
  rule          TEXT,
  note          TEXT,
  resolved_by   TEXT,
  resolved_at   TEXT,
  event_seq     INTEGER NOT NULL,
  created_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS decisions_run ON decisions(run_id, status);

CREATE TABLE IF NOT EXISTS approvals (
  id         INTEGER PRIMARY KEY,
  run_id     TEXT NOT NULL,
  phase      TEXT,
  target     TEXT,
  note       TEXT,
  by         TEXT,
  event_seq  INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS evidence (
  id         INTEGER PRIMARY KEY,
  run_id     TEXT NOT NULL,
  phase      TEXT,
  kind       TEXT NOT NULL,
  summary    TEXT NOT NULL,
  data       TEXT,
  event_seq  INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS evidence_run ON evidence(run_id, kind);

CREATE TABLE IF NOT EXISTS outputs (
  id         INTEGER PRIMARY KEY,
  run_id     TEXT NOT NULL,
  loop       TEXT NOT NULL,
  phase      TEXT,
  key        TEXT NOT NULL,
  value      TEXT NOT NULL,
  event_seq  INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS outputs_run ON outputs(run_id, key, id);

CREATE TABLE IF NOT EXISTS memories (
  id            TEXT PRIMARY KEY,
  scope         TEXT NOT NULL,
  kind          TEXT NOT NULL,
  key           TEXT,
  content       TEXT NOT NULL,
  tags          TEXT,
  source_run    TEXT,
  superseded_by TEXT,
  event_seq     INTEGER NOT NULL,
  created_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS memories_scope ON memories(scope, key);
CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
  memory_id UNINDEXED, key, content, tags, tokenize = 'porter unicode61'
);

CREATE TABLE IF NOT EXISTS artifacts (
  id              INTEGER PRIMARY KEY,
  run_id          TEXT,
  name            TEXT NOT NULL,
  path            TEXT NOT NULL,
  sha256          TEXT NOT NULL,
  template_sha256 TEXT NOT NULL,
  data_sha256     TEXT NOT NULL,
  event_seq       INTEGER NOT NULL,
  created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS artifacts_run ON artifacts(run_id, name, id);
`;

/**
 * Open (and migrate) the store.
 *
 * Journal mode defaults to DELETE, not WAL. WAL needs a shared-memory file that
 * does not work across a Docker Desktop bind mount (host ↔ VM), and looprig's
 * write rate (tens per minute) does not need WAL's concurrency. Set
 * LOOPRIG_JOURNAL=wal for native-only, high-concurrency use.
 */
export function openDb(file, { journal } = {}) {
  if (file !== ':memory:') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    assertNoSandboxOwner(path.dirname(file));
  }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = 5000');
  const mode = String(journal || process.env.LOOPRIG_JOURNAL || 'delete').toLowerCase();
  db.exec(`PRAGMA journal_mode = ${mode === 'wal' ? 'WAL' : 'DELETE'}`);
  db.exec('PRAGMA synchronous = FULL');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  return db;
}

function migrate(db) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  if (current > SCHEMA_VERSION) {
    throw new RigError(`State store schema v${current} is newer than this looprig (v${SCHEMA_VERSION}).`, {
      hint: 'Upgrade looprig, or point LOOPRIG_DB at a different store.',
    });
  }
  if (current < SCHEMA_VERSION) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(SCHEMA);
      db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
}

const depth = new WeakMap();

/** Run fn inside one write transaction (re-entrant). fn must be synchronous. */
export function tx(db, fn) {
  const d = depth.get(db) || 0;
  if (d > 0) {
    depth.set(db, d + 1);
    try {
      return fn();
    } finally {
      depth.set(db, d);
    }
  }
  db.exec('BEGIN IMMEDIATE');
  depth.set(db, 1);
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw e;
  } finally {
    depth.set(db, 0);
  }
}

// ------------------------------------------------------ sandbox exclusivity
//
// When a sandboxed run owns a bind-mounted store, host processes must not write
// to it: file locks do not reliably cross the Docker Desktop VM boundary.

export const SANDBOX_MARKER = 'SANDBOX_ACTIVE';

function assertNoSandboxOwner(stateDir) {
  if (process.env.LOOPRIG_SANDBOX === '1') return;
  const marker = path.join(stateDir, SANDBOX_MARKER);
  let info;
  try {
    info = JSON.parse(fs.readFileSync(marker, 'utf8'));
  } catch {
    return;
  }
  if (info.pid && isAlive(info.pid)) {
    throw new RigError(`A sandboxed looprig run (pid ${info.pid}, started ${info.startedAt}) owns this state store.`, {
      code: 'E_SANDBOX_OWNED',
      hint: 'Wait for it to finish, query it with `looprig sandbox exec status`, or stop it. Host writes are blocked to avoid corrupting SQLite across the container boundary.',
    });
  }
  try {
    fs.unlinkSync(marker);
  } catch {}
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}
