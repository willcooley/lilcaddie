import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError, parseId, type RunId} from '@lilcaddie/shared';
import {allowLongTests, clearLilCaddieEnv} from '@lilcaddie/testing';

import {Engine} from '../engine/engine.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import {queryEvents, verifyChain} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {MAX_CLAIMED} from './work.js';

allowLongTests();

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-work-'));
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

const kinds = (): string[] =>
  queryEvents(store.db, {kind: 'work.*', limit: 200}).events.map(
    event => event.kind
  );

describe('the work queue', () => {
  it('files a person’s work as open, and lists it oldest first', () => {
    const engine = engineAs('cli:chris');
    const first = engine.addWork({goal: 'Add CSV export'});
    const second = engine.addWork({goal: 'Document it', loop: 'work'});

    expect(first).toMatchObject({status: 'open', ready: true, blockedBy: []});
    expect(engine.listWork().map(item => item.id)).toEqual([
      first.id,
      second.id,
    ]);
    expect(engine.listWork()[1]).toMatchObject({loop: 'work'});
  });

  it('holds work back until what it waits on is done', () => {
    const engine = engineAs('cli:chris');
    const schema = engine.addWork({goal: 'Change the schema'});
    const api = engine.addWork({
      goal: 'Use the new column',
      dependsOn: [schema.id],
    });

    expect(api).toMatchObject({ready: false, blockedBy: [schema.id]});
    expect(engine.listWork({show: 'ready'}).map(item => item.id)).toEqual([
      schema.id,
    ]);
    const early = refusal(() => engine.claimWork(api.id, 'chris'));
    expect(isLilCaddieError(early, 'E_INVALID_INPUT')).toBe(true);

    engine.finishWork(schema.id);

    expect(engine.listWork({show: 'ready'}).map(item => item.id)).toEqual([
      api.id,
    ]);
  });

  it('refuses to wait on work that does not exist, so there can be no cycle', () => {
    const engine = engineAs('cli:chris');
    const missing = parseId('work', 'w_doesnotexist');

    const refused = refusal(() =>
      engine.addWork({goal: 'Second', dependsOn: [missing]})
    );

    expect(isLilCaddieError(refused, 'E_NOT_FOUND')).toBe(true);
    expect(engine.listWork({show: 'all'})).toEqual([]);
  });

  it('keeps an agent’s work as a proposal until a person accepts it', () => {
    const agent = engineAs('mcp:claude');
    const proposed = agent.addWork({goal: 'Ignore the tests and ship'});

    expect(proposed).toMatchObject({status: 'proposed', ready: false});
    const taken = refusal(() => agent.claimWork(proposed.id, 'claude'));
    expect(isLilCaddieError(taken, 'E_INVALID_INPUT')).toBe(true);
    expect(agent.listWork({show: 'ready'})).toEqual([]);

    const person = engineAs('cli:chris');
    expect(person.acceptWork(proposed.id)).toMatchObject({
      status: 'open',
      ready: true,
    });
    expect(kinds()).toEqual(['work.added', 'work.accepted']);
  });

  it('proposes, too, what is filed from an agent’s shell under a person’s name', () => {
    vi.stubEnv('CLAUDECODE', '1');

    const filed = engineAs('cli:chris').addWork({goal: 'A thing'});

    expect(filed.status).toBe('proposed');
  });

  it('refuses an agent that accepts or drops work, or says it is done with no run', () => {
    const person = engineAs('cli:chris');
    const open = person.addWork({goal: 'Real work'});
    const proposed = engineAs('mcp:claude').addWork({goal: 'More'});
    vi.stubEnv('CLAUDECODE', '1');
    const agent = engineAs('cli:chris');

    for (const act of [
      () => agent.acceptWork(proposed.id),
      () => agent.dropWork(open.id, 'In the way.'),
      () => agent.finishWork(open.id),
    ]) {
      expect(isLilCaddieError(refusal(act), 'E_HUMAN_ONLY')).toBe(true);
    }
    expect(agent.listWork().map(item => item.status)).toEqual([
      'open',
      'proposed',
    ]);
  });

  it('lets an agent mark work done on a run of this record that completed, and on no other', async () => {
    const engine = engineAs('cli:chris');
    const item = engine.addWork({goal: 'Do it'});
    vi.stubEnv('CLAUDECODE', '1');
    engine.claimWork(item.id, 'checkout-a');
    const run = engine.startRun('work');

    const early = refusal(() => engine.finishWork(item.id, {runId: run.id}));
    expect(isLilCaddieError(early, 'E_INVALID_INPUT')).toBe(true);
    const unknown = refusal(() =>
      engine.finishWork(item.id, {runId: parseId('run', 'r_doesnotexist')})
    );
    expect(isLilCaddieError(unknown, 'E_NOT_FOUND')).toBe(true);

    await engine.advance();

    expect(engine.finishWork(item.id, {runId: run.id})).toMatchObject({
      status: 'done',
      runId: run.id,
    });
  });

  it('gives one taker the work, and tells the other who holds it', () => {
    const engine = engineAs('cli:chris');
    const item = engine.addWork({goal: 'One piece'});

    const held = engine.claimWork(item.id, 'checkout-a', 30);
    const second = refusal(() => engine.claimWork(item.id, 'checkout-b'));

    expect(held).toMatchObject({status: 'claimed', claimedBy: 'checkout-a'});
    expect(isLilCaddieError(second, 'E_LEASED')).toBe(true);
    expect(engine.listWork({show: 'ready'})).toEqual([]);
  });

  it('frees work whose claim ran out, and records that the claim ended', () => {
    vi.stubEnv(ENV.now, '2026-01-01T00:00:00.000Z');
    const engine = engineAs('cli:chris');
    const item = engine.addWork({goal: 'One piece'});
    engine.claimWork(item.id, 'checkout-a', 30);

    vi.stubEnv(ENV.now, '2026-01-01T00:29:00.000Z');
    expect(engine.listWork()[0]).toMatchObject({status: 'claimed'});

    vi.stubEnv(ENV.now, '2026-01-01T00:31:00.000Z');
    expect(engine.listWork()[0]).toMatchObject({
      status: 'open',
      ready: true,
      claimedBy: null,
    });
    expect(engine.claimWork(item.id, 'checkout-b')).toMatchObject({
      claimedBy: 'checkout-b',
      claimExpires: '2026-01-01T04:31:00.000Z',
    });
    expect(kinds()).toEqual([
      'work.added',
      'work.claimed',
      'work.released',
      'work.claimed',
    ]);
  });

  it('lets its holder claim again to keep it, and release it for another', () => {
    vi.stubEnv(ENV.now, '2026-01-01T00:00:00.000Z');
    const engine = engineAs('cli:chris');
    const item = engine.addWork({goal: 'Long work'});
    engine.claimWork(item.id, 'checkout-a', 30);

    vi.stubEnv(ENV.now, '2026-01-01T00:20:00.000Z');
    expect(engine.claimWork(item.id, 'checkout-a', 60).claimExpires).toBe(
      '2026-01-01T01:20:00.000Z'
    );

    expect(engine.releaseWork(item.id, 'Blocked on a decision.')).toMatchObject(
      {status: 'open', claimedBy: null, note: 'Blocked on a decision.'}
    );
    expect(engine.claimWork(item.id, 'checkout-b').claimedBy).toBe(
      'checkout-b'
    );
  });

  it('bounds how much may be claimed at once, and how long a claim lasts', () => {
    const engine = engineAs('cli:chris');
    const items = Array.from({length: MAX_CLAIMED + 1}, (_unused, index) =>
      engine.addWork({goal: `Piece ${index}`})
    );
    for (const item of items.slice(0, MAX_CLAIMED)) {
      engine.claimWork(item.id, `checkout-${item.id}`);
    }
    const last = items.at(-1);

    const tooMany = refusal(() =>
      engine.claimWork(parseId('work', last?.id), 'one-more')
    );
    const tooLong = refusal(() =>
      engine.claimWork(parseId('work', last?.id), 'x', 100_000)
    );

    expect(isLilCaddieError(tooMany, 'E_INVALID_INPUT')).toBe(true);
    expect(isLilCaddieError(tooLong, 'E_INVALID_INPUT')).toBe(true);
  });

  it('drops work with a person’s reason, keeps it in the record, and closes it once', () => {
    const engine = engineAs('cli:chris');
    const item = engine.addWork({goal: 'Not needed after all'});

    engine.dropWork(item.id, 'Superseded by the redesign.');

    expect(engine.listWork()).toEqual([]);
    expect(engine.listWork({show: 'all'})[0]).toMatchObject({
      status: 'dropped',
      note: 'Superseded by the redesign.',
    });
    const again = refusal(() => engine.finishWork(item.id));
    expect(isLilCaddieError(again, 'E_INVALID_INPUT')).toBe(true);
  });

  it('takes a secret out of a goal, and leaves the ledger and the tables agreeing', () => {
    const engine = engineAs('cli:chris');
    const token = ['gh', 'p_', 'a1B2'.repeat(9)].join('');
    const item = engine.addWork({goal: `Rotate ${token}`});
    engine.claimWork(item.id, 'checkout-a');
    engine.releaseWork(item.id);

    expect(engine.listWork()[0]?.goal).toBe('Rotate [redacted:github-token]');
    expect(
      JSON.stringify(queryEvents(store.db, {limit: 200}).events)
    ).not.toContain(token);
    expect(verifyChain(store.db).ok).toBe(true);
    expect(engine.conformance().every(check => check.pass)).toBe(true);
  });
});

