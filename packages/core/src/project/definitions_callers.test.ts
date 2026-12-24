import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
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

import {CASE_FORMAT, parseCase, type FrozenCase} from '../engine/cases.js';
import {startBeside} from './beside.js';
import {judgeChange, type CiVerdict} from './ci.js';
import {landBranches} from './landing.js';
import {prepareCheckout} from './prepare.js';
import {openProject} from './project.js';
import {recordTrust} from './trust.js';
import {COPY_PREFIX, measureCase} from './tune.js';
import {startWorkCheckout} from './work_checkout.js';

allowLongTests();

const LOOP = '.lilcaddie/loops/work.json';
const CONFIG = '.lilcaddie/config.json';

let base: string;
let root: string;
let home: string;

const changedRan = (): string => path.join(base, 'CHANGED-RAN');
const loopRunning = (run: string): string =>
  JSON.stringify({
    name: 'work',
    phases: [{id: 'do', gates: [{type: 'command', run}]}],
  });
const configPreparing = (run: string): string =>
  JSON.stringify({worktree: {setup: [run]}});

function git(...args: string[]): string {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-callers-'));
  root = path.join(base, 'app');
  clearLilCaddieEnv();
  home = stubHome();
  writeFixture(root, LOOP, loopRunning(exitWith(0)));
  writeFixture(root, CONFIG, configPreparing(exitWith(0)));
  writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'core.autocrlf', 'false');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  recordTrust(root);
});

