import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError, parseId, type RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInSandbox,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {openProject, type OpenProject} from '../project/project.js';
import {parseBundle} from './bundle.js';

allowLongTests();

let root: string;
const sessions: OpenProject[] = [];

const LOOP = {
  name: 'change',
  phases: [{id: 'build', gates: [{type: 'evidence', kind: 'built'}]}],
};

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

function open(): OpenProject['engine'] {
  const session = openProject(root, {actor: 'cli:chris'});
  sessions.push(session);
  return session.engine;
}

async function complete(engine: OpenProject['engine']): Promise<void> {
  engine.addEvidence({kind: 'built', summary: 'Built it.'});
  await engine.advance();
}

function recordOf(run: RunId): string {
  return git('cat-file', 'blob', `refs/lilcaddie/runs/${run}`);
}

const refs = (): string => git('for-each-ref', '--format=%(refname)');

beforeEach(() => {
  clearLilCaddieEnv();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-attach-'));
  git('init', '-q', '-b', 'main');
  writeFixture(root, '.lilcaddie/loops/change.json', LOOP);
  writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

describe('attachRun', () => {
  it('keeps a completed run’s record under the run’s id, naming the commits made since it started', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    const first = commit('first');
    const second = commit('second');
    await complete(engine);

    // Act
    const attached = engine.attachRun(run.id);

    // Assert
    expect(attached).toEqual({
      run: run.id,
      ref: `refs/lilcaddie/runs/${run.id}`,
      commits: [second, first],
    });
    const record = parseBundle(recordOf(run.id));
    expect(record.run).toMatchObject({id: run.id, status: 'completed'});
    expect(record.events.at(-1)).toMatchObject({
      kind: 'run.attached',
      payload: {commits: [second, first]},
    });
  });

  it('keeps a record that verifies as a bundle', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    commit('first');
    await complete(engine);
    engine.attachRun(run.id);

    // Act
    const verdict = engine.verifyBundle(parseBundle(recordOf(run.id)));

    // Assert
    expect(verdict).toMatchObject({ok: true, completed: true, problems: []});
  });

  it('adds no file to any branch and moves no branch', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    const head = commit('first');
    await complete(engine);
    const status = git('status', '--porcelain');

    // Act
    engine.attachRun(run.id);

    // Assert
    expect(git('rev-parse', 'HEAD')).toBe(head);
    expect(git('status', '--porcelain')).toBe(status);
    expect(refs()).toBe(`refs/heads/main\nrefs/lilcaddie/runs/${run.id}`);
  });

  it('records no attachment when git will not take its record, and attaches it once git does', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    await complete(engine);
    const lock = path.join(root, '.git', 'refs', 'lilcaddie', 'runs');
    fs.mkdirSync(lock, {recursive: true});
    fs.writeFileSync(path.join(lock, `${run.id}.lock`), '');

    // Act
    const refused = thrownBy(() => engine.attachRun(run.id));

    // Assert
    expect(isLilCaddieError(refused)).toBe(true);
    expect(engine.queryLedger({kind: 'run.attached'}).events).toEqual([]);
    fs.rmSync(path.join(lock, `${run.id}.lock`));
    engine.attachRun(run.id);
    expect(engine.queryLedger({kind: 'run.attached'}).events).toHaveLength(1);
    expect(parseBundle(recordOf(run.id)).events.at(-1)?.kind).toBe(
      'run.attached'
    );
  });

  it('names no commit for a run nothing was committed in', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    await complete(engine);

    // Act
    const attached = engine.attachRun(run.id);

    // Assert
    expect(attached.commits).toEqual([]);
  });

  it('replaces what was kept when a run is attached a second time', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    const first = commit('first');
    await complete(engine);
    engine.attachRun(run.id);
    const later = commit('later');

    // Act
    const attached = engine.attachRun(run.id);

    // Assert
    expect(attached.commits).toEqual([later, first]);
    expect(parseBundle(recordOf(run.id)).events.at(-1)).toMatchObject({
      kind: 'run.attached',
      payload: {commits: [later, first]},
    });
    expect(refs()).toBe(`refs/heads/main\nrefs/lilcaddie/runs/${run.id}`);
  });

  it('refuses a run that is not completed, saying its status, with nothing written', () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    commit('first');
    const before = engine.exportBundle(run.id).head;

    // Act
    const error = thrownBy(() => engine.attachRun(run.id));

    // Assert
    expect(isLilCaddieError(error) ? error.code : undefined).toBe(
      'E_INVALID_INPUT'
    );
    expect(error instanceof Error ? error.message : '').toContain(
      'is active, not completed'
    );
    expect(refs()).toBe('refs/heads/main');
    expect(engine.exportBundle(run.id).head).toEqual(before);
  });

  it('refuses a run this record does not have, with nothing written', () => {
    // Arrange
    const engine = open();

    // Act
    const error = thrownBy(() =>
      engine.attachRun(parseId('run', 'r_mf3k2a1b9c'))
    );

    // Assert
    expect(isLilCaddieError(error) ? error.code : undefined).toBe(
      'E_NOT_FOUND'
    );
    expect(refs()).toBe('refs/heads/main');
  });

  it('refuses from behind the sandbox’s runner, with nothing written', async () => {
    // Arrange
    const engine = open();
    const run = engine.startRun('change', {goal: 'Change it'});
    commit('first');
    await complete(engine);
    const before = engine.exportBundle(run.id).head;
    standInSandbox();
    vi.stubEnv(ENV.runner, 'http://127.0.0.1:9');

    // Act
    const error = thrownBy(() => engine.attachRun(run.id));

    // Assert
    expect(isLilCaddieError(error) ? error.code : undefined).toBe(
      'E_INVALID_INPUT'
    );
    expect(refs()).toBe('refs/heads/main');
    expect(engine.exportBundle(run.id).head).toEqual(before);
  });
});
