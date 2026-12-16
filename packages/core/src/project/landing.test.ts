import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError, type ErrorCode} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  standInSandbox,
  stubHome,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {
  finishedWorkBranches,
  landBranches,
  type LandingJudgement,
  type LandingOptions,
} from './landing.js';
import {removeScratchWorktree} from '../orchestrator/worktree.js';
import {recordTrust} from './trust.js';

allowLongTests();

const NO_BAD_FILE =
  process.platform === 'win32'
    ? 'if exist bad.txt exit 1'
    : 'test ! -e bad.txt';
const LANDING = 'landing/20260102-030405';

let root: string;
let home: string;

function git(...args: string[]): string {
  return execFileSync('git', args, {cwd: root, encoding: 'utf8'}).trim();
}

function branch(name: string, files: Readonly<Record<string, string>>): void {
  git('checkout', '-q', '-b', name, 'main');
  for (const [file, content] of Object.entries(files)) {
    writeFixture(root, file, content);
  }
  git('add', '.');
  git('commit', '-q', '-m', name);
  git('checkout', '-q', 'main');
}

const rev = (name: string): string => git('rev-parse', `refs/heads/${name}`);

const landingBranches = (): string =>
  git('branch', '--list', 'landing/*', '--format=%(refname:short)');

const worktrees = (): number =>
  git('worktree', 'list', '--porcelain')
    .split('\n')
    .filter(line => line.startsWith('worktree ')).length;

const filesOf = (name: string): string[] =>
  git('ls-tree', '-r', '--name-only', `refs/heads/${name}`)
    .split('\n')
    .filter(file => !file.startsWith('.lilcaddie/'));

const land = (
  candidates: readonly string[],
  options: Partial<LandingOptions> = {}
) => landBranches(root, {base: 'main', loop: 'change', candidates, ...options});

