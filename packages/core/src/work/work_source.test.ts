import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import Database from 'better-sqlite3';
import {sql} from 'drizzle-orm';
import {drizzle} from 'drizzle-orm/better-sqlite3';
import {migrate} from 'drizzle-orm/better-sqlite3/migrator';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {errorChain, isLilCaddieError, newId} from '@lilcaddie/shared';
import {allowLongTests, clearLilCaddieEnv} from '@lilcaddie/testing';

import {Engine} from '../engine/engine.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import {EVENT_KINDS, appendEvent, queryEvents} from '../store/ledger.js';
import {WORK_SOURCES, workItems} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {
  MAX_EXTERNAL_CHARS,
  WORK_SYNC_FINDINGS,
  addWork,
  fromIssue,
  listWork,
  workAddedSchema,
  workInputSchema,
  workSyncedSchema,
} from './work.js';

allowLongTests();

const HASH = 'a'.repeat(64);
const ISSUE = 'acme/app#12';
const SOURCE_CHECK =
  'Every piece of work has the source its ledger event gave it.';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-work-source-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function engineAs(actor: string): Engine {
  const loop = parseLoop({name: 'work', phases: [{id: 'do'}]}, 'test');
  return new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[loop.name, loop]]),
    actor,
  });
}

function refusal(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

const codeOf = (error: unknown): string | undefined =>
  isLilCaddieError(error) ? error.code : undefined;

const added = (): unknown[] =>
  queryEvents(store.db, {kind: 'work.added', limit: 200}).events.map(
    event => event.payload
  );

const rows = (): number =>
  store.db.get<{n: number}>(sql`SELECT count(*) AS n FROM work_items`).n;

describe('where a piece of work came from', () => {
  it('records a piece a person files as local, naming no issue (AC-1)', () => {
    // Arrange
    const engine = engineAs('cli:chris');

    // Act
    const item = engine.addWork({goal: 'Add CSV export'});

    // Assert
    expect(item).toMatchObject({
      status: 'open',
      source: 'local',
      external: null,
    });
    expect(added()).toEqual([
      {
        id: item.id,
        goal: 'Add CSV export',
        loop: null,
        dependsOn: [],
        status: 'open',
        source: 'local',
        external: null,
        seenHash: null,
      },
    ]);
  });

  it('records a piece an agent proposes as local, naming no issue (AC-2)', () => {
    // Arrange
    const engine = engineAs('mcp:claude');

    // Act
    const item = engine.addWork({goal: 'Tidy the logs'});

    // Assert
    expect(item).toMatchObject({
      status: 'proposed',
      source: 'local',
      external: null,
    });
    expect(added()).toMatchObject([
      {source: 'local', external: null, seenHash: null},
    ]);
  });

  it('keeps the issue name and the seen hash with a linked piece, as proposed (AC-5)', () => {
    // Arrange
    const engine = engineAs('cli:chris');

    // Act
    const item = engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: ISSUE, seenHash: HASH}
    );

    // Assert
    expect(item).toMatchObject({
      goal: 'Fix the login form',
      status: 'proposed',
      source: 'github',
      external: ISSUE,
    });
    expect(
      store.db.all<{source: string; external: string; seen_hash: string}>(
        sql`SELECT source, external, seen_hash FROM work_items`
      )
    ).toEqual([{source: 'github', external: ISSUE, seen_hash: HASH}]);
    expect(engine.listWork()).toMatchObject([
      {id: item.id, source: 'github', external: ISSUE},
    ]);
  });

  it('writes the source, the issue name and the seen hash in the record of a linked piece being added (AC-6)', () => {
    // Arrange
    const engine = engineAs('cli:chris');

    // Act
    const item = engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: ISSUE, seenHash: HASH}
    );

    // Assert
    expect(added()).toEqual([
      {
        id: item.id,
        goal: 'Fix the login form',
        loop: null,
        dependsOn: [],
        status: 'proposed',
        source: 'github',
        external: ISSUE,
        seenHash: HASH,
      },
    ]);
  });

  it('refuses a second piece for an issue another piece names, naming that piece, with nothing written (AC-7)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    const first = engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: ISSUE, seenHash: HASH}
    );

    // Act
    const error = refusal(() =>
      engine.addLinkedWork(
        {goal: 'Fix the login form, again'},
        {source: 'github', external: ISSUE, seenHash: 'b'.repeat(64)}
      )
    );

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(isLilCaddieError(error) ? error.message : '').toContain(first.id);
    expect(isLilCaddieError(error) ? error.message : '').toContain(ISSUE);
    expect(added()).toHaveLength(1);
    expect(rows()).toBe(1);
  });

  it('keeps one piece for an issue when a second row is written past the check (AC-8)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: ISSUE, seenHash: HASH}
    );

    // Act
    const error = refusal(() =>
      store.db.run(
        sql`INSERT INTO work_items
              (id, goal, depends_on, status, added_by, source, external, seen_hash, event_seq, created_at, updated_at)
            VALUES
              ('w_second', 'Again', '[]', 'proposed', 'test', 'github', ${ISSUE}, ${HASH}, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
      )
    );

    // Assert
    expect(errorChain(error)).toMatch(/UNIQUE constraint failed/);
    expect(
      store.db.get<{n: number}>(
        sql`SELECT count(*) AS n FROM work_items WHERE external = ${ISSUE}`
      ).n
    ).toBe(1);
  });

  it('lets any number of local pieces name no issue (AC-8)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    engine.addWork({goal: 'One'});

    // Act
    engine.addWork({goal: 'Two'});

    // Assert
    expect(engine.listWork().map(item => [item.goal, item.external])).toEqual([
      ['One', null],
      ['Two', null],
    ]);
  });

  it('refuses a source that is neither local nor github, with nothing written (AC-9)', () => {
    // Arrange
    const engine = engineAs('cli:chris');

    // Act
    const error = refusal(() =>
      engine.addLinkedWork({goal: 'Fix the login form'}, {
        source: 'gitlab',
        external: ISSUE,
        seenHash: HASH,
      } as never)
    );

    // Assert
    expect(WORK_SOURCES).toEqual(['local', 'github']);
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(added()).toEqual([]);
    expect(rows()).toBe(0);
  });

  it('refuses the source github with no issue name, with nothing written (AC-10)', () => {
    // Arrange
    const engine = engineAs('cli:chris');

    // Act
    const error = refusal(() =>
      engine.addLinkedWork({goal: 'Fix the login form'}, {
        source: 'github',
        seenHash: HASH,
      } as never)
    );

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(added()).toEqual([]);
    expect(rows()).toBe(0);
  });

  it('refuses the source github with no seen hash, with nothing written (AC-11)', () => {
    // Arrange
    const engine = engineAs('cli:chris');

    // Act
    const error = refusal(() =>
      engine.addLinkedWork({goal: 'Fix the login form'}, {
        source: 'github',
        external: ISSUE,
      } as never)
    );

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(added()).toEqual([]);
    expect(rows()).toBe(0);
  });

  it('refuses the source local with an issue name and a seen hash, with nothing written (AC-12)', () => {
    // Arrange
    const engine = engineAs('cli:chris');

    // Act
    const error = refusal(() =>
      engine.addLinkedWork({goal: 'Fix the login form'}, {
        source: 'local',
        external: ISSUE,
        seenHash: HASH,
      } as never)
    );

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(added()).toEqual([]);
    expect(rows()).toBe(0);
  });

  it.each([
    ['no number', 'acme/app'],
    ['no repository', 'acme#12'],
    ['a number of zero', 'acme/app#0'],
    ['a number that is not one', 'acme/app#twelve'],
    ['a line break after it', 'acme/app#12\n- [w_fake] ready'],
    ['a space in it', 'acme /app#12'],
    ['a second number', 'acme/app#12#13'],
    ['nothing at all', ''],
  ])(
    'refuses an issue name with %s, with nothing written (AC-13)',
    (_what, external) => {
      // Arrange
      const engine = engineAs('cli:chris');

      // Act
      const error = refusal(() =>
        engine.addLinkedWork(
          {goal: 'Fix the login form'},
          {source: 'github', external, seenHash: HASH}
        )
      );

      // Assert
      expect(codeOf(error)).toBe('E_INVALID_INPUT');
      expect(added()).toEqual([]);
      expect(rows()).toBe(0);
    }
  );

  it('accepts an issue name of exactly 200 characters (AC-13)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    const external = `o/r#${'1'.repeat(196)}`;

    // Act
    const item = engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external, seenHash: HASH}
    );

    // Assert
    expect(MAX_EXTERNAL_CHARS).toBe(200);
    expect(external).toHaveLength(200);
    expect(item.external).toBe(external);
  });

  it('refuses an issue name of 201 characters, with nothing written (AC-13)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    const external = `o/r#${'1'.repeat(197)}`;

    // Act
    const error = refusal(() =>
      engine.addLinkedWork(
        {goal: 'Fix the login form'},
        {source: 'github', external, seenHash: HASH}
      )
    );

    // Assert
    expect(external).toHaveLength(201);
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(added()).toEqual([]);
    expect(rows()).toBe(0);
  });

  it.each([
    ['63 digits', 'a'.repeat(63)],
    ['65 digits', 'a'.repeat(65)],
    ['upper-case digits', 'A'.repeat(64)],
    ['a letter that is not a digit', `g${'a'.repeat(63)}`],
  ])(
    'refuses a seen hash of %s, with nothing written (AC-14)',
    (_what, seenHash) => {
      // Arrange
      const engine = engineAs('cli:chris');

      // Act
      const error = refusal(() =>
        engine.addLinkedWork(
          {goal: 'Fix the login form'},
          {source: 'github', external: ISSUE, seenHash}
        )
      );

      // Assert
      expect(codeOf(error)).toBe('E_INVALID_INPUT');
      expect(added()).toEqual([]);
      expect(rows()).toBe(0);
    }
  );
});

