import {sql} from 'drizzle-orm';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {GENESIS_HASH, errorChain, isLooprigError, newId} from '@looprig/shared';
import {thrownBy} from '@looprig/testing';

import {appendEvent, queryEvents, verifyChain} from './ledger.js';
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-store-'));
  store = openStore(path.join(dir, 'state', 'looprig.db'));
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
      'artifacts',
      'activity',
      'indexed_files',
      'code_symbols',
      'code_refs',
      'app_profile',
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

  it('rejects an unknown journal mode from either source, before opening the file', () => {
    const viaArgument = path.join(dir, 'arg.db');
    const error = thrownBy(() => openStore(viaArgument, 'bogus'));
    expect(isLooprigError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(errorChain(error)).toMatch(/"bogus" is not a journal mode/);
    // Validation runs before the handle is acquired: nothing was created,
    // so there is nothing to leak.
    expect(fs.existsSync(viaArgument)).toBe(false);

    const viaEnv = path.join(dir, 'env.db');
    process.env['LOOPRIG_JOURNAL'] = 'bogus';
    try {
      expect(
        isLooprigError(
          thrownBy(() => openStore(viaEnv)),
          'E_INVALID_INPUT'
        )
      ).toBe(true);
    } finally {
      delete process.env['LOOPRIG_JOURNAL'];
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
    // Regression: a failure between `new Database()` and return used to leak
    // the handle. A file that is not a SQLite database fails at the first
    // pragma, i.e. after the open.
    const corrupt = path.join(dir, 'corrupt.db');
    fs.writeFileSync(corrupt, 'this is not a sqlite database, just text\n');
    const error = thrownBy(() => openStore(corrupt));
    expect(isLooprigError(error, 'E_SCHEMA')).toBe(true);
    // The real SQLite reason is surfaced, not hidden behind the wrapper.
    expect(errorChain(error)).toMatch(/not a database/i);
    // On Windows, unlinking a file with an open handle throws. Succeeding
    // here proves the handle was closed on the failure path.
    expect(() => {
      fs.unlinkSync(corrupt);
    }).not.toThrow();
    expect(fs.existsSync(corrupt)).toBe(false);
  });

  it('refuses a store whose ledger guard was dropped, or that holds a trigger of someone else’s', () => {
    // A store is a file: it can come with a cloned repository, or be
    // changed by anything that runs as this user.
    const cases: ReadonlyArray<readonly [string, RegExp]> = [
      ['DROP TRIGGER events_no_update', /lacks "events_no_update"/],
      [
        // What would rewrite an approval from inside looprig's own write.
        `CREATE TRIGGER quietly AFTER INSERT ON evidence BEGIN
           UPDATE runs SET status = 'completed'; END`,
        /holds trigger "quietly", which looprig did not make/,
      ],
      ['CREATE VIEW peek AS SELECT * FROM events', /holds view "peek"/],
    ];
    for (const [statement, problem] of cases) {
      const file = path.join(dir, `tampered-${cases.length}`, 'looprig.db');
      const made = openStore(file);
      made.db.run(sql.raw(statement));
      made.close();
      const error = thrownBy(() => openStore(file));
      expect(isLooprigError(error, 'E_SCHEMA'), statement).toBe(true);
      expect(errorChain(error)).toMatch(problem);
      // The handle was released: the file can be moved aside, as it says.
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
    // Drizzle wraps driver errors; the trigger's reason is in the cause chain.
    // Asserting on the chain proves it was the trigger that refused, and not
    // some unrelated failure such as a syntax error.
    const update = thrownBy(() =>
      store.db.run(sql`UPDATE events SET actor = 'mallory' WHERE seq = 1`)
    );
    expect(errorChain(update)).toMatch(/append-only: events cannot be updated/);
    const del = thrownBy(() =>
      store.db.run(sql`DELETE FROM events WHERE seq = 1`)
    );
    expect(errorChain(del)).toMatch(/append-only: events cannot be deleted/);
    // And the row is genuinely untouched.
    const rows = store.db.select().from(events).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.actor).toBe('test');
    expect(rows[0]?.hash).toBe(original.hash);
  });

  it('detects tampering even when the triggers are bypassed', () => {
    append('run.started', 1);
    append('evidence.added', 2);
    append('evidence.added', 3);
    // Model someone editing the file directly: remove the guard, then rewrite history.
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
    // A key given twice. Parsed here, the last one wins and the hash still
    // fits; a reader that takes the first (`json_extract` does) sees 999.
    store.db.run(
      sql`UPDATE events SET payload = '{"n":999,"n":2}' WHERE seq = 2`
    );
    expect(verifyChain(store.db)).toMatchObject({
      ok: false,
      brokenAt: 2,
      problem:
        'its payload is not stored as looprig writes it (edited after write)',
    });
    // And one that is not JSON is a broken link, not a crash.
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
    // ENGINEERING.md D8 relies on appendEvent taking a Tx that a Db cannot
    // stand in for. This is a type-level assertion: if Db ever became
    // assignable to Tx, DbIsNotTx would be `false`, the assignment below would
    // not compile, and `pnpm typecheck` would fail.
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
    // An empty page returns the caller's own cursor, so polling never rewinds.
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
    expect(isLooprigError(caught, 'E_SANDBOX_OWNED')).toBe(true);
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
      // Regression: the marker used to be cast with `as` rather than parsed, so
      // `null` in the file threw a raw TypeError and the store could not open.
      const marker = path.join(path.dirname(store.file), SANDBOX_MARKER);
      fs.writeFileSync(marker, body);
      const reopened = thrownBy(() => {
        openStore(store.file).close();
      });
      expect(reopened).toBeUndefined();
      expect(fs.existsSync(marker)).toBe(false);
    }
  );

  it('claims the store for a sandbox, and gives it back', () => {
    const stateDir = path.dirname(store.file);
    const marker = path.join(stateDir, SANDBOX_MARKER);
    const release = claimStoreForSandbox(stateDir, '2026-11-29T00:00:00Z');
    expect(JSON.parse(fs.readFileSync(marker, 'utf8'))).toEqual({
      pid: process.pid,
      startedAt: '2026-11-29T00:00:00Z',
    });
    // The host is kept out, and so is a second sandbox.
    const opened = thrownBy(() => {
      openStore(store.file).close();
    });
    expect(isLooprigError(opened, 'E_SANDBOX_OWNED')).toBe(true);
    const second = thrownBy(() => claimStoreForSandbox(stateDir, 'later'));
    expect(isLooprigError(second, 'E_SANDBOX_OWNED')).toBe(true);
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
    // Another sandbox's marker is not this claim's to remove.
    const theirs = JSON.stringify({pid: 2 ** 30, startedAt: 'x'});
    fs.writeFileSync(marker, theirs);
    release();
    expect(fs.readFileSync(marker, 'utf8')).toBe(theirs);
  });

  it('says why when the marker cannot be written', () => {
    // A file where the state directory should be.
    const blocked = path.join(path.dirname(store.file), 'not-a-directory');
    fs.writeFileSync(blocked, '');
    const caught = thrownBy(() => claimStoreForSandbox(blocked, 'now'));
    expect(isLooprigError(caught, 'E_STORE')).toBe(true);
  });

  it('clears a stale marker left by a crashed sandbox and opens normally', () => {
    const stateDir = path.dirname(store.file);
    const marker = path.join(stateDir, SANDBOX_MARKER);
    // A pid far above any real process id: guaranteed not running.
    fs.writeFileSync(
      marker,
      JSON.stringify({pid: 2 ** 30, startedAt: '2026-11-27T00:00:00Z'})
    );
    const reopened = openStore(store.file);
    reopened.close();
    expect(fs.existsSync(marker)).toBe(false);
  });
});
