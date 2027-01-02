import Database from 'better-sqlite3';
import {sql} from 'drizzle-orm';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {
  GENESIS_HASH,
  errorChain,
  isLilCaddieError,
  newId,
} from '@lilcaddie/shared';
import {fileLinksCanBeMade, thrownBy} from '@lilcaddie/testing';

import {appendEvent, queryEvents, verifyChain} from './ledger.js';
import {applyMigrations} from './migrations.js';
import {events} from './schema.js';
import {
  SANDBOX_MARKER,
  claimStoreForSandbox,
  openStore,
  type Db,
  type Store,
  type Tx,
} from './store.js';

let dir: string;
let store: Store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-store-'));
  store = openStore(path.join(dir, 'state', 'lilcaddie.db'));
});

afterEach(() => {
  store.close();
  fs.rmSync(dir, {recursive: true, force: true});
});

function append(kind: 'run.started' | 'evidence.added', n: number) {
  return store.write(tx =>
    appendEvent(tx, {kind, actor: 'test', payload: {n}})
  );
}

describe('openStore', () => {
  it('applies every migration, including the hand-written one', () => {
    const tables = store.db
      .all<{name: string}>(
        sql`SELECT name FROM sqlite_master WHERE type IN ('table', 'trigger') ORDER BY name`
      )
      .map(r => r.name);
    for (const expected of [
      'events',
      'cursors',
      'runs',
      'gate_results',
      'decisions',
      'approvals',
      'evidence',
      'break_glass',
      'outputs',
      'memories',
      'work_items',
      'run_sessions',
      'artifacts',
      'activity',
      'indexed_files',
      'code_symbols',
      'code_refs',
      'app_profile',
      'standard_documents',
      'standard_signoffs',
      'memories_fts',
      'events_no_update',
      'events_no_delete',
    ]) {
      expect(tables).toContain(expected);
    }
  });

  it('defaults to DELETE journaling so the store survives a Docker bind mount', () => {
    const [row] = store.db.all<{journal_mode: string}>(
      sql`PRAGMA journal_mode`
    );
    expect(row?.journal_mode).toBe('delete');
  });

  it('is idempotent: reopening an existing store keeps its data', () => {
    append('run.started', 1);
    const file = store.file;
    store.close();
    store = openStore(file);
    expect(verifyChain(store.db)).toMatchObject({ok: true, count: 1});
  });

  /** The times at which the migrations here were recorded, oldest first. */
  function migrationTimes(): readonly number[] {
    return store.db
      .all<{at: number}>(
        sql`SELECT created_at AS at FROM __drizzle_migrations ORDER BY created_at`
      )
      .map(row => row.at);
  }

  /** Records the migration of one time as applied at another, as a branch that numbered it otherwise did. */
  function recordAsAppliedAt(from: number, to: number): void {
    store.db.run(
      sql`UPDATE __drizzle_migrations SET created_at = ${to} WHERE created_at = ${from}`
    );
  }

  it('opens a store that applied the newest migration under an earlier number, and does not apply it again', () => {
    append('run.started', 1);
    const [before = 0, newest = 0] = migrationTimes().slice(-2);
    recordAsAppliedAt(newest, before - 1);
    const file = store.file;
    store.close();

    store = openStore(file);

    expect(verifyChain(store.db)).toMatchObject({ok: true, count: 1});
    expect(migrationTimes().at(-1)).toBe(newest);
  });

  /** Everything the store's schema holds, each with the statement that makes it: a migration may add a column alone. */
  const SCHEMA =
    "SELECT name || ': ' || coalesce(sql, '') AS made FROM sqlite_master ORDER BY name";

  function schemaHeld(): readonly string[] {
    return store.db.all<{made: string}>(sql.raw(SCHEMA)).map(row => row.made);
  }

  /** A copy of the migrations as they stood before the newest was written. */
  function migrationsBeforeNewest(): string {
    const folder = path.join(dir, 'migrations');
    fs.cpSync(new URL('../../drizzle', import.meta.url), folder, {
      recursive: true,
    });
    const file = path.join(folder, 'meta', '_journal.json');
    const journal = z
      .looseObject({entries: z.array(z.looseObject({when: z.number()}))})
      .parse(JSON.parse(fs.readFileSync(file, 'utf8')));
    fs.writeFileSync(
      file,
      JSON.stringify({...journal, entries: journal.entries.slice(0, -1)})
    );
    return folder;
  }

  it('applies a new migration that comes after one the store applied under an earlier number', () => {
    const [before = 0, renumbered = 0, newest = 0] = migrationTimes().slice(-3);
    const whole = schemaHeld();
    store.close();
    const file = path.join(dir, 'older.db');
    const older = new Database(file);
    try {
      applyMigrations(older, migrationsBeforeNewest());
      const moved = older
        .prepare(
          'UPDATE __drizzle_migrations SET created_at = ? WHERE created_at = ?'
        )
        .run(before - 1, renumbered);
      expect(moved.changes).toBe(1);
      expect(older.prepare(SCHEMA).pluck().all()).not.toEqual(whole);
    } finally {
      older.close();
    }

    store = openStore(file);

    expect(schemaHeld()).toEqual(whole);
    expect(migrationTimes().slice(-2)).toEqual([renumbered, newest]);
  });

  it('rejects an unknown journal mode from either source, before opening the file', () => {
    const viaArgument = path.join(dir, 'arg.db');
    const error = thrownBy(() => openStore(viaArgument, 'bogus'));
    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(errorChain(error)).toMatch(/"bogus" is not a journal mode/);
    expect(fs.existsSync(viaArgument)).toBe(false);

    const viaEnv = path.join(dir, 'env.db');
    process.env['LILCADDIE_JOURNAL'] = 'bogus';
    try {
      expect(
        isLilCaddieError(
          thrownBy(() => openStore(viaEnv)),
          'E_INVALID_INPUT'
        )
      ).toBe(true);
    } finally {
      delete process.env['LILCADDIE_JOURNAL'];
    }
    expect(fs.existsSync(viaEnv)).toBe(false);
  });

  it('accepts wal explicitly and case-insensitively', () => {
    const wal = openStore(path.join(dir, 'wal.db'), 'WAL');
    try {
      const [row] = wal.db.all<{journal_mode: string}>(
        sql`PRAGMA journal_mode`
      );
      expect(row?.journal_mode).toBe('wal');
    } finally {
      wal.close();
    }
  });

  it('releases the file handle when setup fails after the open', () => {
    const corrupt = path.join(dir, 'corrupt.db');
    fs.writeFileSync(corrupt, 'this is not a sqlite database, just text\n');
    const error = thrownBy(() => openStore(corrupt));
    expect(isLilCaddieError(error, 'E_SCHEMA')).toBe(true);
    expect(errorChain(error)).toMatch(/not a database/i);
    expect(() => {
      fs.unlinkSync(corrupt);
    }).not.toThrow();
    expect(fs.existsSync(corrupt)).toBe(false);
  });

  it('refuses a store whose ledger guard was dropped, or that holds a trigger of someone else’s', () => {
    const cases: ReadonlyArray<readonly [string, RegExp]> = [
      ['DROP TRIGGER events_no_update', /lacks "events_no_update"/],
      [
        `CREATE TRIGGER quietly AFTER INSERT ON evidence BEGIN
           UPDATE runs SET status = 'completed'; END`,
        /holds trigger "quietly", which lilcaddie did not make/,
      ],
      ['CREATE VIEW peek AS SELECT * FROM events', /holds view "peek"/],
    ];
    for (const [statement, problem] of cases) {
      const file = path.join(dir, `tampered-${cases.length}`, 'lilcaddie.db');
      const made = openStore(file);
      made.db.run(sql.raw(statement));
      made.close();
      const error = thrownBy(() => openStore(file));
      expect(isLilCaddieError(error, 'E_SCHEMA'), statement).toBe(true);
      expect(errorChain(error)).toMatch(problem);
      fs.rmSync(path.dirname(file), {recursive: true});
    }
  });

  it('does not let a store’s own schema call out: trusted_schema is off', () => {
    const [row] = store.db.all<{trusted_schema: number}>(
      sql`PRAGMA trusted_schema`
    );
    expect(row?.trusted_schema).toBe(0);
  });
});

