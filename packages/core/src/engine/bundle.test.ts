import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {openProject, type OpenProject} from '../project/project.js';
import {parseBundle, type RunBundle} from './bundle.js';
import {createSigningKey, enrollApprover} from './signing.js';

allowLongTests();

let worktree: string;
let main: string;
let keys: string;
const sessions: OpenProject[] = [];

const ENROLLED = '2026-03-01T10:00:00.000Z';
const AFTER = '2026-03-01T11:00:00.000Z';
const LOOP = {
  name: 'ship',
  phases: [
    {id: 'build', gates: [{type: 'evidence', kind: 'built'}]},
    {id: 'ship', gates: [{type: 'approval'}]},
  ],
};

beforeEach(() => {
  worktree = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-bundle-wt-'));
  main = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-bundle-main-'));
  keys = path.join(worktree, 'home-keys');
  clearLilCaddieEnv();
  vi.stubEnv(ENV.keys, keys);
  for (const root of [worktree, main]) {
    writeFixture(root, '.lilcaddie/loops/ship.json', LOOP);
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(worktree, {recursive: true, force: true});
  fs.rmSync(main, {recursive: true, force: true});
});

function open(root: string): OpenProject['engine'] {
  const session = openProject(root, {actor: 'cli:chris'});
  sessions.push(session);
  return session.engine;
}

function enrollInBoth(): void {
  const created = createSigningKey();
  vi.stubEnv(ENV.now, ENROLLED);
  for (const root of [worktree, main]) {
    enrollApprover(path.join(root, '.lilcaddie'), {
      name: 'chris',
      publicKey: created.publicKey,
    });
  }
  vi.stubEnv(ENV.now, AFTER);
}

async function completedBundle(): Promise<RunBundle> {
  const engine = open(worktree);
  const run = engine.startRun('ship', {goal: 'Ship the thing'});
  engine.addEvidence({kind: 'built', summary: 'Built it.'});
  await engine.advance();
  await engine.advance();
  engine.approveRun(undefined, {by: 'chris'});
  await engine.advance();
  return engine.exportBundle(run.id);
}

describe('a run bundle', () => {
  it('carries a run’s events, without the session’s tool calls, and holds as exported', async () => {
    const worktreeEngine = open(worktree);
    worktreeEngine.recordActivity({
      source: 'harness',
      name: 'Bash',
      args: {command: 'ls'},
      ok: true,
      durationMs: 1,
    });
    const bundle = await completedBundle();

    expect(bundle.run).toMatchObject({loop: 'ship', status: 'completed'});
    expect(bundle.events[0]?.kind).toBe('run.started');
    expect(bundle.events.map(event => event.kind)).not.toContain(
      'activity.recorded'
    );
    expect(open(main).verifyBundle(bundle)).toMatchObject({
      ok: true,
      completed: true,
      problems: [],
    });
    expect(parseBundle(JSON.stringify(bundle))).toEqual(bundle);
  });

  it('does not hold once a gate result in it is changed', async () => {
    const bundle = await completedBundle();
    const edited: RunBundle = {
      ...bundle,
      events: bundle.events.map(event =>
        event.kind === 'gates.evaluated'
          ? {...event, payload: {...event.payload, tampered: true}}
          : event
      ),
    };

    const verdict = open(main).verifyBundle(edited);

    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join('\n')).toMatch(/is not as it was hashed/);
  });

  it('does not hold when it says the run completed and its events do not', async () => {
    const bundle = await completedBundle();
    const cut: RunBundle = {
      ...bundle,
      events: bundle.events.filter(event => event.kind !== 'run.completed'),
    };

    expect(open(main).verifyBundle(cut).problems.join('\n')).toMatch(
      /its events say otherwise/
    );
  });

  it('counts a person’s approval as signed only when this project enrolls the key', async () => {
    enrollInBoth();
    const bundle = await completedBundle();

    expect(open(main).verifyBundle(bundle)).toMatchObject({
      ok: true,
      signed: 1,
      unsigned: 0,
    });
    fs.rmSync(path.join(main, '.lilcaddie', 'approvers.json'));
    for (const session of sessions.splice(0)) session.close();
    expect(open(main).verifyBundle(bundle)).toMatchObject({
      ok: true,
      signed: 0,
      unsigned: 1,
    });
  });

  it('refuses a signed approval that was moved or altered, where a key is enrolled', async () => {
    enrollInBoth();
    const bundle = await completedBundle();
    const altered: RunBundle = {
      ...bundle,
      events: bundle.events.map(event =>
        event.kind === 'approval.granted'
          ? {...event, payload: {...event.payload, by: 'someone-else'}}
          : event
      ),
    };

    const verdict = open(main).verifyBundle(altered);

    expect(verdict.ok).toBe(false);
    expect(verdict.signed).toBe(0);
  });

  it('is taken in as one event, and refused whole when it does not hold', async () => {
    const bundle = await completedBundle();
    const engine = open(main);

    const verdict = engine.importBundle(bundle);

    const [imported] = engine.queryLedger({kind: 'run.imported'}).events;
    expect(imported?.payload).toMatchObject({
      run: bundle.run.id,
      completed: true,
      digest: verdict.digest,
    });
    const broken = {...bundle, run: {...bundle.run, status: 'failed'}};
    expect(
      isLilCaddieError(
        thrownBy(() => engine.importBundle(broken)),
        'E_INVALID_INPUT'
      )
    ).toBe(true);
    expect(engine.queryLedger({kind: 'run.imported'}).events).toHaveLength(1);
  });

  it('refuses text that is not a bundle', () => {
    for (const text of ['{not json', '{"format": "something-else"}', '[]']) {
      expect(
        isLilCaddieError(
          thrownBy(() => parseBundle(text)),
          'E_INVALID_INPUT'
        )
      ).toBe(true);
    }
  });
});

