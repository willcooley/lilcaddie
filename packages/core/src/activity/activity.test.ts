import {sql} from 'drizzle-orm';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, LooprigError} from '@looprig/shared';
import {writeFixture} from '@looprig/testing';

import {openProject} from '../project/project.js';
import {queryEvents, verifyChain} from '../store/ledger.js';
import {SANDBOX_MARKER, openStore} from '../store/store.js';
import {logActivity} from '../project/log_activity.js';
import {describeFailure} from './activity.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-activity-'));
  vi.stubEnv(ENV.root, undefined);
  vi.stubEnv(ENV.db, undefined);
  vi.stubEnv(ENV.sandbox, undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  // Fails on Windows if logActivity left the store open.
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function project(): void {
  write('.looprig/loops/work.json', {name: 'work', phases: [{id: 'do'}]});
}

/** Opens the project, runs `use` against its engine, and closes it. */
function withEngine<T>(
  use: (engine: ReturnType<typeof openProject>['engine']) => T
): T {
  const session = openProject(root, {actor: 'test'});
  try {
    return use(session.engine);
  } finally {
    session.close();
  }
}

const call = (overrides: Record<string, unknown> = {}) => ({
  source: 'mcp' as const,
  name: 'loop_status',
  ok: true,
  durationMs: 12.6,
  ...overrides,
});

describe('logActivity', () => {
  it('records a call: who, what, how long, and that it worked', () => {
    project();
    expect(
      logActivity(root, call({args: {b: 2, a: 1}}), 'mcp:test-harness')
    ).toEqual({recorded: true});
    const [row] = withEngine(engine => engine.activity());
    expect(row).toMatchObject({
      source: 'mcp',
      name: 'loop_status',
      ok: true,
      errorCode: null,
      errorMessage: null,
      durationMs: 13,
      args: '{"a":1,"b":2}',
      actor: 'mcp:test-harness',
      runId: null,
    });
  });

  it('records a failed call with its code and message', () => {
    project();
    const failure = describeFailure(
      new LooprigError('Run r_1 is paused, not active.', {
        code: 'E_NOT_ACTIVE',
        hint: 'It must be resumed first.',
      })
    );
    logActivity(root, call({name: 'loop_advance', ok: false, ...failure}), 't');
    const [row] = withEngine(engine => engine.activity({errorsOnly: true}));
    expect(row).toMatchObject({
      name: 'loop_advance',
      ok: false,
      errorCode: 'E_NOT_ACTIVE',
    });
    expect(row?.errorMessage).toContain('Run r_1 is paused, not active.');
    expect(row?.errorMessage).toContain('It must be resumed first.');
  });

  it('keeps the root cause of a wrapped error', () => {
    const failure = describeFailure(
      new Error('Failed to run the query', {
        cause: new Error('database is locked'),
      })
    );
    expect(failure).toEqual({
      errorCode: undefined,
      errorMessage: 'Failed to run the query ← database is locked',
    });
  });

  it('never stores error fields for a call that worked', () => {
    project();
    logActivity(
      root,
      call({ok: true, errorCode: 'E_STALE', errorMessage: 'left over'}),
      't'
    );
    expect(withEngine(engine => engine.activity())[0]).toMatchObject({
      ok: true,
      errorCode: null,
      errorMessage: null,
    });
  });

  it('attributes a call to the run that is live, and to none otherwise', () => {
    project();
    logActivity(root, call({name: 'before'}), 't');
    const runId = withEngine(engine => engine.startRun('work').id);
    logActivity(root, call({name: 'during'}), 't');
    withEngine(engine => engine.abort());
    logActivity(root, call({name: 'after'}), 't');
    const rows = withEngine(engine => engine.activity());
    expect(rows.map(row => [row.name, row.runId])).toEqual([
      ['after', null],
      ['during', runId],
      ['before', null],
    ]);
    expect(
      withEngine(engine => engine.activity({runId})).map(row => row.name)
    ).toEqual(['during']);
  });

  it('bounds what one record keeps', () => {
    project();
    logActivity(
      root,
      call({
        name: 'n'.repeat(500),
        args: {data: 'x'.repeat(50_000)},
        ok: false,
        errorMessage: 'e'.repeat(50_000),
      }),
      't'
    );
    const [row] = withEngine(engine => engine.activity());
    expect(row?.name.length).toBeLessThanOrEqual(120);
    expect(row?.args.length).toBeLessThanOrEqual(2_000);
    expect(row?.errorMessage?.length).toBeLessThanOrEqual(500);
  });

  it('is part of the tamper-evident ledger', () => {
    project();
    logActivity(
      root,
      call({name: 'loop_start', ok: false, errorMessage: 'no'}),
      't'
    );
    const store = openStore(path.join(root, '.looprig/state/looprig.db'));
    try {
      const [event] = queryEvents(store.db, {kind: 'activity.*'}).events;
      expect(event?.payload).toMatchObject({name: 'loop_start', ok: false});
      expect(verifyChain(store.db).ok).toBe(true);
      // Rewrite the record to hide the failure: the chain exposes it.
      store.db.run(sql`DROP TRIGGER events_no_update`);
      store.db.run(
        sql`UPDATE events SET payload = replace(payload, '"ok":false', '"ok":true')`
      );
      expect(verifyChain(store.db).ok).toBe(false);
    } finally {
      store.close();
    }
  });
});

describe('logActivity when things are wrong', () => {
  it('still records when the project definitions are broken', () => {
    // This is when an error most needs recording, and when an engine cannot
    // be assembled to record it.
    project();
    write('.looprig/loops/broken.json', '{ not json');
    expect(
      logActivity(root, call({ok: false, errorMessage: 'bad'}), 't')
    ).toEqual({recorded: true});
    fs.rmSync(path.join(root, '.looprig/loops/broken.json'));
    expect(withEngine(engine => engine.activity())).toHaveLength(1);
  });

  it('reports "no project" without throwing, and creates nothing', () => {
    const outcome = logActivity(root, call(), 't');
    expect(outcome).toMatchObject({recorded: false, noProject: true});
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it('reports a store it may not write to, without throwing', () => {
    project();
    const stateDir = path.join(root, '.looprig/state');
    fs.mkdirSync(stateDir, {recursive: true});
    fs.writeFileSync(
      path.join(stateDir, SANDBOX_MARKER),
      JSON.stringify({pid: process.pid, startedAt: '2026-11-27T00:00:00Z'})
    );
    const outcome = logActivity(root, call(), 't');
    expect(outcome).toMatchObject({recorded: false, noProject: false});
    expect(outcome.recorded ? '' : outcome.problem).toMatch(
      /sandboxed looprig run .* owns this state store/
    );
  });

  it('reports a malformed record instead of throwing', () => {
    project();
    const outcome = logActivity(root, call({durationMs: -5}), 't');
    expect(outcome).toMatchObject({recorded: false, noProject: false});
    expect(withEngine(engine => engine.activity())).toEqual([]);
  });
});

describe('querying', () => {
  function seed(): void {
    project();
    logActivity(root, call({name: 'loop_status', durationMs: 10}), 't');
    logActivity(root, call({name: 'loop_status', durationMs: 30}), 't');
    logActivity(
      root,
      call({
        name: 'loop_start',
        ok: false,
        errorCode: 'E_NOT_FOUND',
        errorMessage: 'x',
      }),
      't'
    );
    logActivity(
      root,
      call({source: 'cli', name: 'status', durationMs: 5}),
      't'
    );
    logActivity(
      root,
      call({
        source: 'cli',
        name: 'approve',
        ok: false,
        errorCode: 'E_HUMAN_ONLY',
        errorMessage: 'y',
      }),
      't'
    );
  }

  it('lists newest first and filters by tool, source and failure', () => {
    seed();
    const names = (rows: Array<{name: string}>) => rows.map(row => row.name);
    withEngine(engine => {
      expect(names(engine.activity())).toEqual([
        'approve',
        'status',
        'loop_start',
        'loop_status',
        'loop_status',
      ]);
      expect(names(engine.activity({errorsOnly: true}))).toEqual([
        'approve',
        'loop_start',
      ]);
      expect(names(engine.activity({source: 'cli'}))).toEqual([
        'approve',
        'status',
      ]);
      expect(engine.activity({name: 'loop_status'})).toHaveLength(2);
      expect(names(engine.activity({source: 'mcp', errorsOnly: true}))).toEqual(
        ['loop_start']
      );
    });
  });

  it('pages backwards and clamps the page size', () => {
    seed();
    withEngine(engine => {
      const first = engine.activity({limit: 2});
      expect(first).toHaveLength(2);
      const older = engine.activity({limit: 2, before: first.at(-1)?.id});
      expect(older.map(row => row.name)).toEqual(['loop_start', 'loop_status']);
      expect(engine.activity({limit: 0})).toHaveLength(1);
      expect(engine.activity({limit: 99_999})).toHaveLength(5);
    });
  });

  it('summarizes calls, errors and mean duration per tool', () => {
    seed();
    expect(withEngine(engine => engine.activitySummary())).toEqual([
      {source: 'mcp', name: 'loop_status', calls: 2, errors: 0, meanMs: 20},
      {source: 'cli', name: 'approve', calls: 1, errors: 1, meanMs: 13},
      {source: 'mcp', name: 'loop_start', calls: 1, errors: 1, meanMs: 13},
      {source: 'cli', name: 'status', calls: 1, errors: 0, meanMs: 5},
    ]);
  });

  it('an empty record summarizes to nothing', () => {
    project();
    expect(withEngine(engine => engine.activitySummary())).toEqual([]);
    expect(withEngine(engine => engine.activity())).toEqual([]);
  });
});