describe('ledger', () => {
  it('chains each event to the previous one, starting from genesis', () => {
    const a = append('run.started', 1);
    const b = append('evidence.added', 2);
    expect(a.seq).toBe(1);
    expect(a.prevHash).toBe(GENESIS_HASH);
    expect(b.seq).toBe(2);
    expect(b.prevHash).toBe(a.hash);
    expect(verifyChain(store.db)).toEqual({ok: true, count: 2, head: b.hash});
  });

  it('is append-only: the database itself refuses UPDATE and DELETE', () => {
    const original = append('run.started', 1);
    const update = thrownBy(() =>
      store.db.run(sql`UPDATE events SET actor = 'mallory' WHERE seq = 1`)
    );
    expect(errorChain(update)).toMatch(/append-only: events cannot be updated/);
    const del = thrownBy(() =>
      store.db.run(sql`DELETE FROM events WHERE seq = 1`)
    );
    expect(errorChain(del)).toMatch(/append-only: events cannot be deleted/);
    const rows = store.db.select().from(events).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.actor).toBe('test');
    expect(rows[0]?.hash).toBe(original.hash);
  });

  it('detects tampering even when the triggers are bypassed', () => {
    append('run.started', 1);
    append('evidence.added', 2);
    append('evidence.added', 3);
    store.db.run(sql`DROP TRIGGER events_no_update`);
    store.db.run(sql`UPDATE events SET payload = '{"n":999}' WHERE seq = 2`);
    expect(verifyChain(store.db)).toEqual({
      ok: false,
      count: 2,
      brokenAt: 2,
      problem: 'content does not match its hash (edited after write)',
    });
  });

  it('detects a payload stored other than as it was written, though it parses to the same value', () => {
    append('run.started', 1);
    append('evidence.added', 2);
    store.db.run(sql`DROP TRIGGER events_no_update`);
    store.db.run(
      sql`UPDATE events SET payload = '{"n":999,"n":2}' WHERE seq = 2`
    );
    expect(verifyChain(store.db)).toMatchObject({
      ok: false,
      brokenAt: 2,
      problem:
        'its payload is not stored as lilcaddie writes it (edited after write)',
    });
    store.db.run(sql`UPDATE events SET payload = 'not json' WHERE seq = 2`);
    expect(verifyChain(store.db)).toMatchObject({ok: false, brokenAt: 2});
  });

  it('detects a deleted event as a sequence gap', () => {
    append('run.started', 1);
    append('evidence.added', 2);
    append('evidence.added', 3);
    store.db.run(sql`DROP TRIGGER events_no_delete`);
    store.db.run(sql`DELETE FROM events WHERE seq = 2`);
    const verdict = verifyChain(store.db);
    expect(verdict.ok).toBe(false);
    expect(verdict).toMatchObject({brokenAt: 3});
  });

  it('treats a repeated idempotency key as a no-op', () => {
    const runId = newId('run');
    const first = store.write(tx =>
      appendEvent(tx, {
        runId,
        kind: 'run.started',
        actor: 'test',
        payload: {n: 1},
        idemKey: 'start:1',
      })
    );
    const replay = store.write(tx =>
      appendEvent(tx, {
        runId,
        kind: 'run.started',
        actor: 'test',
        payload: {n: 2},
        idemKey: 'start:1',
      })
    );
    expect(replay.seq).toBe(first.seq);
    expect(replay.hash).toBe(first.hash);
    expect(replay.payload).toEqual({n: 1});
    expect(verifyChain(store.db)).toMatchObject({ok: true, count: 1});
  });

  it('cannot be appended to outside a transaction (checked by the compiler)', () => {
    type DbIsNotTx = Db extends Tx ? false : true;
    const dbIsNotTx: DbIsNotTx = true;
    expect(dbIsNotTx).toBe(true);
  });

  it('rolls the whole transaction back when the callback throws', () => {
    append('run.started', 1);
    expect(() =>
      store.write(tx => {
        appendEvent(tx, {
          kind: 'evidence.added',
          actor: 'test',
          payload: {n: 2},
        });
        throw new Error('boom');
      })
    ).toThrow('boom');
    expect(verifyChain(store.db)).toMatchObject({ok: true, count: 1});
  });

  it('pages forward with a seq cursor and filters by kind prefix and text', () => {
    append('run.started', 1);
    append('evidence.added', 2);
    append('evidence.added', 3);
    const first = queryEvents(store.db, {limit: 2});
    expect(first.events.map(e => e.seq)).toEqual([1, 2]);
    const second = queryEvents(store.db, {after: first.next, limit: 2});
    expect(second.events.map(e => e.seq)).toEqual([3]);
    expect(queryEvents(store.db, {kind: 'evidence.*'}).events).toHaveLength(2);
    expect(queryEvents(store.db, {kind: 'run.started'}).events).toHaveLength(1);
    expect(queryEvents(store.db, {text: '"n":3'}).events).toHaveLength(1);
    expect(queryEvents(store.db, {after: 99}).next).toBe(99);
  });
});