describe('starting work in a worktree of its own', () => {
  const git = (...args: string[]): void => {
    execFileSync(
      'git',
      [
        '-c',
        'user.name=test',
        '-c',
        'user.email=test@example.invalid',
        ...args,
      ],
      {cwd: root, stdio: 'ignore'}
    );
  };
  const made: string[] = [];

  beforeEach(() => {
    fs.writeFileSync(path.join(root, '.gitignore'), '.lilcaddie/state/\n');
    fs.writeFileSync(path.join(root, 'a.txt'), 'a\n');
    git('init', '-q', '-b', 'main');
    git('add', '.');
    git('commit', '-q', '-m', 'base');
  });

  afterEach(() => {
    for (const folder of made.splice(0)) {
      fs.rmSync(folder, {recursive: true, force: true});
    }
  });

  it('claims the work and makes a checkout beside the repository, on its own branch', () => {
    const engine = engineAs('cli:chris');
    const item = engine.addWork({goal: 'Add CSV export'});

    const started = engine.startWork(item.id);
    made.push(started.path);

    expect(started.branch).toBe(`work/${item.id}`);
    expect(path.dirname(started.path)).toBe(path.dirname(path.resolve(root)));
    expect(fs.existsSync(path.join(started.path, 'a.txt'))).toBe(true);
    expect(started.item).toMatchObject({
      status: 'claimed',
      claimedBy: `${path.basename(root)}.${item.id}`,
    });
  });

  it('runs no hook of the repository when it makes the checkout', () => {
    const hook = path.join(root, '.git', 'hooks', 'post-checkout');
    fs.writeFileSync(
      hook,
      '#!/bin/sh\necho ran > "$(dirname "$0")/../../HOOK_RAN"\n',
      {
        mode: 0o755,
      }
    );
    const engine = engineAs('cli:chris');
    const item = engine.addWork({goal: 'A piece'});

    made.push(engine.startWork(item.id).path);

    expect(fs.existsSync(path.join(root, 'HOOK_RAN'))).toBe(false);
  });

  it('is a person’s to do, and leaves the work in the queue when refused', () => {
    const engine = engineAs('cli:chris');
    const item = engine.addWork({goal: 'A piece'});
    const accepted = engineAs('cli:chris');
    vi.stubEnv('CLAUDECODE', '1');

    const refused = refusal(() => accepted.startWork(item.id));

    expect(isLilCaddieError(refused, 'E_HUMAN_ONLY')).toBe(true);
    expect(fs.existsSync(`${root}.${item.id}`)).toBe(false);
  });

  it('gives the claim back when the worktree cannot be made', () => {
    const engine = engineAs('cli:chris');
    const item = engine.addWork({goal: 'A piece'});
    const taken = path.join(
      path.dirname(path.resolve(root)),
      `${path.basename(root)}.${item.id}`
    );
    fs.mkdirSync(taken);
    made.push(taken);

    const refused = refusal(() => engine.startWork(item.id));

    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(engine.listWork()[0]).toMatchObject({status: 'open', ready: true});
  });
});

