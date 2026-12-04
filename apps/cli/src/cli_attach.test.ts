import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

const NEVER_ATTACHED = 'r_mf3k2a1b9c';
const PUSH = "git push <remote> 'refs/lilcaddie/runs/*:refs/lilcaddie/runs/*'";
const LOOP = {
  name: 'change',
  phases: [{id: 'build', gates: [{type: 'evidence', kind: 'built'}]}],
};

let root: string;
let home: string;
let base: string;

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

const claiming = (run: string, subject = 'Change it'): string =>
  commit(`${subject}\n\nLilCaddie-Run: ${run}`);

function keep(run: string, text: string): void {
  const object = execFileSync('git', ['hash-object', '-w', '--stdin'], {
    cwd: root,
    encoding: 'utf8',
    input: text,
    stdio: ['pipe', 'pipe', 'ignore'],
  }).trim();
  git('update-ref', `refs/lilcaddie/runs/${run}`, object);
}

const lilcaddie = (...argv: string[]) => runIn(root, argv);

const asAgent = (...argv: string[]) =>
  runIn(root, argv, undefined, undefined, undefined, true);

const refs = (): string => git('for-each-ref', '--format=%(refname)');

const range = (): string => `${base}..HEAD`;

async function startRun(): Promise<string> {
  await lilcaddie('start', 'change');
  const status = await lilcaddie('status', '--json');
  const document: unknown = JSON.parse(status.out);
  const run =
    typeof document === 'object' && document !== null && 'run' in document
      ? document.run
      : undefined;
  const id =
    typeof run === 'object' && run !== null && 'id' in run ? run.id : undefined;
  return typeof id === 'string' ? id : '';
}

async function complete(): Promise<void> {
  await lilcaddie('evidence', 'add', 'built', 'Built it.');
  await lilcaddie('advance');
}

function eventsRecorded(): number {
  const session = openProject(root, {actor: 'cli:test'});
  try {
    return session.engine.queryLedger({limit: 500}).events.length;
  } finally {
    session.close();
  }
}