describe('sandbox exclusivity', () => {
  it('blocks host opens while a live sandbox owns the store', () => {
    const stateDir = path.dirname(store.file);
    fs.writeFileSync(
      path.join(stateDir, SANDBOX_MARKER),
      JSON.stringify({pid: process.pid, startedAt: '2026-11-27T00:00:00Z'})
    );
    const caught = thrownBy(() => {
      openStore(store.file).close();
    });
    expect(isLilCaddieError(caught, 'E_SANDBOX_OWNED')).toBe(true);
  });

  it.each([
    ['JSON null', 'null'],
    ['an empty object', '{}'],
    ['an empty file', ''],
    ['a truncated write', '{"pid": 12'],
    ['a pid of the wrong type', '{"pid":"12","startedAt":"x"}'],
    ['a negative pid', '{"pid":-1,"startedAt":"x"}'],
    ['a JSON array', '[1,2,3]'],
  ])(
    'treats a malformed marker (%s) as stale instead of crashing',
    (_, body) => {
      const marker = path.join(path.dirname(store.file), SANDBOX_MARKER);
      fs.writeFileSync(marker, body);
      const longAgo = new Date('2026-01-01T00:00:00Z');
      fs.utimesSync(marker, longAgo, longAgo);
      const reopened = thrownBy(() => {
        openStore(store.file).close();
      });
      expect(reopened).toBeUndefined();
      expect(fs.existsSync(marker)).toBe(false);
    }
  );

  it('leaves a marker a sandbox is still writing, and refuses the host', () => {
    const marker = path.join(path.dirname(store.file), SANDBOX_MARKER);
    fs.writeFileSync(marker, '');
    const caught = thrownBy(() => {
      openStore(store.file).close();
    });
    expect(isLilCaddieError(caught, 'E_SANDBOX_OWNED')).toBe(true);
    expect(fs.existsSync(marker)).toBe(true);
  });

  it('claims the store for a sandbox, and gives it back', () => {
    const stateDir = path.dirname(store.file);
    const marker = path.join(stateDir, SANDBOX_MARKER);
    const release = claimStoreForSandbox(stateDir, '2026-11-29T00:00:00Z');
    expect(JSON.parse(fs.readFileSync(marker, 'utf8'))).toEqual({
      pid: process.pid,
      startedAt: '2026-11-29T00:00:00Z',
    });
    const opened = thrownBy(() => {
      openStore(store.file).close();
    });
    expect(isLilCaddieError(opened, 'E_SANDBOX_OWNED')).toBe(true);
    const second = thrownBy(() => claimStoreForSandbox(stateDir, 'later'));
    expect(isLilCaddieError(second, 'E_SANDBOX_OWNED')).toBe(true);
    expect(fs.existsSync(marker)).toBe(true);
    release();
    expect(fs.existsSync(marker)).toBe(false);
    openStore(store.file).close();
  });

  it('releases only its own claim, and may be released twice', () => {
    const stateDir = path.dirname(store.file);
    const marker = path.join(stateDir, SANDBOX_MARKER);
    const release = claimStoreForSandbox(stateDir, '2026-11-29T00:00:00Z');
    release();
    release();
    const theirs = JSON.stringify({pid: 2 ** 30, startedAt: 'x'});
    fs.writeFileSync(marker, theirs);
    release();
    expect(fs.readFileSync(marker, 'utf8')).toBe(theirs);
  });

  it('says why when the marker cannot be written', () => {
    const blocked = path.join(path.dirname(store.file), 'not-a-directory');
    fs.writeFileSync(blocked, '');
    const caught = thrownBy(() => claimStoreForSandbox(blocked, 'now'));
    expect(isLilCaddieError(caught, 'E_STORE')).toBe(true);
  });

  it('clears a stale marker left by a crashed sandbox and opens normally', () => {
    const stateDir = path.dirname(store.file);
    const marker = path.join(stateDir, SANDBOX_MARKER);
    fs.writeFileSync(
      marker,
      JSON.stringify({pid: 2 ** 30, startedAt: '2026-11-27T00:00:00Z'})
    );
    const reopened = openStore(store.file);
    reopened.close();
    expect(fs.existsSync(marker)).toBe(false);
  });
});