async function refusal(
  act: () => Promise<unknown>
): Promise<{code: ErrorCode | null; message: string}> {
  try {
    await act();
  } catch (error) {
    return isLilCaddieError(error)
      ? {code: error.code, message: error.message}
      : {code: null, message: String(error)};
  }
  return {code: null, message: 'nothing was refused'};
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-landing-'));
  clearLilCaddieEnv();
  home = stubHome();
  vi.stubEnv(ENV.now, '2026-01-02T03:04:05.000Z');
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'test');
  git('config', 'user.email', 'test@example.invalid');
  writeFixture(root, '.lilcaddie/loops/change.json', {
    name: 'change',
    phases: [
      {
        id: 'build',
        gates: [{id: 'clean', type: 'command', run: NO_BAD_FILE}],
      },
    ],
  });
  writeFixture(root, 'shared.txt', 'base\n');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  recordTrust(root);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe('landBranches', () => {
  it('leaves a landing branch holding every candidate when the gates pass on the combination', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});
    branch('two', {'two.txt': '2\n'});
    const judgements: LandingJudgement[] = [];

    // Act
    const landing = await land(['one', 'two'], {
      onJudged: judgement => {
        judgements.push(judgement);
      },
    });

    // Assert
    expect(landing).toEqual({
      outcome: 'landed',
      base: 'main',
      branch: LANDING,
      commit: rev(LANDING),
      candidates: [
        {name: 'one', outcome: 'landed', failed: []},
        {name: 'two', outcome: 'landed', failed: []},
      ],
      failed: [],
      judged: 2,
      limit: 6,
      ms: 0,
    });
    expect(filesOf(LANDING)).toEqual(['one.txt', 'shared.txt', 'two.txt']);
    expect(judgements).toEqual([
      {count: 1, candidates: [], pass: true},
      {count: 2, candidates: ['one', 'two'], pass: true},
    ]);
  });

  it('leaves the base, every candidate and the folder the person works in where they were', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});
    branch('bad', {'bad.txt': 'x\n'});
    const before = [rev('main'), rev('one'), rev('bad')];

    // Act
    await land(['one', 'bad']);

    // Assert
    expect([rev('main'), rev('one'), rev('bad')]).toEqual(before);
    expect(git('rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
    expect(git('status', '--porcelain')).toBe('');
    expect(fs.existsSync(path.join(root, 'one.txt'))).toBe(false);
  });

  it('removes the place it worked in when the landing is over', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});

    // Act
    await land(['one']);

    // Assert
    expect(worktrees()).toBe(1);
  });

  it('leaves out a candidate that conflicts, saying so, and goes on with the rest', async () => {
    // Arrange
    branch('one', {'shared.txt': 'one\n'});
    branch('two', {'shared.txt': 'two\n'});
    branch('three', {'three.txt': '3\n'});

    // Act
    const landing = await land(['one', 'two', 'three']);

    // Assert
    expect(landing.outcome).toBe('some-landed');
    expect(landing.candidates).toEqual([
      {name: 'one', outcome: 'landed', failed: []},
      {name: 'two', outcome: 'conflicts', failed: []},
      {name: 'three', outcome: 'landed', failed: []},
    ]);
    expect(landing.judged).toBe(2);
    expect(git('show', `refs/heads/${LANDING}:shared.txt`)).toBe('one');
    expect(filesOf(LANDING)).toEqual(['shared.txt', 'three.txt']);
  });

  it('finds the candidate the gates fail on and lands the others', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});
    branch('bad', {'bad.txt': 'x\n'});
    branch('three', {'three.txt': '3\n'});
    const judgements: LandingJudgement[] = [];

    // Act
    const landing = await land(['one', 'bad', 'three'], {
      onJudged: judgement => {
        judgements.push(judgement);
      },
    });

    // Assert
    expect(landing).toEqual({
      outcome: 'some-landed',
      base: 'main',
      branch: LANDING,
      commit: rev(LANDING),
      candidates: [
        {name: 'one', outcome: 'landed', failed: []},
        {name: 'bad', outcome: 'fails-gates', failed: ['clean']},
        {name: 'three', outcome: 'landed', failed: []},
      ],
      failed: [],
      judged: 6,
      limit: 8,
      ms: 0,
    });
    expect(filesOf(LANDING)).toEqual(['one.txt', 'shared.txt', 'three.txt']);
    expect(judgements).toEqual([
      {count: 1, candidates: [], pass: true},
      {count: 2, candidates: ['one', 'bad', 'three'], pass: false},
      {count: 3, candidates: ['one', 'bad'], pass: false},
      {count: 4, candidates: ['one'], pass: true},
      {count: 5, candidates: ['one', 'bad'], pass: false},
      {count: 6, candidates: ['one', 'three'], pass: true},
    ]);
  });

  it('leaves no landing branch when no candidate can be landed', async () => {
    // Arrange
    branch('bad', {'bad.txt': 'x\n'});

    // Act
    const landing = await land(['bad']);

    // Assert
    expect(landing).toEqual({
      outcome: 'none-landed',
      base: 'main',
      branch: null,
      commit: null,
      candidates: [{name: 'bad', outcome: 'fails-gates', failed: ['clean']}],
      failed: [],
      judged: 2,
      limit: 4,
      ms: 0,
    });
    expect(landingBranches()).toBe('');
    expect(worktrees()).toBe(1);
  });

  it('stops before combining anything when the gates fail on the base alone', async () => {
    // Arrange
    writeFixture(root, 'bad.txt', 'x\n');
    git('add', '.');
    git('commit', '-q', '-m', 'a base that does not pass');
    branch('one', {'one.txt': '1\n'});

    // Act
    const landing = await land(['one']);

    // Assert
    expect(landing).toEqual({
      outcome: 'base-fails',
      base: 'main',
      branch: null,
      commit: null,
      candidates: [{name: 'one', outcome: 'not-judged', failed: []}],
      failed: ['clean'],
      judged: 1,
      limit: 4,
      ms: 0,
    });
    expect(landingBranches()).toBe('');
    expect(worktrees()).toBe(1);
  });

  it('runs the preparing command in the place it works in, before the base is judged', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});

    // Act
    const landing = await land(['one'], {
      prepare: writeToFile('bad.txt', 'prepared'),
    });

    // Assert
    expect(landing.outcome).toBe('base-fails');
    expect(landing.judged).toBe(1);
    expect(fs.existsSync(path.join(root, 'bad.txt'))).toBe(false);
  });

  it('stops with nothing landed when the preparing command fails', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});

    // Act
    const landing = await land(['one'], {prepare: exitWith(3)});

    // Assert
    expect(landing).toEqual({
      outcome: 'prepare-failed',
      base: 'main',
      branch: null,
      commit: null,
      candidates: [{name: 'one', outcome: 'not-judged', failed: []}],
      failed: [],
      judged: 0,
      limit: 4,
      ms: 0,
    });
    expect(landingBranches()).toBe('');
    expect(worktrees()).toBe(1);
  });

  it('lands 12 candidates', async () => {
    // Arrange
    const names = Array.from({length: 12}, (_, index) => `c${index + 1}`);
    for (const name of names) git('branch', name, 'main');

    // Act
    const landing = await land(names);

    // Assert
    expect(landing.outcome).toBe('landed');
    expect(landing.candidates.map(candidate => candidate.name)).toEqual(names);
    expect(landing.limit).toBe(26);
  });

  it('refuses 13 candidates, naming the limit, with nothing made', async () => {
    // Arrange
    const names = Array.from({length: 13}, (_, index) => `c${index + 1}`);
    for (const name of names) git('branch', name, 'main');

    // Act
    const refused = await refusal(() => land(names));

    // Assert
    expect(refused.code).toBe('E_INVALID_INPUT');
    expect(refused.message).toContain('12');
    expect(landingBranches()).toBe('');
    expect(worktrees()).toBe(1);
  });

  it('refuses a candidate that is not a branch of this repository, naming it, with nothing made', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});

    // Act
    const refused = await refusal(() => land(['one', 'nowhere']));

    // Assert
    expect(refused.code).toBe('E_INVALID_INPUT');
    expect(refused.message).toContain('nowhere');
    expect(landingBranches()).toBe('');
    expect(worktrees()).toBe(1);
  });

  it('refuses a base that is not a branch of this repository, naming it', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});

    // Act
    const refused = await refusal(() => land(['one'], {base: 'elsewhere'}));

    // Assert
    expect(refused.code).toBe('E_INVALID_INPUT');
    expect(refused.message).toContain('elsewhere');
    expect(landingBranches()).toBe('');
  });

  it('refuses a candidate whose name git would read as an option', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});

    // Act
    const refused = await refusal(() => land(['one', '--upload-pack=x']));

    // Assert
    expect(refused.code).toBe('E_INVALID_INPUT');
    expect(landingBranches()).toBe('');
    expect(worktrees()).toBe(1);
  });

  it('refuses a candidate named twice', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});

    // Act
    const refused = await refusal(() => land(['one', 'one']));

    // Assert
    expect(refused.code).toBe('E_INVALID_INPUT');
    expect(landingBranches()).toBe('');
  });

  it('refuses when a branch of the landing branch’s name already exists, naming it, with nothing made', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});
    git('branch', LANDING, 'main');
    const before = rev(LANDING);

    // Act
    const refused = await refusal(() => land(['one']));

    // Assert
    expect(refused.code).toBe('E_INVALID_INPUT');
    expect(refused.message).toContain(LANDING);
    expect(rev(LANDING)).toBe(before);
    expect(worktrees()).toBe(1);
  });

  it('refuses an agent, with nothing made', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const refused = await refusal(() => land(['one']));

    // Assert
    expect(refused.code).toBe('E_HUMAN_ONLY');
    expect(landingBranches()).toBe('');
    expect(worktrees()).toBe(1);
  });

  it('refuses to land where a candidate changes the definitions of the gates, naming it', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});
    branch('lenient', {
      '.lilcaddie/loops/change.json': JSON.stringify({
        name: 'change',
        phases: [
          {id: 'build', gates: [{id: 'clean', type: 'command', run: 'exit 0'}]},
        ],
      }),
      'bad.txt': 'x\n',
    });

    // Act
    const refused = await refusal(() => land(['one', 'lenient']));

    // Assert
    expect(refused.code).toBe('E_INVALID_INPUT');
    expect(refused.message).toContain('lenient');
    expect(landingBranches()).toBe('');
    expect(worktrees()).toBe(1);
  });

  it('refuses where the definitions are not trusted, with nothing run', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});
    vi.stubEnv(ENV.home, path.join(home, 'another-home'));

    // Act
    const refused = await refusal(() =>
      land(['one'], {prepare: writeToFile('ran.txt', 'ran')})
    );

    // Assert
    expect(refused.code).toBe('E_UNTRUSTED');
    expect(landingBranches()).toBe('');
    expect(worktrees()).toBe(1);
  });

  it('refuses a loop the repository does not have', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});

    // Act
    const refused = await refusal(() => land(['one'], {loop: 'missing'}));

    // Assert
    expect(refused.code).toBe('E_NOT_FOUND');
    expect(landingBranches()).toBe('');
  });
});