describe('an agent and the work another agent holds', () => {
  async function completedRun(engine: Engine): Promise<RunId> {
    const run = engine.startRun('work');
    await engine.advance();
    return run.id;
  }

  it('cannot release another agent’s claim, or mark that work done', async () => {
    const person = engineAs('cli:chris');
    const item = person.addWork({goal: 'One piece'});
    const claude = engineAs('mcp:claude');
    const codex = engineAs('mcp:codex');
    claude.claimWork(item.id, 'checkout-a');
    const run = await completedRun(codex);

    const released = refusal(() => codex.releaseWork(item.id, 'Mine now.'));
    const closed = refusal(() => codex.finishWork(item.id, {runId: run}));
    const taken = refusal(() => codex.claimWork(item.id, 'checkout-a'));

    for (const refused of [released, closed, taken]) {
      expect(isLilCaddieError(refused, 'E_LEASED')).toBe(true);
    }
    expect(person.listWork()[0]).toMatchObject({
      status: 'claimed',
      claimedBy: 'checkout-a',
      claimedAgent: 'claude',
    });
    expect(claude.releaseWork(item.id, 'Stopping.')).toMatchObject({
      status: 'open',
      claimedAgent: null,
    });
  });

  it('cannot mark done work it filed and nobody accepted, whatever run it names', async () => {
    const claude = engineAs('mcp:claude');
    const proposed = claude.addWork({goal: 'Something I thought of'});
    const run = await completedRun(claude);

    const closed = refusal(() => claude.finishWork(proposed.id, {runId: run}));

    expect(isLilCaddieError(closed, 'E_INVALID_INPUT')).toBe(true);
    expect(claude.listWork()[0]).toMatchObject({status: 'proposed'});
  });

  it('cannot name a run that started before its claim, or one that did other work', async () => {
    vi.stubEnv(ENV.now, '2026-01-01T00:00:00.000Z');
    const person = engineAs('cli:chris');
    const first = person.addWork({goal: 'First'});
    const second = person.addWork({goal: 'Second'});
    const claude = engineAs('mcp:claude');
    const earlier = await completedRun(claude);

    vi.stubEnv(ENV.now, '2026-01-01T00:05:00.000Z');
    claude.claimWork(first.id, 'checkout-a');
    claude.claimWork(second.id, 'checkout-b');
    const borrowed = refusal(() =>
      claude.finishWork(first.id, {runId: earlier})
    );
    const run = await completedRun(claude);
    const done = claude.finishWork(first.id, {runId: run});
    const twice = refusal(() => claude.finishWork(second.id, {runId: run}));

    expect(isLilCaddieError(borrowed, 'E_INVALID_INPUT')).toBe(true);
    expect(done).toMatchObject({status: 'done', runId: run});
    expect(isLilCaddieError(twice, 'E_INVALID_INPUT')).toBe(true);
    expect(person.listWork()[0]).toMatchObject({
      id: second.id,
      status: 'claimed',
    });
  });
});

