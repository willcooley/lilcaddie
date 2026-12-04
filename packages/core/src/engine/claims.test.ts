import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, parseId, type RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {writeRecord} from '../orchestrator/git_record.js';
import {openProject, type OpenProject} from '../project/project.js';
import {MAX_BUNDLE_BYTES, parseBundle} from './bundle.js';
import {createSigningKey, enrollApprover} from './signing.js';

allowLongTests();

let root: string;
let base: string;
const sessions: OpenProject[] = [];

const NEVER_ATTACHED = parseId('run', 'r_mf3k2a1b9c');

const LOOPS = [
  {
    name: 'change',
    phases: [{id: 'build', gates: [{type: 'evidence', kind: 'built'}]}],
  },
  {
    name: 'ship',
    phases: [
      {id: 'build', gates: [{type: 'evidence', kind: 'built'}]},
      {id: 'ship', gates: [{type: 'approval'}]},
    ],
  },
];

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

function commit(message: string): string {
  git('commit', '-q', '--allow-empty', '-m', message);
  return git('rev-parse', 'HEAD');
}

const claiming = (run: RunId, subject = 'Change it'): string =>
  commit(`${subject}\n\nLilCaddie-Run: ${run}`);

function open(): OpenProject['engine'] {
  const session = openProject(root, {actor: 'cli:chris'});
  sessions.push(session);
  return session.engine;
}

async function complete(engine: OpenProject['engine']): Promise<void> {
  engine.addEvidence({kind: 'built', summary: 'Built it.'});
  await engine.advance();
}

const range = (): string => `${base}..HEAD`;