describe('work done on a bundle', () => {
  it('lets a person close work on a bundle that holds', async () => {
    const bundle = await completedBundle();
    const engine = open(main);
    const item = engine.addWork({goal: 'Ship the thing'});

    const done = engine.finishWorkOnBundle(item.id, bundle);

    expect(done.status).toBe('done');
    expect(done.note).toContain(bundle.run.id);
  });

  it('refuses an agent a bundle nobody enrolled has signed: it could have made it', async () => {
    const bundle = await completedBundle();
    const engine = open(main);
    const item = engine.addWork({goal: 'Ship the thing'});
    vi.stubEnv('CLAUDECODE', '1');

    const refused = thrownBy(() => engine.finishWorkOnBundle(item.id, bundle));

    expect(isLilCaddieError(refused, 'E_HUMAN_ONLY')).toBe(true);
    expect(engine.listWork()[0]?.status).toBe('open');
  });

  it('lets an agent close work on a bundle an enrolled person signed', async () => {
    enrollInBoth();
    const bundle = await completedBundle();
    const engine = open(main);
    const item = engine.addWork({goal: 'Ship the thing'});
    vi.stubEnv('CLAUDECODE', '1');

    expect(engine.finishWorkOnBundle(item.id, bundle).status).toBe('done');
  });

  it('does not let an agent close, on a signed bundle, work another agent holds', async () => {
    enrollInBoth();
    const bundle = await completedBundle();
    const engine = open(main);
    const item = engine.addWork({goal: 'Ship the thing'});
    vi.stubEnv('CLAUDECODE', '1');
    vi.stubEnv(ENV.agent, 'builder');
    engine.claimWork(item.id, 'checkout-b');
    vi.stubEnv(ENV.agent, 'courier');

    const refused = thrownBy(() => engine.finishWorkOnBundle(item.id, bundle));

    expect(isLilCaddieError(refused, 'E_LEASED')).toBe(true);
    expect(engine.listWork()[0]).toMatchObject({
      status: 'claimed',
      claimedAgent: 'builder',
    });
  });

  it('refuses a bundle whose run did not complete', () => {
    const worktreeEngine = open(worktree);
    const run = worktreeEngine.startRun('ship');
    const unfinished = worktreeEngine.exportBundle(run.id);
    const engine = open(main);
    const item = engine.addWork({goal: 'Ship the thing'});

    const refused = thrownBy(() =>
      engine.finishWorkOnBundle(item.id, unfinished)
    );

    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(engine.listWork()[0]?.status).toBe('open');
  });

  it('takes in nothing when the work cannot be closed on it', async () => {
    const bundle = await completedBundle();
    const engine = open(main);
    const item = engine.addWork({goal: 'Not wanted'});
    engine.dropWork(item.id);

    const refused = thrownBy(() => engine.finishWorkOnBundle(item.id, bundle));

    expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
    expect(engine.queryLedger({kind: 'run.imported'}).events).toHaveLength(0);
  });

  it('takes in an unsigned bundle of driven work, and leaves the work for a person', async () => {
    const bundle = await completedBundle();
    const engine = open(main);
    const item = engine.addWork({goal: 'Ship the thing'});
    engine.claimWork(item.id, 'the driver', 30);

    const taken = engine.takeDrivenBundle(
      item.id,
      bundle,
      'Driven.',
      'the driver'
    );

    expect(taken.item).toBeNull();
    expect(taken.verdict).toMatchObject({completed: true, signed: 0});
    expect(engine.listWork()[0]).toMatchObject({status: 'claimed'});
    expect(engine.queryLedger({kind: 'run.imported'}).events).toHaveLength(1);
  });

  it('closes driven work on a bundle an enrolled person signed', async () => {
    enrollInBoth();
    const bundle = await completedBundle();
    const engine = open(main);
    const item = engine.addWork({goal: 'Ship the thing'});
    engine.claimWork(item.id, 'the driver', 30);

    const taken = engine.takeDrivenBundle(
      item.id,
      bundle,
      'Driven.',
      'the driver'
    );

    expect(taken.item?.status).toBe('done');
    expect(taken.item?.note).toContain(bundle.run.id);
  });
});