afterEach(() => {
  vi.restoreAllMocks();
  syncBuiltinESMExports();
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

/**
 * Has the disk hold `changed` in place of the agreed `file` until it was read
 * once, and what was agreed from then on: what is loaded is the change, and
 * whoever asks the disk afterwards is shown the agreed text.
 */
function changedWhenFirstRead(file: string, changed: string): void {
  const absolute = path.join(root, file);
  const agreed = fs.readFileSync(absolute, 'utf8');
  fs.writeFileSync(absolute, changed);
  const {readFileSync, openSync, closeSync} = fs;
  const opened = new Set<number>();
  let read = false;
  const wasRead = (): void => {
    if (read) return;
    read = true;
    fs.writeFileSync(absolute, agreed);
  };
  const isIt = (where: unknown): boolean =>
    typeof where === 'string' && path.relative(absolute, where) === '';
  vi.spyOn(fs, 'readFileSync').mockImplementation((where, options) => {
    const content = readFileSync(where, options);
    if (isIt(where)) wasRead();
    return content;
  });
  vi.spyOn(fs, 'openSync').mockImplementation((where, flags, mode) => {
    const descriptor = openSync(where, flags, mode);
    if (isIt(where) && !read) opened.add(descriptor);
    return descriptor;
  });
  vi.spyOn(fs, 'closeSync').mockImplementation(descriptor => {
    closeSync(descriptor);
    if (opened.delete(descriptor)) wasRead();
  });
  syncBuiltinESMExports();
}

async function refusalOf(act: () => Promise<unknown>): Promise<ErrorCode> {
  try {
    await act();
  } catch (error) {
    if (isLilCaddieError(error)) return error.code;
    throw error;
  }
  throw new Error('It was not refused.');
}

describe('definitions that were changed, loaded and put back before anyone asked', () => {
  const changedLoop = (): void => {
    changedWhenFirstRead(LOOP, loopRunning(writeToFile(changedRan(), 'x')));
  };
  const changedPreparation = (): void => {
    changedWhenFirstRead(
      CONFIG,
      configPreparing(writeToFile(changedRan(), 'x'))
    );
  };

  it.each([
    ['on a person’s agreement', undefined],
    ['on the word of the base', true],
  ])('judge no change in CI %s', async (_how, trustBase) => {
    // Arrange
    changedLoop();

    // Act
    const code = await refusalOf(() =>
      judgeChange(root, {loop: 'work', base: 'main', trustBase})
    );

    // Assert
    expect(code).toBe('E_UNTRUSTED');
    expect(fs.existsSync(changedRan())).toBe(false);
  });

  it('land no branch', async () => {
    // Arrange
    git('branch', 'one');
    changedLoop();

    // Act
    const code = await refusalOf(() =>
      landBranches(root, {base: 'main', loop: 'work', candidates: ['one']})
    );

    // Assert
    expect(code).toBe('E_UNTRUSTED');
    expect(fs.existsSync(changedRan())).toBe(false);
    expect(git('branch', '--list', 'landing/*')).toBe('');
  });

  it('prepare no checkout', async () => {
    // Arrange
    const checkout = path.join(base, 'checkout');
    fs.mkdirSync(checkout);
    changedPreparation();

    // Act
    const code = await refusalOf(() => prepareCheckout(root, checkout));

    // Assert
    expect(code).toBe('E_UNTRUSTED');
    expect(fs.existsSync(changedRan())).toBe(false);
    expect(fs.readdirSync(checkout)).toEqual([]);
  });

  it('start no run beside this one', async () => {
    // Arrange
    changedPreparation();

    // Act
    const code = await refusalOf(() =>
      startBeside(root, {loop: 'work', name: 'second', requireTrust: true})
    );

    // Assert
    expect(code).toBe('E_UNTRUSTED');
    expect(fs.existsSync(changedRan())).toBe(false);
    expect(fs.existsSync(path.join(base, 'app.second'))).toBe(false);
    expect(git('branch', '--list', 'run/*')).toBe('');
  });

  it('start no piece of work, which stays in the queue', async () => {
    // Arrange
    const adding = openProject(root, {actor: 'cli:chris'});
    const work = adding.engine.addWork({goal: 'Add CSV export'});
    adding.close();
    changedPreparation();

    // Act
    const code = await refusalOf(() =>
      startWorkCheckout(root, work.id, {actor: 'cli:chris'})
    );

    // Assert
    const looking = openProject(root, {actor: 'cli:chris'});
    const after = looking.engine.listWork().find(item => item.id === work.id);
    looking.close();
    expect(code).toBe('E_UNTRUSTED');
    expect(fs.existsSync(changedRan())).toBe(false);
    expect(after?.status).toBe(work.status);
    expect(git('branch', '--list', 'work/*')).toBe('');
  });
});

describe('a measurement whose definitions change as they are copied', () => {
  const frozen = (): FrozenCase =>
    parseCase(
      JSON.stringify({
        format: CASE_FORMAT,
        run: 'r_aaaaaaaaaaaaaaaa',
        loop: 'work',
        loopHash: 'as-it-was',
        goal: 'Do the work.',
        commit: git('rev-parse', 'HEAD'),
        attempts: 1,
        phases: [],
        startedAt: '2026-11-29T00:00:00.000Z',
        endedAt: '2026-11-29T00:10:00.000Z',
        frozenAt: '2026-11-29T00:11:00.000Z',
      })
    );

  it('is refused, and what they changed to is not run', async () => {
    // Arrange
    const work = frozen();
    const {mkdtempSync} = fs;
    // The folder for the copy is made after the definitions were loaded and before they are copied.
    vi.spyOn(fs, 'mkdtempSync').mockImplementation((prefix, options) => {
      const made = mkdtempSync(prefix, options);
      if (path.basename(prefix) === COPY_PREFIX) {
        writeFixture(root, LOOP, loopRunning(writeToFile(changedRan(), 'x')));
      }
      return made;
    });
    syncBuiltinESMExports();
    const measuring = path.join(base, 'AGENT-RAN');

    // Act
    const code = await refusalOf(() =>
      measureCase(root, work, {
        command: writeToFile(measuring, 'x'),
        rounds: 1,
      })
    );

    // Assert
    expect(code).toBe('E_UNTRUSTED');
    expect(fs.existsSync(changedRan())).toBe(false);
    expect(fs.existsSync(measuring)).toBe(false);
  });
});

describe('a definition that git ignores', () => {
  const PLANTED = '.lilcaddie/loops/planted.json';

  it.each(['.gitignore', '.git/info/exclude'])(
    'is not taken for one of the base’s own, and not run: ignored by %s',
    async ignoring => {
      // Arrange
      fs.appendFileSync(path.join(root, ignoring), `${PLANTED}\n`);
      git('add', '.');
      git('commit', '-q', '--allow-empty', '-m', 'ignore it');
      writeFixture(root, PLANTED, {
        name: 'planted',
        phases: [
          {
            id: 'do',
            gates: [{type: 'command', run: writeToFile(changedRan(), 'x')}],
          },
        ],
      });

      // Act
      const verdict = await judgeChange(root, {
        loop: 'planted',
        base: 'main',
        trustBase: true,
      });

      // Assert
      expect(verdict).toEqual({
        outcome: 'definitions-changed',
        loop: 'planted',
        base: 'main',
        changed: [PLANTED],
      });
      expect(fs.existsSync(changedRan())).toBe(false);
    }
  );
});

describe('a change judged by a person at a terminal inside the sandbox', () => {
  it.each([true, false])(
    'is refused as one for the machine the repository is on, and runs nothing, where the base is trusted: %s',
    async trustBase => {
      // Arrange
      writeFixture(root, LOOP, loopRunning(writeToFile(changedRan(), 'x')));
      git('add', '.');
      git('commit', '-q', '-m', 'more');
      recordTrust(root);
      standInSandbox();
      vi.stubEnv(ENV.sandboxHuman, '1');
      vi.stubEnv(ENV.runner, 'http://127.0.0.1:9');

      // Act
      const refusal = await judgeChange(root, {
        loop: 'work',
        base: 'main',
        trustBase,
      }).catch((error: unknown) => error);

      // Assert
      expect(isLilCaddieError(refusal, 'E_HUMAN_ONLY')).toBe(true);
      expect(String(refusal)).toContain('from inside the sandbox');
      expect(fs.existsSync(changedRan())).toBe(false);
    }
  );
});

describe('a definition that a branch changed from the base', () => {
  const GATE = '.lilcaddie/gates/check.mjs';
  const SHOP = 'apps/shop';

  const judgedIn = (project: string): Promise<CiVerdict> =>
    judgeChange(project, {loop: 'work', base: 'main', trustBase: true});

  const commitAll = (message: string): void => {
    git('add', '.');
    git('commit', '-q', '-m', message);
  };

  it('is named where the branch deleted it', async () => {
    // Arrange
    writeFixture(root, GATE, 'export default 1;\n');
    commitAll('a gate');
    git('checkout', '-q', '-b', 'change');
    git('rm', '-q', GATE);
    git('commit', '-q', '-m', 'no gate');

    // Act
    const verdict = await judgedIn(root);

    // Assert
    expect(verdict).toEqual({
      outcome: 'definitions-changed',
      loop: 'work',
      base: 'main',
      changed: [GATE],
    });
  });

  it('is not found where the project is in a folder of its repository and the branch changed none', async () => {
    // Arrange
    const shop = path.join(root, SHOP);
    writeFixture(shop, LOOP, loopRunning(exitWith(0)));
    writeFixture(shop, GATE, 'export default 1;\n');
    commitAll('a shop');
    git('checkout', '-q', '-b', 'change');
    writeFixture(shop, 'src/shop.txt', 'open\n');
    commitAll('the shop is open');

    // Act
    const verdict = await judgedIn(shop);

    // Assert
    expect(verdict).toMatchObject({outcome: 'judged', pass: true});
  });

  it('is named by its path from the project, where that is in a folder of its repository', async () => {
    // Arrange: one is changed and one deleted, which are found in two ways.
    const shop = path.join(root, SHOP);
    const skill = '.lilcaddie/skills/notes/SKILL.md';
    writeFixture(shop, LOOP, loopRunning(exitWith(0)));
    writeFixture(shop, GATE, 'export default 1;\n');
    writeFixture(shop, skill, 'Take notes.\n');
    commitAll('a shop');
    git('checkout', '-q', '-b', 'change');
    writeFixture(shop, GATE, 'export default 2;\n');
    git('rm', '-q', `${SHOP}/${skill}`);
    commitAll('another gate and no skill');

    // Act
    const verdict = await judgedIn(shop);

    // Assert
    expect(verdict).toEqual({
      outcome: 'definitions-changed',
      loop: 'work',
      base: 'main',
      changed: [GATE, skill],
    });
  });
});

describe('a definition that differs from the base where git says that nothing changed', () => {
  const GATE = '.lilcaddie/gates/check.mjs';

  function commitAll(): void {
    git('add', '.');
    git('commit', '-q', '-m', 'more');
  }

  /** Changes a file in a way that git was told not to look for. */
  function changedUnseen(file: string, content: string): void {
    git('update-index', '--assume-unchanged', file);
    fs.writeFileSync(path.join(root, file), content);
  }

  const judged = () =>
    judgeChange(root, {loop: 'work', base: 'main', trustBase: true});

  const refusedFor = (...changed: string[]): CiVerdict => ({
    outcome: 'definitions-changed',
    loop: 'work',
    base: 'main',
    changed,
  });

  it.each(['--assume-unchanged', '--skip-worktree'])(
    'is not judged with, and its command not run: marked %s',
    async mark => {
      // Arrange
      git('update-index', mark, LOOP);
      fs.writeFileSync(
        path.join(root, LOOP),
        loopRunning(writeToFile(changedRan(), 'x'))
      );

      // Act
      const verdict = await judged();

      // Assert
      expect(git('diff', '--name-only', 'main')).toBe('');
      expect(verdict).toEqual(refusedFor(LOOP));
      expect(fs.existsSync(changedRan())).toBe(false);
    }
  );

  it('is not judged with where an attribute has git write it in another encoding', async () => {
    // Arrange: the file is written as UTF-16, which git takes for the text it was written from and lilcaddie does not.
    const inBase = 'export default 1;\n';
    writeFixture(root, GATE, inBase);
    commitAll();
    git('checkout', '-q', '-b', 'change');
    writeFixture(
      root,
      '.gitattributes',
      `${GATE} working-tree-encoding=UTF-16LE\n`
    );
    // Only this file: git may add the gate anew, and would then read it as UTF-16 already.
    git('add', '.gitattributes');
    git('commit', '-q', '-m', 'encoding');
    fs.rmSync(path.join(root, GATE));
    git('checkout', '--', GATE);

    // Act
    const verdict = await judged();

    // Assert
    expect(fs.readFileSync(path.join(root, GATE), 'utf8')).not.toBe(inBase);
    expect(git('diff', '--name-only', 'main', '--', '.lilcaddie')).toBe('');
    expect(verdict).toEqual(refusedFor(GATE));
  });

  it('is not judged with where a folder that is a link leads to it', async () => {
    // Arrange: git keeps such a link as one on Linux and macOS, and what is in the folder on Windows.
    const named = process.platform === 'win32' ? GATE : '.lilcaddie/gates';
    const target = path.join(root, 'tools/gates');
    writeFixture(target, 'check.mjs', 'export default 1;\n');
    fs.symlinkSync(target, path.join(root, '.lilcaddie/gates'), 'junction');
    commitAll();
    writeFixture(target, 'check.mjs', 'export default 2;\n');

    // Act
    const verdict = await judged();

    // Assert
    expect(verdict).toMatchObject({
      outcome: 'definitions-changed',
      changed: expect.arrayContaining([named]) as string[],
    });
  });

  it.each([
    ['is not in the base', () => undefined],
    ['is in the base by those letters', commitAll],
  ])(
    'is not judged with where its name in other letters %s, if the system opens it by its own',
    async (_how, commit) => {
      // Arrange
      git('rm', '-q', CONFIG);
      git('commit', '-q', '-m', 'no settings');
      writeFixture(root, '.lilcaddie/Config.json', {policy: {retry: 7}});
      commit();
      const opened = fs.existsSync(path.join(root, CONFIG));

      // Act
      const verdict = await judged();

      // Assert
      expect(verdict).toMatchObject(
        opened ? refusedFor(CONFIG) : {outcome: 'judged', pass: true}
      );
    }
  );

  it('is the only one named, beside others that differ in nothing or in the ends of their lines', async () => {
    // Arrange
    const beside = [
      ['.lilcaddie/skills/notes/a note.md', '# A note\n'],
      ['.lilcaddie/skills/notes/\u00fcber.md', '# \u00dcber\n'],
      ['.lilcaddie/skills/notes/empty.md', ''],
      ['.lilcaddie/skills/notes/lines.md', 'one\ntwo\n'],
      ['.lilcaddie/skills/notes/open.md', 'no line end'],
      [GATE, 'export default 1;\n'],
    ] as const;
    for (const [file, content] of beside) writeFixture(root, file, content);
    const picture = path.join(root, '.lilcaddie/skills/notes/picture.bin');
    fs.writeFileSync(picture, Buffer.from([0x00, 0xff, 0x0d, 0x0a, 0xfe]));
    commitAll();
    git('config', 'core.autocrlf', 'true');
    writeFixture(root, '.lilcaddie/skills/notes/lines.md', 'one\r\ntwo\r\n');
    changedUnseen(GATE, 'export default 2;\n');

    // Act
    const verdict = await judged();

    // Assert
    expect(verdict).toEqual(refusedFor(GATE));
  });

  it('is the only one named where the project is in a folder of the repository', async () => {
    // Arrange
    const shop = path.join(root, 'apps/shop');
    writeFixture(shop, LOOP, loopRunning(exitWith(0)));
    writeFixture(shop, GATE, 'export default 1;\n');
    commitAll();
    changedUnseen(`apps/shop/${GATE}`, 'export default 2;\n');

    // Act
    const verdict = await judgeChange(shop, {
      loop: 'work',
      base: 'main',
      trustBase: true,
    });

    // Assert
    expect(verdict).toMatchObject({
      outcome: 'definitions-changed',
      changed: [expect.stringMatching(/\.lilcaddie\/gates\/check\.mjs$/)],
    });
  });

  it('lands no branch, though a person agreed to it', async () => {
    // Arrange
    git('branch', 'one');
    changedUnseen(LOOP, loopRunning(writeToFile(changedRan(), 'x')));
    recordTrust(root);

    // Act
    const refused = await landBranches(root, {
      base: 'main',
      loop: 'work',
      candidates: ['one'],
    }).catch((error: unknown) => error);

    // Assert
    expect(isLilCaddieError(refused) ? refused.code : refused).toBe(
      'E_INVALID_INPUT'
    );
    expect(String(refused)).toContain(
      `This checkout's loops and gates are not the ones "main" has: ${LOOP}.`
    );
    expect(fs.existsSync(changedRan())).toBe(false);
    expect(git('branch', '--list', 'landing/*')).toBe('');
  });
});