beforeEach(() => {
  clearLilCaddieEnv();
  home = stubHome();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-attach-'));
  git('init', '-q', '-b', 'main');
  writeFixture(root, '.lilcaddie/loops/change.json', LOOP);
  writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  base = git('rev-parse', 'HEAD');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe('lilcaddie bundle attach', () => {
  it('keeps a completed run’s record under its id and prints the one command that sends it', async () => {
    // Arrange
    const run = await startRun();
    commit('first');
    await complete();

    // Act
    const attached = await lilcaddie('bundle', 'attach', run);

    // Assert
    expect(run).toMatch(/^r_/);
    expect(attached.code).toBe(EXIT_OK);
    expect(attached.out).toContain(`refs/lilcaddie/runs/${run}`);
    expect(attached.out.split('\n').map(line => line.trim())).toContain(PUSH);
    expect(refs()).toBe(`refs/heads/main\nrefs/lilcaddie/runs/${run}`);
  });

  it('refuses a run that is not completed, saying its status, with nothing written', async () => {
    // Arrange
    const run = await startRun();
    commit('first');

    // Act
    const attached = await lilcaddie('bundle', 'attach', run);

    // Assert
    expect(attached.code).toBe(EXIT_ERROR);
    expect(attached.err).toContain('is active, not completed');
    expect(refs()).toBe('refs/heads/main');
  });

  it('refuses an agent, with nothing written', async () => {
    // Arrange
    const run = await startRun();
    commit('first');
    await complete();

    // Act
    const attached = await asAgent('bundle', 'attach', run);

    // Assert
    expect(attached.code).toBe(EXIT_ERROR);
    expect(attached.err).toContain('is for a person');
    expect(refs()).toBe('refs/heads/main');
  });

  it('refuses a name that is not a run id', async () => {
    // Act
    const attached = await lilcaddie('bundle', 'attach', '../heads/main');

    // Assert
    expect(attached.code).toBe(EXIT_ERROR);
    expect(attached.err).toContain('is not a valid run id');
    expect(refs()).toBe('refs/heads/main');
  });
});

describe('lilcaddie bundle check', () => {
  it('lists a claiming commit as verified and exits 0', async () => {
    // Arrange
    const run = await startRun();
    const claimed = claiming(run);
    await complete();
    await lilcaddie('bundle', 'attach', run);

    // Act
    const checked = await lilcaddie('bundle', 'check', range());

    // Assert
    expect(checked.code).toBe(EXIT_OK);
    expect(checked.out).toContain(
      `${claimed.slice(0, 12)} claims ${run}: verified`
    );
  });

  it('is anyone’s to run: an agent gets the same answer', async () => {
    // Arrange
    const run = await startRun();
    const claimed = claiming(run);
    await complete();
    await lilcaddie('bundle', 'attach', run);

    // Act
    const checked = await asAgent('bundle', 'check', range());

    // Assert
    expect(checked.code).toBe(EXIT_OK);
    expect(checked.out).toContain(
      `${claimed.slice(0, 12)} claims ${run}: verified`
    );
  });

  it('exits 2 when a claimed run has no record attached', async () => {
    // Arrange
    const claimed = claiming(NEVER_ATTACHED);

    // Act
    const checked = await lilcaddie('bundle', 'check', range());

    // Assert
    expect(checked.code).toBe(EXIT_NOT_YET);
    expect(checked.out).toContain(
      `${claimed.slice(0, 12)} claims ${NEVER_ATTACHED}: missing`
    );
  });

  it('exits 2 and gives the reason when a record is invalid', async () => {
    // Arrange
    const claimed = claiming(NEVER_ATTACHED);
    keep(NEVER_ATTACHED, 'not a bundle at all');

    // Act
    const checked = await lilcaddie('bundle', 'check', range());

    // Assert
    expect(checked.code).toBe(EXIT_NOT_YET);
    expect(checked.out).toContain(
      `${claimed.slice(0, 12)} claims ${NEVER_ATTACHED}: invalid`
    );
    expect(checked.out).toContain('That is not a bundle');
  });

  it('exits 0 when the only other outcome is unnamed, and 2 with --strict', async () => {
    // Arrange
    const run = await startRun();
    await complete();
    await lilcaddie('bundle', 'attach', run);
    const after = claiming(run, 'After attaching');

    // Act
    const [lenient, strict] = [
      await lilcaddie('bundle', 'check', range()),
      await lilcaddie('bundle', 'check', range(), '--strict'),
    ];

    // Assert
    expect(lenient.code).toBe(EXIT_OK);
    expect(lenient.out).toContain(
      `${after.slice(0, 12)} claims ${run}: unnamed`
    );
    expect(strict.code).toBe(EXIT_NOT_YET);
  });

  it('counts a commit that claims no run and does not fail for it', async () => {
    // Arrange
    commit('No claim here');

    // Act
    const checked = await lilcaddie('bundle', 'check', range());

    // Assert
    expect(checked.code).toBe(EXIT_OK);
    expect(checked.out).toContain('1 commit in the range claims no run');
  });

  it('prints one versioned document for a script, each reason marked as text the record supplied', async () => {
    // Arrange
    const run = await startRun();
    const verified = claiming(run);
    await complete();
    await lilcaddie('bundle', 'attach', run);
    commit('No claim here');
    const missing = claiming(NEVER_ATTACHED, 'Claims a run with no record');

    // Act
    const checked = await lilcaddie('bundle', 'check', range(), '--json');

    // Assert
    expect(checked.code).toBe(EXIT_NOT_YET);
    expect(JSON.parse(checked.out) as unknown).toEqual({
      schema: 'lilcaddie.bundle-check/1',
      range: range(),
      strict: false,
      ok: false,
      unclaimed: 1,
      claims: [
        {
          commit: missing,
          run: NEVER_ATTACHED,
          outcome: 'missing',
          reason: null,
        },
        {commit: verified, run, outcome: 'verified', reason: null},
      ],
    });
  });

  it('marks an invalid record’s reason as untrusted text in the document', async () => {
    // Arrange
    claiming(NEVER_ATTACHED);
    keep(NEVER_ATTACHED, 'not a bundle at all');

    // Act
    const checked = await lilcaddie('bundle', 'check', range(), '--json');

    // Assert
    expect(JSON.parse(checked.out) as unknown).toMatchObject({
      ok: false,
      claims: [
        {
          run: NEVER_ATTACHED,
          outcome: 'invalid',
          reason: {
            untrusted: true,
            text: expect.stringContaining('That is not a bundle') as string,
          },
        },
      ],
    });
  });

  it('refuses a range the repository cannot resolve, and verifies nothing', async () => {
    // Arrange
    claiming(NEVER_ATTACHED);

    // Act
    const checked = await lilcaddie('bundle', 'check', 'no-such-branch..HEAD');

    // Assert
    expect(checked.code).toBe(EXIT_ERROR);
    expect(checked.err).toContain('"no-such-branch..HEAD"');
    expect(checked.out).toBe('');
  });

  it('refuses to start without a range', async () => {
    // Act
    const checked = await lilcaddie('bundle', 'check');

    // Assert
    expect(checked.code).toBe(EXIT_ERROR);
    expect(checked.out).toBe('');
  });

  it('changes nothing in the repository or in lilcaddie’s record', async () => {
    // Arrange
    const run = await startRun();
    claiming(run);
    await complete();
    await lilcaddie('bundle', 'attach', run);
    const before = {
      refs: git('for-each-ref'),
      status: git('status', '--porcelain'),
      events: eventsRecorded(),
    };

    // Act
    await lilcaddie('bundle', 'check', range());

    // Assert
    expect({
      refs: git('for-each-ref'),
      status: git('status', '--porcelain'),
      events: eventsRecorded(),
    }).toEqual(before);
  });
});