describe('landBranches, where it cannot go on', () => {
  it('refuses behind the sandbox’s runner, with nothing made', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});
    standInSandbox();
    vi.stubEnv(ENV.sandboxHuman, '1');
    vi.stubEnv(ENV.runner, 'http://127.0.0.1:9');

    // Act
    const refused = await refusal(() => land(['one']));

    // Assert
    expect(refused.code).toBe('E_HUMAN_ONLY');
    expect(refused.message).toContain('sandbox');
    expect(landingBranches()).toBe('');
    expect(worktrees()).toBe(1);
  });

  it('refuses when this checkout’s definitions are not the ones the base has, naming the file', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});
    writeFixture(root, '.lilcaddie/loops/change.json', {
      name: 'change',
      phases: [
        {id: 'build', gates: [{id: 'clean', type: 'command', run: 'exit 0'}]},
      ],
    });
    recordTrust(root);

    // Act
    const refused = await refusal(() => land(['one']));

    // Assert
    expect(refused.code).toBe('E_INVALID_INPUT');
    expect(refused.message).toContain('.lilcaddie/loops/change.json');
    expect(landingBranches()).toBe('');
    expect(worktrees()).toBe(1);
  });

  it('leaves no branch and no place it worked in when a merge fails for a reason other than a conflict', async () => {
    // Arrange
    branch('one', {'one.txt': '1\n'});
    git('config', 'user.name', '');
    git('config', 'user.email', '');

    // Act
    const refused = await refusal(() => land(['one']));

    // Assert
    expect(refused.code).toBe('E_LILCADDIE');
    expect(refused.message).toContain('Nothing was landed');
    expect(landingBranches()).toBe('');
    expect(worktrees()).toBe(1);
  });
});

