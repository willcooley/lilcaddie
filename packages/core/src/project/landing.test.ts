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

describe('landBranches, where a definition is not where its name says', () => {
  const REGULAR = '100644';
  const LINK = '120000';

  /** What git is to hold at a path, by its mode, or null for nothing. */
  type Entry = readonly [
    file: string,
    kept: {readonly mode: string; readonly content: string} | null,
  ];

  /**
   * A commit on `main` that holds `entries` beside what `main` has, made in an
   * index of its own: no disk that knows no links, or takes two names in other
   * letters for one, has a say in it.
   */
  function commitHolding(...entries: readonly Entry[]): string {
    const index = path.join(home, 'index');
    const run = (args: readonly string[], input = ''): string =>
      execFileSync('git', ['-c', 'core.ignorecase=false', ...args], {
        cwd: root,
        encoding: 'utf8',
        env: {...process.env, GIT_INDEX_FILE: index},
        input,
      }).trim();
    run(['read-tree', 'main']);
    for (const [file, kept] of entries) {
      if (kept === null) {
        run(['update-index', '--force-remove', file]);
        continue;
      }
      const id = run(['hash-object', '-w', '--stdin'], kept.content);
      run([
        'update-index',
        '--add',
        '--replace',
        '--cacheinfo',
        `${kept.mode},${id},${file}`,
      ]);
    }
    const tree = run(['write-tree']);
    fs.rmSync(index);
    return run(['commit-tree', tree, '-p', 'main', '-m', 'made by hand']);
  }

  const file = (content: string) => ({mode: REGULAR, content});
  const linkTo = (target: string) => ({mode: LINK, content: target});

  const branchHolding = (name: string, ...entries: readonly Entry[]): void => {
    git('branch', name, commitHolding(...entries));
  };

  const refusedFor = (candidate: string) => ({
    code: 'E_INVALID_INPUT',
    message: `Nothing was landed: ${candidate} changes the loops or gates that would judge the landing.\n→ A person reads such a change and merges it themself; then land the rest.`,
  });

  const OTHER_LOOP = JSON.stringify({name: 'other', phases: [{id: 'do'}]});

  it.each<[string, Entry]>([
    [
      'the settings, in other letters',
      ['.lilcaddie/Config.json', file('{"policy":{"retry":9}}')],
    ],
    [
      'a loop, its folder in other letters',
      ['.lilcaddie/Loops/other.json', file(OTHER_LOOP)],
    ],
    [
      'a loop, the first folder in other letters',
      ['.LilCaddie/loops/other.json', file(OTHER_LOOP)],
    ],
    [
      'a folder of definitions, in other letters, as a link',
      ['.lilcaddie/Gates', linkTo('../tools/gates')],
    ],
    [
      'the folder of them all, in other letters, as a link',
      ['.LILCADDIE', linkTo('tools')],
    ],
  ])(
    'refuses a candidate that adds %s, naming the candidate, with nothing made',
    async (_what, entry) => {
      // Arrange
      branchHolding('sly', entry);

      // Act
      const refused = await refusal(() => land(['sly']));

      // Assert
      expect(refused).toEqual(refusedFor('sly'));
      expect(landingBranches()).toBe('');
      expect(worktrees()).toBe(1);
    }
  );

  it('refuses a candidate that moves a definition to where none is looked for', async () => {
    // Arrange: git tells of such a move by the new name alone, unless it is asked not to.
    const skill = 'Take notes of what was said, and of who said it.\n';
    writeFixture(root, '.lilcaddie/skills/notes/SKILL.md', skill);
    git('add', '.');
    git('commit', '-q', '-m', 'a skill');
    recordTrust(root);
    branchHolding(
      'moves',
      ['.lilcaddie/skills/notes/SKILL.md', null],
      ['docs/notes.md', file(skill)]
    );

    // Act
    const refused = await refusal(() => land(['moves']));

    // Assert
    expect(refused).toEqual(refusedFor('moves'));
  });

  it('lands a candidate whose files are only named like definitions', async () => {
    // Arrange
    branchHolding(
      'near',
      ['.lilcaddie/loops-old/change.json', file('{}')],
      ['.lilcaddie/config.json.bak', file('{}')],
      ['.lilcaddie/notes.md', file('Notes.\n')],
      ['.lilcaddie-old/config.json', file('{}')],
      ['docs/.lilcaddie/config.json', file('{}')]
    );

    // Act
    const landing = await land(['near']);

    // Assert
    expect(landing.outcome).toBe('landed');
  });

  describe('for a project in a folder of its repository', () => {
    const SHOP = 'apps/shop';

    beforeEach(() => {
      const shop = path.join(root, SHOP);
      writeFixture(
        shop,
        '.lilcaddie/loops/change.json',
        fs.readFileSync(path.join(root, '.lilcaddie/loops/change.json'), 'utf8')
      );
      git('add', '.');
      git('commit', '-q', '-m', 'a shop');
      recordTrust(shop);
    });

    const landInShop = (candidate: string) =>
      landBranches(path.join(root, SHOP), {
        base: 'main',
        loop: 'change',
        candidates: [candidate],
      });

    it.each(['config.json', 'Config.json'])(
      'refuses a candidate that adds its %s',
      async name => {
        // Arrange
        branchHolding('sly', [`${SHOP}/.lilcaddie/${name}`, file('{}')]);

        // Act
        const refused = await refusal(() => landInShop('sly'));

        // Assert
        expect(refused).toEqual(refusedFor('sly'));
      }
    );

    it.each<[string, Entry]>([
      [
        'a file of its definitions, under that folder in other letters',
        ['apps/Shop/.lilcaddie/config.json', file('{}')],
      ],
      [
        'a link in the place of that folder, in other letters',
        ['apps/Shop', linkTo('../tools')],
      ],
    ])('refuses a candidate that adds %s', async (_what, entry) => {
      // Arrange
      branchHolding('sly', entry);

      // Act
      const refused = await refusal(() => landInShop('sly'));

      // Assert
      expect(refused).toEqual(refusedFor('sly'));
    });

    it('prepares and judges in that folder', async () => {
      // Arrange: the script is in the folder only, and passes only beside what the preparation wrote.
      const shop = path.join(root, SHOP);
      writeFixture(
        shop,
        'check.mjs',
        "import * as fs from 'node:fs';\nprocess.exit(fs.existsSync('prepared.txt') ? 0 : 1);\n"
      );
      writeFixture(shop, '.lilcaddie/loops/change.json', {
        name: 'change',
        phases: [{id: 'do', gates: [{type: 'command', run: 'node check.mjs'}]}],
      });
      git('add', '.');
      git('commit', '-q', '-m', 'a script of the shop');
      recordTrust(shop);
      branchHolding('one', [`${SHOP}/one.txt`, file('one')]);

      // Act
      const landing = await landBranches(shop, {
        base: 'main',
        loop: 'change',
        candidates: ['one'],
        prepare: writeToFile('prepared.txt', 'x'),
      });

      // Assert
      expect(landing.outcome).toBe('landed');
    });

    it('lands a candidate that changes the definitions of another project', async () => {
      // Arrange
      branchHolding('beside', ['.lilcaddie/config.json', file('{}')]);

      // Act
      const landing = await landInShop('beside');

      // Assert
      expect(landing.outcome).toBe('landed');
    });
  });

  describe('for a base that holds a link', () => {
    const UNLIKE =
      'This checkout\'s loops and gates are not the ones "main" has';

    /** Has `main` hold the link, and the disk what git writes for it where the system knows no links: a file with its target. */
    function baseWithLinkUnread(at: string, target: string): void {
      git('config', 'core.symlinks', 'false');
      git('reset', '-q', '--hard', commitHolding([at, linkTo(target)]));
    }

    it.each(['loops', 'skills'])(
      'refuses where .lilcaddie/%s is one that leads to what this checkout loaded',
      async folder => {
        // Arrange: the disk holds a folder there, as it does where the system follows links.
        const held = `.lilcaddie/${folder}`;
        const loop = fs.readFileSync(
          path.join(root, '.lilcaddie/loops/change.json'),
          'utf8'
        );
        const inside = folder === 'loops' ? 'change.json' : 'notes/more.md';
        const text = folder === 'loops' ? loop : 'More.\n';
        const entries: readonly Entry[] = [
          ...(folder === 'loops'
            ? [['.lilcaddie/loops/change.json', null] as const]
            : []),
          [held, linkTo(`../tools/${folder}`)],
          [`tools/${folder}/${inside}`, file(text)],
        ];
        git('update-ref', 'refs/heads/main', commitHolding(...entries));
        writeFixture(root, `${held}/${inside}`, text);
        recordTrust(root);
        git('branch', 'one', 'main');

        // Act
        const refused = await refusal(() => land(['one']));

        // Assert
        expect(refused.code).toBe('E_INVALID_INPUT');
        expect(refused.message).toContain(UNLIKE);
        expect(landingBranches()).toBe('');
        expect(worktrees()).toBe(1);
      }
    );

    it.each([
      'gates',
      'artifacts',
      'skills',
      'commands',
      'gate-tests',
      'Skills',
    ])(
      'refuses where .lilcaddie/%s is one that this checkout could not follow',
      async folder => {
        // Arrange
        baseWithLinkUnread(`.lilcaddie/${folder}`, `../tools/${folder}`);
        recordTrust(root);
        git('branch', 'one', 'main');

        // Act
        const refused = await refusal(() => land(['one']));

        // Assert
        expect(refused.code).toBe('E_INVALID_INPUT');
        expect(refused.message).toContain(UNLIKE);
        expect(landingBranches()).toBe('');
        expect(worktrees()).toBe(1);
      }
    );

    it('refuses where .lilcaddie is one', async () => {
      // Arrange
      const loop = fs.readFileSync(
        path.join(root, '.lilcaddie/loops/change.json'),
        'utf8'
      );
      git(
        'update-ref',
        'refs/heads/main',
        commitHolding(
          ['.lilcaddie/loops/change.json', null],
          ['.lilcaddie', linkTo('agent')],
          ['agent/loops/change.json', file(loop)]
        )
      );
      git('branch', 'one', 'main');

      // Act
      const refused = await refusal(() => land(['one']));

      // Assert
      expect(refused.code).toBe('E_INVALID_INPUT');
      expect(refused.message).toContain(UNLIKE);
      expect(landingBranches()).toBe('');
      expect(worktrees()).toBe(1);
    });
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