beforeEach(() => {
  clearLilCaddieEnv();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-claims-'));
  git('init', '-q', '-b', 'main');
  for (const loop of LOOPS) {
    writeFixture(root, `.lilcaddie/loops/${loop.name}.json`, loop);
  }
  writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  base = git('rev-parse', 'HEAD');
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

describe('verifyClaims', () => {
  it('gives verified to a commit whose run’s attached record holds, is completed and names it', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    const claimed = claiming(run.id);
    await complete(engine);
    engine.attachRun(run.id);

    // Act
    const report = engine.verifyClaims(range());

    // Assert
    expect(report).toEqual({
      claims: [
        {commit: claimed, run: run.id, outcome: 'verified', reason: null},
      ],
      unclaimed: 0,
    });
  });

  it('counts a commit that claims no run as unclaimed, and lists it nowhere', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    const claimed = claiming(run.id);
    commit('No claim here');
    await complete(engine);
    engine.attachRun(run.id);

    // Act
    const report = engine.verifyClaims(range());

    // Assert
    expect(report).toEqual({
      claims: [
        {commit: claimed, run: run.id, outcome: 'verified', reason: null},
      ],
      unclaimed: 1,
    });
  });

  it('gives each of two commits that claim one run its own outcome, newest first', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    const first = claiming(run.id, 'First');
    const second = claiming(run.id, 'Second');
    await complete(engine);
    engine.attachRun(run.id);

    // Act
    const report = engine.verifyClaims(range());

    // Assert
    expect(report.claims).toEqual([
      {commit: second, run: run.id, outcome: 'verified', reason: null},
      {commit: first, run: run.id, outcome: 'verified', reason: null},
    ]);
  });

  it('gives missing where a claimed run has no record attached', () => {
    // Arrange
    const engine = open();
    const claimed = claiming(NEVER_ATTACHED);

    // Act
    const report = engine.verifyClaims(range());

    // Assert
    expect(report).toEqual({
      claims: [
        {
          commit: claimed,
          run: NEVER_ATTACHED,
          outcome: 'missing',
          reason: null,
        },
      ],
      unclaimed: 0,
    });
  });

  it('gives unnamed where the record holds and does not name the commit', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    claiming(run.id, 'Before attaching');
    await complete(engine);
    engine.attachRun(run.id);
    const after = claiming(run.id, 'After attaching');

    // Act
    const report = engine.verifyClaims(`${after}~1..${after}`);

    // Assert
    expect(report.claims).toEqual([
      {commit: after, run: run.id, outcome: 'unnamed', reason: null},
    ]);
  });

  it('gives invalid, with the reason, where the record was changed after attaching', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    const claimed = claiming(run.id);
    await complete(engine);
    engine.attachRun(run.id);
    const kept = parseBundle(
      git('cat-file', 'blob', `refs/lilcaddie/runs/${run.id}`)
    );
    writeRecord(
      root,
      run.id,
      JSON.stringify({
        ...kept,
        events: kept.events.map((event, index) =>
          index === 0
            ? {...event, payload: {...event.payload, tampered: true}}
            : event
        ),
      })
    );

    // Act
    const report = engine.verifyClaims(range());

    // Assert
    expect(report.claims).toHaveLength(1);
    expect(report.claims[0]).toMatchObject({
      commit: claimed,
      run: run.id,
      outcome: 'invalid',
    });
    expect(report.claims[0]?.reason).toContain('is not as it was hashed');
  });

  it('gives invalid where the record is not a bundle', () => {
    // Arrange
    const engine = open();
    const claimed = claiming(NEVER_ATTACHED);
    writeRecord(root, NEVER_ATTACHED, 'not a bundle at all');

    // Act
    const report = engine.verifyClaims(range());

    // Assert
    expect(report.claims).toHaveLength(1);
    expect(report.claims[0]).toMatchObject({
      commit: claimed,
      run: NEVER_ATTACHED,
      outcome: 'invalid',
    });
    expect(report.claims[0]?.reason).toContain('That is not a bundle');
  });

  it('gives invalid where the record kept for a run is of another run', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    await complete(engine);
    engine.attachRun(run.id);
    const record = git('cat-file', 'blob', `refs/lilcaddie/runs/${run.id}`);
    writeRecord(root, NEVER_ATTACHED, record);
    const claimed = claiming(NEVER_ATTACHED);

    // Act
    const report = engine.verifyClaims(range());

    // Assert
    expect(report.claims).toEqual([
      {
        commit: claimed,
        run: NEVER_ATTACHED,
        outcome: 'invalid',
        reason: `The record is of run ${run.id}, not of the run claimed.`,
      },
    ]);
  });

  it('gives a reason with no control characters where the record supplies them', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    await complete(engine);
    engine.attachRun(run.id);
    const kept = parseBundle(
      git('cat-file', 'blob', `refs/lilcaddie/runs/${run.id}`)
    );
    writeRecord(
      root,
      NEVER_ATTACHED,
      JSON.stringify({...kept, run: {...kept.run, id: 'evil\u001b[2Jid'}})
    );
    const claimed = claiming(NEVER_ATTACHED);

    // Act
    const report = engine.verifyClaims(range());

    // Assert
    expect(report.claims).toEqual([
      {
        commit: claimed,
        run: NEVER_ATTACHED,
        outcome: 'invalid',
        reason: 'The record is of run evil [2Jid, not of the run claimed.',
      },
    ]);
  });

  it('gives invalid where the record is of a run that is not completed', () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    const claimed = claiming(run.id);
    writeRecord(root, run.id, JSON.stringify(engine.exportBundle(run.id)));

    // Act
    const report = engine.verifyClaims(range());

    // Assert
    expect(report.claims).toEqual([
      {
        commit: claimed,
        run: run.id,
        outcome: 'invalid',
        reason: 'The run is active, not completed.',
      },
    ]);
  });

  it('gives invalid where a person’s approval is signed by no approver the repository enrolls', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('ship', {goal: 'Ship it'});
    const claimed = claiming(run.id);
    await complete(engine);
    await engine.advance();
    engine.approveRun(undefined, {by: 'chris'});
    await engine.advance();
    engine.attachRun(run.id);

    // Act
    const report = engine.verifyClaims(range());

    // Assert
    expect(report.claims).toEqual([
      {
        commit: claimed,
        run: run.id,
        outcome: 'invalid',
        reason:
          '1 action of a person in the record is signed by no approver this repository enrolls.',
      },
    ]);
  });

  it('gives verified where a person’s approval is signed by an approver the repository enrolls', async () => {
    // Arrange
    vi.stubEnv(ENV.keys, path.join(root, '.lilcaddie', 'state', 'keys'));
    const created = createSigningKey();
    vi.stubEnv(ENV.now, '2026-03-01T10:00:00.000Z');
    enrollApprover(path.join(root, '.lilcaddie'), {
      name: 'chris',
      publicKey: created.publicKey,
    });
    vi.stubEnv(ENV.now, '2026-03-01T11:00:00.000Z');
    const engine = open();
    const run = engine.startRun('ship', {goal: 'Ship it'});
    const claimed = claiming(run.id);
    await complete(engine);
    await engine.advance();
    engine.approveRun(undefined, {by: 'chris'});
    await engine.advance();
    engine.attachRun(run.id);

    // Act
    const report = engine.verifyClaims(range());

    // Assert
    expect(report.claims).toEqual([
      {commit: claimed, run: run.id, outcome: 'verified', reason: null},
    ]);
  });

  it('gives invalid, without reading it, to a record one byte past 32 megabytes', () => {
    // Arrange
    const engine = open();
    const claimed = claiming(NEVER_ATTACHED);
    writeRecord(root, NEVER_ATTACHED, 'x'.repeat(MAX_BUNDLE_BYTES + 1));

    // Act
    const report = engine.verifyClaims(range());

    // Assert
    expect(report.claims).toEqual([
      {
        commit: claimed,
        run: NEVER_ATTACHED,
        outcome: 'invalid',
        reason: 'The record is larger than 32 megabytes.',
      },
    ]);
  });

  it('changes nothing in the repository or in its own record', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    claiming(run.id);
    claiming(NEVER_ATTACHED, 'Claims a run with no record');
    await complete(engine);
    engine.attachRun(run.id);
    const before = {
      refs: git('for-each-ref'),
      status: git('status', '--porcelain'),
      head: engine.exportBundle(run.id).head,
    };

    // Act
    engine.verifyClaims(range());

    // Assert
    expect({
      refs: git('for-each-ref'),
      status: git('status', '--porcelain'),
      head: engine.exportBundle(run.id).head,
    }).toEqual(before);
  });
});