describe('finishedWorkBranches', () => {
  it('takes the branches of work marked done whose branch exists, in the order given', () => {
    // Arrange
    git('branch', 'sandbox/w_1', 'main');
    git('branch', 'work/w_3', 'main');
    git('branch', 'sandbox/w_2', 'main');
    git('branch', 'sandbox/w_5', 'main');
    git('branch', 'work/w_5', 'main');
    const work = [
      {id: 'w_1', status: 'done'},
      {id: 'w_2', status: 'open'},
      {id: 'w_3', status: 'done'},
      {id: 'w_4', status: 'done'},
      {id: 'w_5', status: 'done'},
    ] as const;

    // Act
    const branches = finishedWorkBranches(root, work);

    // Assert
    expect(branches).toEqual(['sandbox/w_1', 'work/w_3', 'sandbox/w_5']);
  });

  it('takes at most 12', () => {
    // Arrange
    const work = Array.from({length: 13}, (_, index) => ({
      id: `w_${index + 1}`,
      status: 'done' as const,
    }));
    for (const item of work) git('branch', `sandbox/${item.id}`, 'main');

    // Act
    const branches = finishedWorkBranches(root, work);

    // Assert
    expect(branches).toEqual(
      work.slice(0, 12).map(item => `sandbox/${item.id}`)
    );
  });
});

describe('removeScratchWorktree', () => {
  it('answers that the folder is gone, without throwing, when it was never there', () => {
    // Arrange
    const folder = path.join(root, 'no-such-place');

    // Act
    const gone = removeScratchWorktree(root, folder);

    // Assert
    expect(gone).toBe(true);
    expect(worktrees()).toBe(1);
  });
});

describe('a landing in a repository that says how to prepare a checkout', () => {
  it('runs the stated preparation commands in the place it works in when no preparing command is named', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [writeToFile('bad.txt', 'prepared')]},
    });
    git('add', '.');
    git('commit', '-q', '-m', 'preparation');
    recordTrust(root);
    branch('one', {'one.txt': '1\n'});

    // Act
    const landing = await land(['one']);

    // Assert
    expect(landing.outcome).toBe('base-fails');
  });

  it('runs only the preparing command named, not the stated ones', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [writeToFile('bad.txt', 'prepared')]},
    });
    git('add', '.');
    git('commit', '-q', '-m', 'preparation');
    recordTrust(root);
    branch('one', {'one.txt': '1\n'});

    // Act
    const landing = await land(['one'], {
      prepare: writeToFile('ran.txt', 'ran'),
    });

    // Assert
    expect(landing.outcome).toBe('landed');
  });

  it('runs the preparing command named in place of the stated ones', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [writeToFile('stated.txt', 'stated')]},
    });
    git('add', '.');
    git('commit', '-q', '-m', 'preparation');
    recordTrust(root);
    branch('one', {'one.txt': '1\n'});

    // Act
    const landing = await land(['one'], {prepare: exitWith(3)});

    // Assert
    expect([landing.outcome, landingBranches()]).toEqual([
      'prepare-failed',
      '',
    ]);
  });

  it('stops with nothing landed when a stated preparation command fails', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: [exitWith(3)]},
    });
    git('add', '.');
    git('commit', '-q', '-m', 'preparation');
    recordTrust(root);
    branch('one', {'one.txt': '1\n'});

    // Act
    const landing = await land(['one']);

    // Assert
    expect([landing.outcome, landing.branch, landingBranches()]).toEqual([
      'prepare-failed',
      null,
      '',
    ]);
  });
});
