import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  plantRepository,
  writeFixture,
} from '@lilcaddie/testing';

import {parseLoop, type Loop} from '../loop/definition.js';
import type {GateResult} from '../loop/gates.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

allowLongTests();

const PROFILE = '.lilcaddie/standards/profile.json';
const STATE = '.lilcaddie/state';
const RECORD = `${STATE}/lilcaddie.db`;
const NOT_KNOWN =
  'git could not say whether the record of what a person approved came with the repository, so its approvals of rule packs are not taken for yours.';

let base: string;
let root: string;
const stores: Store[] = [];

beforeEach(() => {
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-10T12:00:00.000Z');
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-record-'));
  root = path.join(base, 'app');
  fs.mkdirSync(root);
});

const closeStores = (): void => {
  for (const store of stores.splice(0)) store.close();
};

afterEach(() => {
  vi.unstubAllEnvs();
  closeStores();
  fs.rmSync(base, {recursive: true, force: true});
});

function gitIn(folder: string, ...args: readonly string[]): string {
  return execFileSync('git', args, {
    cwd: folder,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

/** The project in `root` with its record in `file`, as a person at a terminal uses it. */
function engineWith(file: string): Engine {
  const work = parseLoop(
    {
      name: 'work',
      phases: [
        {
          id: 'spec',
          gates: [
            {
              type: 'standards',
              stage: 'resolve',
              spec: 'spec.md',
              requireSetup: false,
            },
          ],
        },
        {id: 'done'},
      ],
    },
    'test'
  );
  const store = openStore(file);
  stores.push(store);
  return new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[work.name, work]]),
    actor: 'cli:ada',
  });
}

/** A standards profile that the record in `file` says a person approved, and nothing left open. */
async function approvedIn(file: string): Promise<void> {
  writeFixture(root, PROFILE, {profile: 'internal'});
  writeFixture(root, 'spec.md', '# Feature\n\n## Capabilities\n\n- none\n');
  await engineWith(file).recordStandardsSignoff({
    kind: 'approve',
    subject: PROFILE,
    reason: 'Read it as it stands; it says what the project holds.',
  });
  closeStores();
}

/** Moves the folder of the record to `away`, and leaves a link to there in its place. */
function linkStateTo(away: string): void {
  fs.cpSync(path.join(root, STATE), away, {recursive: true});
  fs.rmSync(path.join(root, STATE), {recursive: true});
  fs.symlinkSync(away, path.join(root, STATE), 'junction');
}

const judged = (file: string): Promise<Pick<GateResult, 'pass' | 'message'>> =>
  engineWith(file).previewStandards({stage: 'resolve', spec: 'spec.md'});

describe('a record that a link in the project leads to', () => {
  it('gives no approval where git tracks the file it leads to, outside the project’s folder', async () => {
    // Arrange
    await approvedIn(path.join(root, RECORD));
    const away = path.join(base, 'shared');
    linkStateTo(away);
    gitIn(base, 'init', '-q');
    gitIn(base, 'add', '--force', 'shared/lilcaddie.db');

    // Act
    const result = await judged(path.join(root, RECORD));

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain('is tracked by git');
  });

  it('gives no approval where git tracks the link', async () => {
    // Arrange
    await approvedIn(path.join(root, RECORD));
    linkStateTo(path.join(base, 'shared'));
    gitIn(root, 'init', '-q');
    fs.writeFileSync(path.join(base, 'target'), '../../shared');
    const target = gitIn(root, 'hash-object', '-w', path.join(base, 'target'));
    gitIn(
      root,
      'update-index',
      '--add',
      '--cacheinfo',
      `120000,${target},${STATE}`
    );

    // Act
    const result = await judged(path.join(root, RECORD));

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain(`is tracked by git (${STATE})`);
  });

  it('is believed where git tracks neither the link nor the file it leads to', async () => {
    // Arrange
    await approvedIn(path.join(root, RECORD));
    linkStateTo(path.join(base, 'shared'));
    gitIn(base, 'init', '-q');

    // Act
    const result = await judged(path.join(root, RECORD));

    // Assert
    expect(result.pass).toBe(true);
  });
});

describe('a record that is kept outside the project’s folder', () => {
  it('is believed as before, though git tracks it there', async () => {
    // Arrange
    const file = path.join(base, 'records', 'lilcaddie.db');
    await approvedIn(file);
    gitIn(base, 'init', '-q');
    gitIn(base, 'add', '--force', 'records/lilcaddie.db');

    // Act
    const result = await judged(file);

    // Assert
    expect(result.pass).toBe(true);
  });
});

describe('a record of which git cannot say whether it is tracked', () => {
  it('gives no approval in a checkout whose index is broken', async () => {
    // Arrange
    await approvedIn(path.join(root, RECORD));
    gitIn(root, 'init', '-q');
    fs.writeFileSync(path.join(root, '.git', 'index'), 'no index');

    // Act
    const result = await judged(path.join(root, RECORD));

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain(NOT_KNOWN);
  });

  it('gives no approval in a checkout where there is no git to ask', async () => {
    // Arrange
    await approvedIn(path.join(root, RECORD));
    gitIn(root, 'init', '-q');
    vi.stubEnv('PATH', base);

    // Act
    const result = await judged(path.join(root, RECORD));

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain(NOT_KNOWN);
  });

  it('gives no approval in a folder laid out as a git repository, where git is not started', async () => {
    // Arrange
    fs.rmSync(root, {recursive: true});
    const planted = plantRepository(base);
    await approvedIn(path.join(root, RECORD));

    // Act
    const result = await judged(path.join(root, RECORD));

    // Assert
    expect(planted.folder).toBe(root);
    expect(result.pass).toBe(false);
    expect(result.message).toContain(NOT_KNOWN);
    expect(planted.ran()).toBe(false);
  });

  it('is believed outside any repository, git or no git', async () => {
    // Arrange
    await approvedIn(path.join(root, RECORD));
    vi.stubEnv('PATH', base);

    // Act
    const result = await judged(path.join(root, RECORD));

    // Assert
    expect(result.pass).toBe(true);
  });
});

describe('a run whose standards gate cannot take the record', () => {
  it('is held for a person at once, with no attempt spent, since the agent cannot put it right', async () => {
    // Arrange
    const file = path.join(root, RECORD);
    await approvedIn(file);
    gitIn(root, 'init', '-q');
    gitIn(root, 'add', '--force', RECORD);
    const engine = engineWith(file);
    const run = engine.startRun('work');

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(advanced.outcome).toBe('escalated');
    expect(engine.getRun(run.id)).toMatchObject({
      status: 'escalated',
      attempt: 0,
    });
  });
});
