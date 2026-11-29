import Database from 'better-sqlite3';
import {drizzle, type BetterSQLite3Database} from 'drizzle-orm/better-sqlite3';
import {migrate} from 'drizzle-orm/better-sqlite3/migrator';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {z} from 'zod';

import {
  ENV,
  LooprigError,
  envFlag,
  errorChain,
  errorCode,
  readEnv,
} from '@looprig/shared';

import * as schema from './schema.js';

export type Db = BetterSQLite3Database<typeof schema>;
/** The transaction handle passed to `Store.write` callbacks. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** Anything you can read from: the database or an open transaction. */
export type Conn = Db | Tx;

export interface Store {
  readonly db: Db;
  readonly file: string;
  /**
   * Runs `fn` in one IMMEDIATE write transaction. `fn` must be synchronous and
   * must not call `write` again; pass `tx` down to helpers instead.
   */
  write<T>(fn: (tx: Tx) => T): T;
  close(): void;
}

export type JournalMode = 'delete' | 'wal';

/**
 * Where the migrations may be, relative to this file: beside the package when
 * it runs from its own files, or beside the file when everything has been
 * bundled into one (the CLI's `dist/looprig.js`).
 */
const MIGRATION_LOCATIONS = ['../../drizzle', './drizzle'] as const;

/**
 * Finds the migrations.
 *
 * @throws LooprigError `E_STORE` if they are in neither place: a store opened
 *     without them would be an empty database that fails on its first query.
 */
function migrationsDir(): string {
  const candidates = MIGRATION_LOCATIONS.map(location =>
    fileURLToPath(new URL(location, import.meta.url))
  );
  const found = candidates.find(candidate =>
    fs.existsSync(path.join(candidate, 'meta', '_journal.json'))
  );
  if (found === undefined) {
    throw new LooprigError(
      `looprig's own migrations are missing (looked in ${candidates.join(' and ')}).`,
      {
        code: 'E_STORE',
        hint: 'The installation is incomplete. Rebuild it with `pnpm build`.',
      }
    );
  }
  return found;
}

export const SANDBOX_MARKER = 'SANDBOX_ACTIVE';

const OWNER_ONLY_DIR = 0o700;
const OWNER_ONLY_FILE = 0o600;

/**
 * The triggers a store looprig made has, and all it has: the two that make
 * the ledger append-only.
 */
export const STORE_TRIGGERS: readonly string[] = [
  'events_no_delete',
  'events_no_update',
];

const schemaObjectSchema = z.array(
  z.object({type: z.string(), name: z.string()})
);

/**
 * Refuses a store whose schema is not looprig's own: one missing a trigger
 * that guards the ledger, or holding a trigger or a view looprig never made.
 *
 * A store is a file, and a file can come with a cloned repository or be
 * edited by anything that runs as this user. A trigger of someone else's
 * runs inside looprig's own writes and can rewrite what they record (an
 * approval, a run's status); a missing guard lets the ledger be edited in
 * place. Either is found here, when the store is opened, and not later by
 * whoever thinks to check.
 *
 * @throws LooprigError `E_SCHEMA` saying what is wrong.
 */
function assertOwnSchema(sqlite: Database.Database): void {
  const objects = schemaObjectSchema.parse(
    sqlite
      .prepare(
        "SELECT type, name FROM sqlite_master WHERE type IN ('trigger', 'view') ORDER BY name"
      )
      .all()
  );
  const triggers = objects
    .filter(object => object.type === 'trigger')
    .map(object => object.name);
  const missing = STORE_TRIGGERS.filter(name => !triggers.includes(name));
  const foreign = objects
    .filter(
      object => object.type === 'view' || !STORE_TRIGGERS.includes(object.name)
    )
    .map(object => `${object.type} "${object.name}"`);
  if (missing.length === 0 && foreign.length === 0) return;
  const problems = [
    missing.length === 0
      ? ''
      : `it lacks ${missing.map(name => `"${name}"`).join(' and ')}, which keep the ledger from being edited`,
    foreign.length === 0
      ? ''
      : `it holds ${foreign.join(', ')}, which looprig did not make`,
  ].filter(problem => problem !== '');
  throw new LooprigError(
    `This store is not as looprig makes one: ${problems.join('; and ')}.`,
    {
      code: 'E_SCHEMA',
      hint: 'It was changed outside looprig, or came from somewhere else (a store shipped inside a repository is not to be trusted). Do not use it: move it aside and let looprig start a new one, and tell the user.',
    }
  );
}