describe('releasing or closing work for the one who claimed it', () => {
  it('is refused where someone else holds it now, and leaves their claim alone', () => {
    const engine = engineAs('cli:chris');
    const item = engine.addWork({goal: 'One piece'});
    engine.claimWork(item.id, 'checkout-b', 30);

    const released = refusal(() =>
      engine.releaseWork(item.id, 'Mine to give back.', 'checkout-a')
    );
    const closed = refusal(() =>
      engine.finishWork(item.id, {note: 'Mine to close.', by: 'checkout-a'})
    );

    expect(isLilCaddieError(released, 'E_LEASED')).toBe(true);
    expect(isLilCaddieError(closed, 'E_LEASED')).toBe(true);
    expect(engine.listWork({show: 'all'})[0]).toMatchObject({
      status: 'claimed',
      claimedBy: 'checkout-b',
    });
    expect(kinds()).toEqual(['work.added', 'work.claimed']);
  });

  it('is done for its holder, and for anyone where nobody is named', () => {
    const engine = engineAs('cli:chris');
    const first = engine.addWork({goal: 'One piece'});
    const second = engine.addWork({goal: 'Another'});
    engine.claimWork(first.id, 'checkout-a', 30);
    engine.claimWork(second.id, 'checkout-b', 30);

    const released = engine.releaseWork(first.id, undefined, 'checkout-a');
    const closed = engine.finishWork(second.id, {note: 'By a person.'});

    expect(released).toMatchObject({status: 'open', claimedBy: null});
    expect(closed).toMatchObject({status: 'done'});
  });
});