describe('freezeCase', () => {
  it('records the commit a run began at, whatever its phases say may change', async () => {
    const git = (...args: string[]): string =>
      execFileSync(
        'git',
        ['-c', 'user.name=test', '-c', 'user.email=t@example.invalid', ...args],
        {cwd: worktree, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
      ).trim();
    git('init', '-q', '-b', 'main');
    git('add', '-A');
    git('commit', '-q', '-m', 'start');
    const engine = open(worktree);
    const run = engine.startRun('ship', {goal: 'Ship the thing'});
    engine.addEvidence({kind: 'built', summary: 'Built it.'});
    await engine.advance();
    await engine.advance();
    engine.approveRun(undefined, {by: 'chris'});
    await engine.advance();

    expect(engine.freezeCase(run.id).commit).toBe(git('rev-parse', 'HEAD'));
  });

  it('keeps what a replay needs from a run that completed, and refuses one that did not', async () => {
    const engine = open(worktree);
    const run = engine.startRun('ship', {goal: 'Ship the thing'});
    await engine.advance();

    const early = thrownBy(() => engine.freezeCase(run.id));
    expect(isLilCaddieError(early, 'E_INVALID_INPUT')).toBe(true);

    engine.addEvidence({kind: 'built', summary: 'Built it.'});
    await engine.advance();
    await engine.advance();
    engine.approveRun(undefined, {by: 'chris'});
    await engine.advance();

    expect(engine.freezeCase(run.id)).toMatchObject({
      format: 'lilcaddie.case/1',
      run: run.id,
      loop: 'ship',
      goal: 'Ship the thing',
      commit: null,
      attempts: 4,
      phases: [
        {
          phase: 'build',
          evaluations: 2,
          gates: [{gate: 'evidence:built', passes: 1, failures: 1}],
        },
        {phase: 'ship', evaluations: 2},
      ],
    });
  });
});