/**
 * Opens (and migrates) the state store.
 *
 * Journal mode defaults to DELETE, not WAL: WAL's shared-memory file does not
 * work across a Docker Desktop bind mount, and looprig's write rate (tens per
 * minute) does not need WAL's concurrency. LOOPRIG_JOURNAL=wal opts in.
 */
export function openStore(file: string, journal?: string): Store {
  // Validate every input BEFORE acquiring the file handle. A throw after
  // `new Database()` that skips `close()` leaks the handle; on Windows that
  // also locks the file and its directory against deletion.
  const mode = parseJournal(journal ?? readEnv(ENV.journal));
  const migrationsFolder = migrationsDir();
  const onDisk = file !== ':memory:';
  const fresh = onDisk && !fs.existsSync(file);
  if (onDisk) {
    // Owner-only where the file system has such a thing: the record holds
    // prompts, commands and their output.
    fs.mkdirSync(path.dirname(file), {recursive: true, mode: OWNER_ONLY_DIR});
    assertNoSandboxOwner(path.dirname(file));
  }
  let sqlite: Database.Database;
  try {
    sqlite = new Database(file, {timeout: 5_000});
  } catch (error) {
    // Nothing was acquired. SQLite's own message does not name the file.
    throw new LooprigError(
      `Could not open the state store at ${file}: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: `Check that the path is a file this user may create and write, or point ${ENV.db} at one.`,
        cause: error,
      }
    );
  }
  let db: Db;
  try {
    sqlite.pragma(`journal_mode = ${JOURNAL_PRAGMA[mode]}`);
    sqlite.pragma('synchronous = FULL');
    sqlite.pragma('foreign_keys = ON');
    // The file may be one a stranger made: a repository can ship a store.
    // With this off, nothing its schema defines (a view, a trigger, a
    // generated column) may call a function or a virtual table that could
    // do harm, whatever the file says.
    sqlite.pragma('trusted_schema = OFF');
    if (fresh) fs.chmodSync(file, OWNER_ONLY_FILE);
    db = drizzle(sqlite, {schema});
    migrate(db, {migrationsFolder});
    assertOwnSchema(sqlite);
  } catch (error) {
    // Everything between open and return is covered by this one guard, so no
    // failure path can leave the handle open.
    sqlite.close();
    // What looprig found wrong itself already says what to do about it.
    if (error instanceof LooprigError) throw error;
    throw new LooprigError(
      `Could not open the state store at ${file}: ${errorChain(error)}`,
      {
        code: 'E_SCHEMA',
        hint: 'If it was written by a newer looprig, upgrade looprig; otherwise point LOOPRIG_DB at a fresh file.',
        cause: error,
      }
    );
  }
  return {
    db,
    file,
    write: <T>(fn: (tx: Tx) => T): T => {
      try {
        return db.transaction(fn, {behavior: 'immediate'});
      } catch (error) {
        throw explainStoreError(error, file);
      }
    },
    close: () => {
      if (sqlite.open) sqlite.close();
    },
  };
}

/**
 * The SQLite result code of an error, wherever it sits: Drizzle wraps some
 * failures and keeps the driver's error as the cause.
 */
function sqliteCode(error: unknown): string {
  let current = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth++) {
    const code = errorCode(current);
    if (code?.startsWith('SQLITE_') === true) return code;
    current = current.cause;
  }
  return '';
}

/**
 * Replaces SQLite's terse messages for the two failures a user can act on —
 * a read-only file and a lock held by another process — with one that names
 * the file and says what to do. Any other error is returned unchanged.
 */
function explainStoreError(error: unknown, file: string): unknown {
  const code = sqliteCode(error);
  if (code.startsWith('SQLITE_READONLY')) {
    return new LooprigError(`The state store at ${file} is read-only.`, {
      code: 'E_STORE',
      hint: 'Make the file and its directory writable by this user, then retry.',
      cause: error,
    });
  }
  if (code.startsWith('SQLITE_BUSY')) {
    return new LooprigError(
      `The state store at ${file} is locked by another process.`,
      {
        code: 'E_STORE',
        hint: 'Another looprig command or server is writing to it. Retry in a moment.',
        cause: error,
      }
    );
  }
  return error;
}

const JOURNAL_PRAGMA: Readonly<Record<JournalMode, string>> = {
  delete: 'DELETE',
  wal: 'WAL',
};

/**
 * The one place a journal mode is validated, whatever its source (argument,
 * config, or LOOPRIG_JOURNAL). Typed as `string` on purpose: a TypeScript
 * union is not a runtime check, and this value arrives from outside.
 */
function parseJournal(raw: string | undefined): JournalMode {
  const value = (raw ?? 'delete').toLowerCase();
  if (value === 'delete' || value === 'wal') return value;
  throw new LooprigError(`"${raw}" is not a journal mode.`, {
    code: 'E_INVALID_INPUT',
    hint: `Use "delete" (default) or "wal" — as the openStore argument or in ${ENV.journal}.`,
  });
}

/**
 * The marker a sandbox runner writes while it owns the store. The schema is
 * the single source of truth: the type below is derived from it, never
 * written by hand.
 */
const sandboxMarkerSchema = z.object({
  /** Host pid of the process that started the sandbox. */
  pid: z.number().int().positive(),
  startedAt: z.string().min(1),
});
export type SandboxMarker = z.infer<typeof sandboxMarkerSchema>;

/**
 * While a sandboxed run owns a bind-mounted store, host processes must not
 * write to it: file locks do not reliably cross the Docker Desktop VM boundary.
 */
function assertNoSandboxOwner(stateDir: string): void {
  if (envFlag(ENV.sandbox)) return;
  const markerPath = path.join(stateDir, SANDBOX_MARKER);
  let raw: string;
  try {
    raw = fs.readFileSync(markerPath, 'utf8');
  } catch {
    // No readable marker: no sandbox owns this store.
    return;
  }
  const marker = parseSandboxMarker(raw);
  if (marker !== null && isAlive(marker.pid)) {
    throw new LooprigError(
      `A sandboxed looprig run (pid ${marker.pid}, started ${marker.startedAt}) owns this state store.`,
      {
        code: 'E_SANDBOX_OWNED',
        hint: 'Wait for it to finish or stop it. Host writes are blocked so SQLite is not corrupted across the container boundary.',
      }
    );
  }
  // Stale (its owner exited) or malformed (its owner crashed mid-write).
  // Either way no live sandbox owns the store, so clear it and carry on.
  fs.rmSync(markerPath, {force: true});
}

/**
 * Claims the store in `stateDir` for a sandbox this process is about to
 * start: writes the marker that makes every other host process refuse to
 * open the store until the returned function is called.
 *
 * The marker is this process's, so if it dies without releasing, the marker
 * is stale and the next open clears it.
 *
 * @param startedAt When the sandbox was started, as `nowIso()` gives it.
 * @returns What releases the claim. Safe to call more than once; it removes
 *     the marker only while it is still this process's.
 * @throws LooprigError `E_SANDBOX_OWNED` if another live sandbox owns the
 *     store, and `E_STORE` if the marker cannot be written.
 */
export function claimStoreForSandbox(
  stateDir: string,
  startedAt: string
): () => void {
  // Refuses a second sandbox, and clears a marker a crashed one left.
  assertNoSandboxOwner(stateDir);
  const markerPath = path.join(stateDir, SANDBOX_MARKER);
  const marker: SandboxMarker = {pid: process.pid, startedAt};
  let created = false;
  try {
    fs.mkdirSync(stateDir, {recursive: true});
    created = true;
    // `wx`: a sandbox started between the check and here keeps its claim.
    fs.writeFileSync(markerPath, JSON.stringify(marker), {flag: 'wx'});
  } catch (error) {
    // Only the marker already being there means another sandbox has it.
    const taken = created && errorCode(error) === 'EEXIST';
    throw new LooprigError(
      `Could not claim the state store in ${stateDir} for a sandbox: ${errorChain(error)}`,
      {
        code: taken ? 'E_SANDBOX_OWNED' : 'E_STORE',
        hint: 'If another sandbox has just started here, wait for it to finish. Otherwise check that this user may write to that directory.',
        cause: error,
      }
    );
  }
  return () => {
    let raw: string;
    try {
      raw = fs.readFileSync(markerPath, 'utf8');
    } catch {
      // Already gone: released before, or cleared as stale.
      return;
    }
    if (parseSandboxMarker(raw)?.pid === process.pid) {
      fs.rmSync(markerPath, {force: true});
    }
  };
}

/**
 * Parses marker file contents. The file is external input — anything can be
 * in it — so it is parsed against the schema, never cast to the type.
 */
function parseSandboxMarker(raw: string): SandboxMarker | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    // Not JSON at all (empty or truncated write): treated as malformed.
    return null;
  }
  const result = sandboxMarkerSchema.safeParse(json);
  return result.success ? result.data : null;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists but belongs to another user.
    // Anything else (ESRCH): there is no such process.
    return errorCode(error) === 'EPERM';
  }
}
