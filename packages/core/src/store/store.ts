import Database from 'better-sqlite3';
import {drizzle, type BetterSQLite3Database} from 'drizzle-orm/better-sqlite3';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {z} from 'zod';

import {
  ENV,
  LilCaddieError,
  inSandbox,
  errorChain,
  errorCode,
  nowIso,
  readEnv,
  readSmallFile,
} from '@lilcaddie/shared';

import {applyMigrations} from './migrations.js';
import * as schema from './schema.js';

export type Db = BetterSQLite3Database<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type Conn = Db | Tx;

export interface Store {
  readonly db: Db;
  readonly file: string;
  write<T>(fn: (tx: Tx) => T): T;
  close(): void;
}

export type JournalMode = 'delete' | 'wal';

const MIGRATION_LOCATIONS = ['../../drizzle', './drizzle'] as const;

function migrationsDir(): string {
  const candidates = MIGRATION_LOCATIONS.map(location =>
    fileURLToPath(new URL(location, import.meta.url))
  );
  const found = candidates.find(candidate =>
    fs.existsSync(path.join(candidate, 'meta', '_journal.json'))
  );
  if (found === undefined) {
    throw new LilCaddieError(
      `lilcaddie's own migrations are missing (looked in ${candidates.join(' and ')}).`,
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

export const STORE_TRIGGERS: readonly string[] = [
  'events_no_delete',
  'events_no_update',
];

const schemaObjectSchema = z.array(
  z.object({type: z.string(), name: z.string()})
);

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
      : `it holds ${foreign.join(', ')}, which lilcaddie did not make`,
  ].filter(problem => problem !== '');
  throw new LilCaddieError(
    `This store is not as lilcaddie makes one: ${problems.join('; and ')}.`,
    {
      code: 'E_SCHEMA',
      hint: 'It was changed outside lilcaddie, or came from somewhere else (a store shipped inside a repository is not to be trusted). Do not use it: move it aside and let lilcaddie start a new one, and tell the user.',
    }
  );
}

export function openStore(file: string, journal?: string): Store {
  const mode = parseJournal(journal ?? readEnv(ENV.journal));
  const migrationsFolder = migrationsDir();
  const onDisk = file !== ':memory:';
  const fresh = onDisk && !fs.existsSync(file);
  if (onDisk) {
    fs.mkdirSync(path.dirname(file), {recursive: true, mode: OWNER_ONLY_DIR});
    assertNoSandboxOwner(path.dirname(file));
  }
  let sqlite: Database.Database;
  try {
    sqlite = new Database(file, {timeout: 5_000});
  } catch (error) {
    throw new LilCaddieError(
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
    sqlite.pragma('trusted_schema = OFF');
    if (fresh) fs.chmodSync(file, OWNER_ONLY_FILE);
    db = drizzle(sqlite, {schema});
    applyMigrations(sqlite, migrationsFolder);
    assertOwnSchema(sqlite);
  } catch (error) {
    sqlite.close();
    if (error instanceof LilCaddieError) throw error;
    throw new LilCaddieError(
      `Could not open the state store at ${file}: ${errorChain(error)}`,
      {
        code: 'E_SCHEMA',
        hint: 'If it was written by a newer lilcaddie, upgrade lilcaddie; otherwise point LILCADDIE_DB at a fresh file.',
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

function sqliteCode(error: unknown): string {
  let current = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth++) {
    const code = errorCode(current);
    if (code?.startsWith('SQLITE_') === true) return code;
    current = current.cause;
  }
  return '';
}

function explainStoreError(error: unknown, file: string): unknown {
  const code = sqliteCode(error);
  if (code.startsWith('SQLITE_READONLY')) {
    return new LilCaddieError(`The state store at ${file} is read-only.`, {
      code: 'E_STORE',
      hint: 'Make the file and its directory writable by this user, then retry.',
      cause: error,
    });
  }
  if (code.startsWith('SQLITE_BUSY')) {
    return new LilCaddieError(
      `The state store at ${file} is locked by another process.`,
      {
        code: 'E_STORE',
        hint: 'Another lilcaddie command or server is writing to it. Retry in a moment.',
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

function parseJournal(raw: string | undefined): JournalMode {
  const value = (raw ?? 'delete').toLowerCase();
  if (value === 'delete' || value === 'wal') return value;
  throw new LilCaddieError(`"${raw}" is not a journal mode.`, {
    code: 'E_INVALID_INPUT',
    hint: `Use "delete" (default) or "wal" — as the openStore argument or in ${ENV.journal}.`,
  });
}

const sandboxMarkerSchema = z.object({
  pid: z.number().int().positive(),
  startedAt: z.string().min(1),
});
export type SandboxMarker = z.infer<typeof sandboxMarkerSchema>;

const MAX_MARKER_BYTES = 64 * 1024;

function assertNoSandboxOwner(stateDir: string): void {
  if (inSandbox()) return;
  const markerPath = path.join(stateDir, SANDBOX_MARKER);
  const raw = readSmallFile(markerPath, MAX_MARKER_BYTES);
  if (raw === null) return;
  const marker = parseSandboxMarker(raw);
  if (marker === null && beingWritten(markerPath)) {
    throw new LilCaddieError(
      'A sandboxed lilcaddie run is claiming this state store.',
      {
        code: 'E_SANDBOX_OWNED',
        hint: 'Retry in a moment: its marker is still being written.',
      }
    );
  }
  if (marker !== null && isAlive(marker.pid)) {
    throw new LilCaddieError(
      `A sandboxed lilcaddie run (pid ${marker.pid}, started ${marker.startedAt}) owns this state store.`,
      {
        code: 'E_SANDBOX_OWNED',
        hint: 'Wait for it to finish or stop it. Host writes are blocked so SQLite is not corrupted across the container boundary.',
      }
    );
  }
  fs.rmSync(markerPath, {force: true});
}

export function claimStoreForSandbox(
  stateDir: string,
  startedAt: string
): () => void {
  assertNoSandboxOwner(stateDir);
  const markerPath = path.join(stateDir, SANDBOX_MARKER);
  const marker: SandboxMarker = {pid: process.pid, startedAt};
  let created = false;
  try {
    fs.mkdirSync(stateDir, {recursive: true});
    created = true;
    fs.writeFileSync(markerPath, JSON.stringify(marker), {flag: 'wx'});
  } catch (error) {
    const taken = created && errorCode(error) === 'EEXIST';
    throw new LilCaddieError(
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
      return;
    }
    if (parseSandboxMarker(raw)?.pid === process.pid) {
      fs.rmSync(markerPath, {force: true});
    }
  };
}

const MARKER_WRITE_MS = 5_000;

/** Whether a marker that cannot be read is new enough to be one a sandbox is still writing, not one left broken. */
function beingWritten(markerPath: string): boolean {
  try {
    const age = Date.parse(nowIso()) - fs.statSync(markerPath).mtimeMs;
    return Math.abs(age) < MARKER_WRITE_MS;
  } catch {
    return false;
  }
}

function parseSandboxMarker(raw: string): SandboxMarker | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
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
    return errorCode(error) === 'EPERM';
  }
}