describe('the marker of a sandbox', () => {
  const MAX_MARKER_BYTES = 65_536;
  const LIVE = {pid: process.pid, startedAt: '2026-11-27T00:00:00Z'};
  const markerFile = (): string =>
    path.join(path.dirname(store.file), SANDBOX_MARKER);

  it('is read up to 64 KB, and keeps the host out', () => {
    // Arrange
    const text = JSON.stringify(LIVE).padEnd(MAX_MARKER_BYTES);
    fs.writeFileSync(markerFile(), text);

    // Act
    const caught = thrownBy(() => {
      openStore(store.file).close();
    });

    // Assert
    expect(isLilCaddieError(caught, 'E_SANDBOX_OWNED')).toBe(true);
    expect(fs.readFileSync(markerFile(), 'utf8')).toBe(text);
  });

  it('counts as none where it is larger than 64 KB', () => {
    // Arrange
    fs.writeFileSync(
      markerFile(),
      JSON.stringify(LIVE).padEnd(MAX_MARKER_BYTES + 1)
    );

    // Act
    const caught = thrownBy(() => {
      openStore(store.file).close();
    });

    // Assert
    expect(caught).toBeUndefined();
  });

  it('counts as none where a folder stands in its place', () => {
    // Arrange
    fs.mkdirSync(markerFile());

    // Act
    const caught = thrownBy(() => {
      openStore(store.file).close();
    });

    // Assert
    expect(caught).toBeUndefined();
  });

  it.runIf(fileLinksCanBeMade())('counts as none where it is a link', () => {
    // Arrange
    const elsewhere = path.join(dir, 'elsewhere.json');
    fs.writeFileSync(elsewhere, JSON.stringify(LIVE));
    fs.symlinkSync(elsewhere, markerFile(), 'file');

    // Act
    const caught = thrownBy(() => {
      openStore(store.file).close();
    });

    // Assert
    expect(caught).toBeUndefined();
    expect(fs.readFileSync(elsewhere, 'utf8')).toBe(JSON.stringify(LIVE));
  });
});