describe('a queue recorded before a piece named its source', () => {
  const journalSchema = z.looseObject({
    entries: z.array(z.looseObject({idx: z.number(), tag: z.string()})),
  });
  const LAST_BEFORE = 14;

  /** A database as the build before this change left it: migrations 0000 to 0014, and one piece. */
  function storeFromBefore(file: string): void {
    const shipped = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      '..',
      '..',
      'drizzle'
    );
    const before = path.join(root, 'drizzle-before');
    fs.mkdirSync(path.join(before, 'meta'), {recursive: true});
    const journal = journalSchema.parse(
      JSON.parse(
        fs.readFileSync(path.join(shipped, 'meta', '_journal.json'), 'utf8')
      )
    );
    const entries = journal.entries.filter(entry => entry.idx <= LAST_BEFORE);
    fs.writeFileSync(
      path.join(before, 'meta', '_journal.json'),
      JSON.stringify({...journal, entries})
    );
    for (const entry of entries) {
      fs.copyFileSync(
        path.join(shipped, `${entry.tag}.sql`),
        path.join(before, `${entry.tag}.sql`)
      );
    }
    const sqlite = new Database(file);
    try {
      migrate(drizzle(sqlite), {migrationsFolder: before});
      sqlite
        .prepare(
          `INSERT INTO work_items
             (id, goal, depends_on, status, added_by, version, event_seq, created_at, updated_at)
           VALUES
             ('w_before', 'Filed before', '[]', 'open', 'cli:chris', 0, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
        )
        .run();
    } finally {
      sqlite.close();
    }
  }

  it('opens, and shows every piece in it as local (AC-3)', () => {
    // Arrange
    const file = path.join(root, 'before.db');
    storeFromBefore(file);

    // Act
    const opened = openStore(file);

    // Assert
    try {
      expect(
        listWork(opened.db, {show: 'all'}).map(item => ({
          id: item.id,
          goal: item.goal,
          source: item.source,
          external: item.external,
        }))
      ).toEqual([
        {
          id: 'w_before',
          goal: 'Filed before',
          source: 'local',
          external: null,
        },
      ]);
    } finally {
      opened.close();
    }
  });

  /** A piece and the event that added it, in the shape written before this change: no source in either. */
  function addedBefore(): {id: string; payload: unknown} {
    const id = newId('work');
    const payload = {
      id,
      goal: 'Filed before',
      loop: null,
      dependsOn: [],
      status: 'open',
    };
    store.write(tx => {
      const event = appendEvent(tx, {
        kind: 'work.added',
        actor: 'cli:chris',
        payload,
      });
      tx.insert(workItems)
        .values({
          id,
          goal: 'Filed before',
          loop: null,
          dependsOn: '[]',
          status: 'open',
          addedBy: 'cli:chris',
          eventSeq: event.seq,
          createdAt: event.createdAt,
          updatedAt: event.createdAt,
        })
        .run();
    });
    return {id, payload};
  }

  it('reads the record of a piece being added, written before this change, as local (AC-4)', () => {
    // Arrange
    const {id} = addedBefore();
    const [stored] = added();

    // Act
    const read = workAddedSchema.parse(stored);

    // Assert
    expect(read).toMatchObject({
      id,
      source: 'local',
      external: null,
      seenHash: null,
    });
  });

  it('refuses to read a record of a piece being added whose source is not one it knows (AC-9)', () => {
    // Arrange
    const payload = {
      id: newId('work'),
      goal: 'Filed elsewhere',
      loop: null,
      dependsOn: [],
      status: 'open',
      source: 'gitlab',
      external: null,
      seenHash: null,
    };

    // Act
    const read = workAddedSchema.safeParse(payload);

    // Assert
    expect(read.success).toBe(false);
  });

  it('passes conformance, with nothing reported about a piece’s source (AC-21)', () => {
    // Arrange
    addedBefore();
    const engine = engineAs('cli:chris');

    // Act
    const checks = engine.conformance();

    // Assert
    expect(checks.filter(check => !check.pass)).toEqual([]);
    expect(checks.find(check => check.title === SOURCE_CHECK)).toMatchObject({
      pass: true,
    });
  });
});

describe('conformance and a piece’s source', () => {
  it('passes for local and linked pieces as they were added (AC-20)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    engine.addWork({goal: 'Add CSV export'});
    engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: ISSUE, seenHash: HASH}
    );

    // Act
    const checks = engine.conformance();

    // Assert
    expect(checks.filter(check => !check.pass)).toEqual([]);
    expect(checks.find(check => check.title === SOURCE_CHECK)).toMatchObject({
      pass: true,
    });
  });

  it.each([
    ['issue name', sql`UPDATE work_items SET external = 'acme/app#99'`],
    ['seen hash', sql`UPDATE work_items SET seen_hash = ${'b'.repeat(64)}`],
    [
      'source',
      sql`UPDATE work_items SET source = 'local', external = NULL, seen_hash = NULL`,
    ],
  ])(
    'reports a piece whose %s differs from the record of its being added (AC-20)',
    (_what, change) => {
      // Arrange
      const engine = engineAs('cli:chris');
      const item = engine.addLinkedWork(
        {goal: 'Fix the login form'},
        {source: 'github', external: ISSUE, seenHash: HASH}
      );
      store.db.run(change);

      // Act
      const checks = engine.conformance();

      // Assert
      const failed = checks.filter(check => !check.pass);
      expect(failed.map(check => check.title)).toEqual([SOURCE_CHECK]);
      expect(failed[0]?.detail).toContain(item.id);
    }
  );
});

describe('the record of a linked piece being looked at again', () => {
  it('is a kind of event the record knows (AC-22)', () => {
    // Arrange
    const kinds: readonly string[] = EVENT_KINDS;

    // Act
    const known = kinds.includes('work.synced');

    // Assert
    expect(known).toBe(true);
    expect(WORK_SYNC_FINDINGS).toEqual(['changed', 'closed', 'reopened']);
  });

  it.each(['changed', 'closed', 'reopened'])(
    'carries the piece’s id and that it was found %s (AC-22)',
    found => {
      // Arrange
      const id = newId('work');

      // Act
      const read = workSyncedSchema.parse({id, found});

      // Assert
      expect(read).toEqual({id, found});
    }
  );

  it.each([
    ['another finding', {id: 'w_abc123', found: 'deleted'}],
    ['no finding', {id: 'w_abc123'}],
    ['no piece', {found: 'changed'}],
    ['an id that is not a piece’s', {id: 'r_abc123', found: 'changed'}],
    ['something more', {id: 'w_abc123', found: 'changed', goal: 'Do this'}],
  ])('is refused when it carries %s (AC-23)', (_what, payload) => {
    // Arrange
    const outside: unknown = payload;

    // Act
    const read = workSyncedSchema.safeParse(outside);

    // Assert
    expect(read.success).toBe(false);
  });
});

describe('the words a line of the queue says an issue in', () => {
  it('names the issue a linked piece names, after a dot', () => {
    // Arrange
    const linked = {external: 'acme/app#12'};

    // Act
    const words = fromIssue(linked);

    // Assert
    expect(words).toBe(' · from acme/app#12');
  });

  it('says nothing for a local piece', () => {
    // Arrange
    const local = {external: null};

    // Act
    const words = fromIssue(local);

    // Assert
    expect(words).toBe('');
  });
});

describe('an issue named in other letter case', () => {
  it('is the same issue, so a second piece for it is refused with nothing written (AC-7)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    const first = engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: 'acme/app#12', seenHash: HASH}
    );

    // Act
    const error = refusal(() =>
      engine.addLinkedWork(
        {goal: 'Fix the login form, again'},
        {source: 'github', external: 'Acme/App#12', seenHash: HASH}
      )
    );

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(isLilCaddieError(error) ? error.message : '').toContain(first.id);
    expect(added()).toHaveLength(1);
    expect(rows()).toBe(1);
  });

  it('is kept in lower case, in the piece and in the record of its being added (AC-5)', () => {
    // Arrange
    const engine = engineAs('cli:chris');

    // Act
    const item = engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: 'Acme/App#12', seenHash: HASH}
    );

    // Assert
    expect(item.external).toBe('acme/app#12');
    expect(added()).toMatchObject([{external: 'acme/app#12'}]);
  });
});

describe('a link that is not whole', () => {
  it.each([
    ['an issue name and no seen hash', {source: 'local', external: ISSUE}],
    ['a seen hash and no issue name', {source: 'local', seenHash: HASH}],
  ])(
    'refuses the source local with %s, with nothing written (AC-12)',
    (_what, link) => {
      // Arrange
      const engine = engineAs('cli:chris');

      // Act
      const error = refusal(() =>
        engine.addLinkedWork({goal: 'Fix the login form'}, link as never)
      );

      // Assert
      expect(codeOf(error)).toBe('E_INVALID_INPUT');
      expect(added()).toEqual([]);
      expect(rows()).toBe(0);
    }
  );
});

describe('a linked piece and who may take it', () => {
  it('is proposed even when the one adding it says it is not (AC-5)', () => {
    // Arrange
    const input = workInputSchema.parse({goal: 'Fix the login form'});
    const link = {source: 'github', external: ISSUE, seenHash: HASH} as const;

    // Act
    const item = store.write(tx =>
      addWork(tx, input, {actor: 'cli:chris', proposed: false, link})
    );

    // Assert
    expect(item.status).toBe('proposed');
    expect(added()).toMatchObject([{status: 'proposed'}]);
  });

  it('keeps the issue name in lower case when the one adding it has not (AC-7)', () => {
    // Arrange
    const input = workInputSchema.parse({goal: 'Fix the login form'});
    const link = {
      source: 'github',
      external: 'Acme/App#12',
      seenHash: HASH,
    } as const;

    // Act
    store.write(tx =>
      addWork(tx, input, {actor: 'cli:chris', proposed: true, link})
    );

    // Assert
    expect(listWork(store.db, {show: 'all'})[0]?.external).toBe('acme/app#12');
    expect(added()).toMatchObject([{external: 'acme/app#12'}]);
  });

  it('refuses a claim while it is proposed, without saying an agent filed it (AC-5)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    const item = engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: ISSUE, seenHash: HASH}
    );

    // Act
    const error = refusal(() => engine.claimWork(item.id, 'a-folder'));

    // Assert
    expect(codeOf(error)).toBe('E_INVALID_INPUT');
    expect(isLilCaddieError(error) ? error.hint : '').toBe(
      'It is a proposal and waits for a person: `lilcaddie work accept` is theirs to run.'
    );
    expect(listWork(store.db, {show: 'all'})[0]?.status).toBe('proposed');
  });
});

describe('conformance and how much of the queue it compared', () => {
  const sourceCheck = (engine: Engine) =>
    engine.conformance().find(check => check.title === SOURCE_CHECK);

  function fileLocalPieces(count: number): void {
    store.write(tx => {
      for (let index = 0; index < count; index++) {
        addWork(tx, workInputSchema.parse({goal: `Piece ${index}`}), {
          actor: 'cli:chris',
          proposed: false,
        });
      }
    });
  }

  it('reports a piece pointed at the record of another piece being added (AC-20)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    const local = engine.addWork({goal: 'Add CSV export'});
    const linked = engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: ISSUE, seenHash: HASH}
    );
    store.db.run(
      sql`UPDATE work_items
             SET source = 'local', external = NULL, seen_hash = NULL,
                 event_seq = (SELECT event_seq FROM work_items WHERE id = ${local.id})
           WHERE id = ${linked.id}`
    );

    // Act
    const check = sourceCheck(engine);

    // Assert
    expect(check?.pass).toBe(false);
    expect(check?.detail).toContain(linked.id);
    expect(check?.detail).not.toContain(local.id);
  });

  it('says of one piece that it agrees (AC-20)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    fileLocalPieces(1);

    // Act
    const check = sourceCheck(engine);

    // Assert
    expect(check).toMatchObject({
      pass: true,
      detail: '1 piece agrees with the ledger.',
    });
  });

  it('passes when it compared every one of 10,000 pieces (AC-20)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    fileLocalPieces(10_000);

    // Act
    const check = sourceCheck(engine);

    // Assert
    expect(check).toMatchObject({
      pass: true,
      detail: '10000 pieces agree with the ledger.',
    });
  });

  it('passes for one piece more than 10,000, having compared them all (AC-20)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    fileLocalPieces(10_001);

    // Act
    const check = sourceCheck(engine);

    // Assert
    expect(check).toMatchObject({
      pass: true,
      detail: '10001 pieces agree with the ledger.',
    });
  });

  it('reports the newest of 10,001 pieces when its source differs (AC-20)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    fileLocalPieces(10_000);
    const newest = engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: ISSUE, seenHash: HASH}
    );
    store.db.run(
      sql`UPDATE work_items SET external = 'acme/app#99' WHERE id = ${newest.id}`
    );

    // Act
    const check = sourceCheck(engine);

    // Assert
    expect(check).toMatchObject({
      pass: false,
      detail: `1 of 10001 pieces do not match the event that added them: ${newest.id}.`,
    });
  });

  it('reports a piece whose record of being added is not there (AC-20)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    engine.addWork({goal: 'Add CSV export'});
    const linked = engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: ISSUE, seenHash: HASH}
    );
    store.db.run(
      sql`UPDATE work_items SET event_seq = 999999 WHERE id = ${linked.id}`
    );

    // Act
    const check = sourceCheck(engine);

    // Assert
    expect(check).toMatchObject({
      pass: false,
      detail: `1 of 2 pieces do not match the event that added them: ${linked.id}.`,
    });
  });

  it('names the first five of seven differing pieces and says how many more there are (R-111)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    const ids: string[] = [];
    for (let index = 0; index < 7; index++) {
      ids.push(
        engine.addLinkedWork(
          {goal: `Fix the login form, part ${index}`},
          {source: 'github', external: `acme/app#${index + 1}`, seenHash: HASH}
        ).id
      );
    }
    store.db.run(sql`UPDATE work_items SET external = external || '-moved'`);
    const named = ids.toSorted().slice(0, 5).join(', ');

    // Act
    const check = sourceCheck(engine);

    // Assert
    expect(check).toMatchObject({
      pass: false,
      detail: `7 of 7 pieces do not match the event that added them: ${named} and 2 more.`,
    });
  });

  it('holds a piece to its id, source, issue name and seen hash, and to nothing else in the record (AC-20)', () => {
    // Arrange
    const engine = engineAs('cli:chris');
    const linked = engine.addLinkedWork(
      {goal: 'Fix the login form'},
      {source: 'github', external: ISSUE, seenHash: HASH}
    );
    const bare = store.write(tx =>
      appendEvent(tx, {
        kind: 'work.added',
        actor: 'cli:chris',
        payload: {
          id: linked.id,
          source: 'github',
          external: ISSUE,
          seenHash: HASH,
        },
      })
    );
    store.db.run(
      sql`UPDATE work_items SET event_seq = ${bare.seq} WHERE id = ${linked.id}`
    );

    // Act
    const check = sourceCheck(engine);

    // Assert
    expect(check).toMatchObject({
      pass: true,
      detail: '1 piece agrees with the ledger.',
    });
  });
});
