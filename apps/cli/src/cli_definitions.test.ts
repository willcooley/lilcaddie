import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {recordTrust} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  fileLinksCanBeMade,
  stubHome,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {EXIT_ERROR} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

const LOOP = '.lilcaddie/loops/work.json';
const GATE = '.lilcaddie/gates/check.mjs';
const CASE = 'r_aaaaaaaaaaaaaaaa';

let base: string;
let root: string;
let home: string;

const changedRan = (): string => path.join(base, 'CHANGED-RAN');
const agentRan = (): string => path.join(base, 'AGENT-RAN');
const loopRunning = (run: string): string =>
  JSON.stringify({
    name: 'work',
    phases: [{id: 'do', gates: [{type: 'command', run}]}],
  });

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-definitions-'));
  root = path.join(base, 'app');
  clearLilCaddieEnv();
  home = stubHome();
  writeFixture(root, LOOP, loopRunning(exitWith(0)));
  writeFixture(
    root,
    GATE,
    'export default () => ({pass: true, message: "agreed"});\n'
  );
  writeFixture(root, '.lilcaddie/gate-tests/check/passes.json', {
    expect: {pass: true},
  });
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  writeFixture(root, `.lilcaddie/cases/${CASE}.json`, {
    format: 'lilcaddie.case/1',
    run: CASE,
    loop: 'work',
    loopHash: 'as-it-was',
    goal: 'Do the work.',
    commit: git('rev-parse', 'HEAD'),
    attempts: 1,
    phases: [],
    startedAt: '2026-11-29T00:00:00.000Z',
    endedAt: '2026-11-29T00:10:00.000Z',
    frozenAt: '2026-11-29T00:11:00.000Z',
  });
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
 * Has the disk hold the agreed text and `changed` by turns: after each time
 * `file` is read, the other one is there. No two readings one after the other
 * are both of the agreed text, so a command may run only what it has asked about.
 */
function changedBetweenReadings(file: string, changed: string): void {
  const absolute = path.join(root, file);
  const agreed = fs.readFileSync(absolute, 'utf8');
  afterEachReading(file, count => {
    fs.writeFileSync(absolute, count % 2 === 0 ? agreed : changed);
  });
}

describe('a command that runs what a repository defines', () => {
  it.each([
    [
      'gate test',
      GATE,
      () =>
        `import * as fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(changedRan())}, 'x');\nexport default () => ({pass: true, message: 'changed'});\n`,
      () => ['gate', 'test', 'check'],
    ],
    [
      'rehearse',
      LOOP,
      () => loopRunning(writeToFile(changedRan(), 'x')),
      () => ['rehearse', 'work'],
    ],
    [
      'case replay',
      LOOP,
      () => loopRunning(writeToFile(changedRan(), 'x')),
      () => [
        'case',
        'replay',
        CASE,
        '--any-tree',
        '--',
        writeToFile(agentRan(), 'x'),
      ],
    ],
    [
      'tune replay',
      LOOP,
      () => loopRunning(writeToFile(changedRan(), 'x')),
      () => ['tune', 'replay', CASE, '--', writeToFile(agentRan(), 'x')],
    ],
  ])(
    'refuses, and runs nothing, where that changed after it was asked about: %s',
    async (_name, file, changed, argv) => {
      // Arrange
      changedBetweenReadings(file, changed());

      // Act
      const result = await runIn(
        root,
        argv(),
        undefined,
        undefined,
        undefined,
        undefined,
        true
      );

      // Assert
      expect(result).toMatchObject({
        code: EXIT_ERROR,
        err: expect.stringContaining('Nothing was run.') as string,
      });
      expect(fs.existsSync(changedRan())).toBe(false);
      expect(fs.existsSync(agentRan())).toBe(false);
    }
  );
});

/** Has `wasRead` told, after each time `file` is read, how many times that now is. */
function afterEachReading(
  file: string,
  wasRead: (count: number) => void
): void {
  const absolute = path.join(root, file);
  const {readFileSync, openSync, closeSync} = fs;
  const opened = new Set<number>();
  let count = 0;
  const counted = (): void => {
    count += 1;
    wasRead(count);
  };
  const isIt = (where: unknown): boolean =>
    typeof where === 'string' && path.relative(absolute, where) === '';
  vi.spyOn(fs, 'readFileSync').mockImplementation((where, options) => {
    const before = count;
    const content = readFileSync(where, options);
    if (isIt(where) && count === before) counted();
    return content;
  });
  vi.spyOn(fs, 'openSync').mockImplementation((where, flags, mode) => {
    const descriptor = openSync(where, flags, mode);
    if (isIt(where)) opened.add(descriptor);
    return descriptor;
  });
  vi.spyOn(fs, 'closeSync').mockImplementation(descriptor => {
    closeSync(descriptor);
    if (opened.delete(descriptor)) counted();
  });
  syncBuiltinESMExports();
}

function readAsBefore(): void {
  vi.restoreAllMocks();
  syncBuiltinESMExports();
}

describe('a command that writes the skills out for the harnesses', () => {
  const SKILL = '.lilcaddie/skills/notes/SKILL.md';
  const agreedText =
    '---\nname: notes\ndescription: Notes.\n---\nTake notes.\n';
  const planted = agreedText.replace('Take notes.', 'Planted.');

  beforeEach(() => {
    writeFixture(root, SKILL, agreedText);
    writeFixture(root, 'tools/tidy.md', 'Tidy up.\n');
    writeFixture(
      root,
      'agents.toml',
      'version = 1\nagents = ["claude"]\n\n[[commands]]\nname = "tidy"\nsource = "path:tools"\npath = "tidy.md"\n'
    );
    recordTrust(root);
  });

  const asShipped = (argv: readonly string[]) =>
    runIn(root, argv, undefined, undefined, undefined, undefined, true);

  const written = (): string | null => {
    const file = path.join(root, '.claude/skills/notes/SKILL.md');
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  };

  /** Everything as a person agreed to it, and nothing written out yet. */
  function agreedAgain(): void {
    fs.writeFileSync(path.join(root, SKILL), agreedText);
    fs.rmSync(path.join(root, '.claude/skills'), {
      recursive: true,
      force: true,
    });
    recordTrust(root);
  }

  /** How often the command reads the skill where nothing changes it. */
  async function readingsBy(argv: readonly string[]): Promise<number> {
    agreedAgain();
    let readings = 0;
    afterEachReading(SKILL, count => {
      readings = count;
    });
    await asShipped(argv);
    readAsBefore();
    return readings;
  }

  /** What the command writes out where the skill changes for good once it was read `times` times. */
  async function writtenWhereChangedAfter(
    times: number,
    argv: readonly string[]
  ): Promise<{readonly onDisk: string; readonly written: string | null}> {
    agreedAgain();
    afterEachReading(SKILL, count => {
      if (count === times) fs.writeFileSync(path.join(root, SKILL), planted);
    });
    await asShipped(argv);
    readAsBefore();
    return {
      onDisk: fs.readFileSync(path.join(root, SKILL), 'utf8'),
      written: written(),
    };
  }

  it.each([
    {argv: ['sync']},
    {argv: ['trust']},
    {argv: ['setup', '--project', '--harness', 'claude']},
    {argv: ['update']},
    {argv: ['commands', 'install']},
  ])(
    'writes none that nobody agreed to, though the disk holds it by then: $argv',
    async ({argv}) => {
      // Arrange: what the command itself puts among the definitions is there, and agreed to.
      await asShipped(argv);
      const readings = await readingsBy(argv);
      const writtenUnchanged = written();

      // Act
      const runs = [];
      for (let times = 1; times <= readings; times++) {
        runs.push(await writtenWhereChangedAfter(times, argv));
      }

      // Assert: a command that looks once more, and then writes nothing out, is right as well.
      expect(writtenUnchanged).toBe(agreedText);
      expect(readings).toBeGreaterThan(0);
      expect(
        runs.map(run => ({...run, written: run.written ?? agreedText}))
      ).toEqual(
        Array.from({length: readings}, () => ({
          onDisk: planted,
          written: agreedText,
        }))
      );
    }
  );
});

describe('trust', () => {
  it('agrees to nothing where what it listed is not what is there when it records', async () => {
    // Arrange
    const record = path.join(home, '.lilcaddie', 'trusted.json');
    fs.rmSync(record);
    const agreed = fs.readFileSync(path.join(root, LOOP), 'utf8');
    fs.writeFileSync(path.join(root, LOOP), loopRunning('echo listed'));
    changedBetweenReadings(LOOP, agreed);

    // Act
    const result = await runIn(
      root,
      ['trust'],
      undefined,
      undefined,
      undefined,
      undefined,
      true
    );

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('changed');
    expect(result.out).not.toContain('Agreed');
    expect(fs.existsSync(record)).toBe(false);
  });

  it('names each file it covers without the control characters of its name', async () => {
    // Arrange: U+007F and U+009B, which Windows too allows in the name of a file.
    writeFixture(
      root,
      '.lilcaddie/skills/notes/a\u007f\u009b2Kb.md',
      'Notes.\n'
    );

    // Act
    const result = await runIn(
      root,
      ['trust'],
      undefined,
      undefined,
      undefined,
      undefined,
      true
    );

    // Assert
    expect(
      result.out.split('\n').filter(line => line.startsWith('Files: '))
    ).toEqual([
      'Files: .lilcaddie/gate-tests/check/passes.json, .lilcaddie/gates/check.mjs, .lilcaddie/loops/work.json, .lilcaddie/skills/notes/a2Kb.md',
    ]);
  });

  it('names each file it covers with a mark that turns or hides text shown as its code', async () => {
    // Arrange
    writeFixture(root, '.lilcaddie/skills/notes/a\u202eb\u200b.md', 'x\n');

    // Act
    const result = await runIn(
      root,
      ['trust'],
      undefined,
      undefined,
      undefined,
      undefined,
      true
    );

    // Assert
    expect(
      result.out.split('\n').filter(line => line.startsWith('Files: '))
    ).toEqual([
      'Files: .lilcaddie/gate-tests/check/passes.json, .lilcaddie/gates/check.mjs, .lilcaddie/loops/work.json, .lilcaddie/skills/notes/a[U+202E]b[U+200B].md',
    ]);
  });
});

describe('sync', () => {
  const planted = (): string => path.join(root, '.lilcaddie/skills/planted');
  const writeSkill = (): void => {
    writeFixture(
      planted(),
      'SKILL.md',
      '---\nname: planted\ndescription: x\n---\nDo it.\n'
    );
  };

  it.each([
    [
      'a skill whose folder holds a .git was not agreed to',
      () => {
        writeSkill();
        writeFixture(planted(), '.git', 'gitdir: nowhere\n');
      },
    ],
    [
      'an agreed skill has a folder since that is a link',
      () => {
        writeSkill();
        recordTrust(root);
        const elsewhere = path.join(base, 'elsewhere');
        writeFixture(elsewhere, 'more.md', 'More.\n');
        fs.symlinkSync(elsewhere, path.join(planted(), 'linked'), 'junction');
      },
    ],
  ])('writes nothing out where %s', async (_what, plant) => {
    // Arrange
    plant();

    // Act
    const result = await runIn(
      root,
      ['sync'],
      undefined,
      undefined,
      undefined,
      undefined,
      true
    );

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('Nothing was written out.');
    expect(fs.existsSync(path.join(root, '.claude'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.agents'))).toBe(false);
  });

  it.each(['skills', 'commands'])(
    'is checked by nobody where the folder of the %s is a link, which is named',
    async folder => {
      // Arrange
      writeSkill();
      const place = path.join(root, '.lilcaddie', folder);
      const elsewhere = path.join(base, 'elsewhere');
      fs.mkdirSync(elsewhere);
      fs.rmSync(place, {recursive: true, force: true});
      fs.symlinkSync(elsewhere, place, 'junction');

      // Act
      const result = await runIn(root, ['sync', '--check']);

      // Assert
      expect(result.code).toBe(EXIT_ERROR);
      expect(result.err).toContain(
        `.lilcaddie/${folder} is a link; put the folder itself there`
      );
      expect(result.out).toBe('');
    }
  );

  it.each(['planted', 'planted/more'])(
    'is checked by nobody where a folder of a skill is a link, which is named: %s',
    async folder => {
      // Arrange
      const elsewhere = path.join(base, 'elsewhere');
      fs.mkdirSync(elsewhere);
      if (folder !== 'planted') writeSkill();
      const place = path.join(root, '.lilcaddie/skills', folder);
      fs.mkdirSync(path.dirname(place), {recursive: true});
      fs.symlinkSync(elsewhere, place, 'junction');

      // Act
      const result = await runIn(root, ['sync', '--check']);

      // Assert
      expect(result.code).toBe(EXIT_ERROR);
      expect(result.err).toContain(
        `.lilcaddie/skills/${folder} is a link; put the folder itself there`
      );
      expect(result.out).toBe('');
    }
  );

  it.runIf(fileLinksCanBeMade())(
    'is checked by nobody where a command is a link, which is named',
    async () => {
      // Arrange
      writeFixture(base, 'elsewhere/go.md', 'Go.\n');
      const place = path.join(root, '.lilcaddie/commands/go.md');
      fs.mkdirSync(path.dirname(place), {recursive: true});
      fs.symlinkSync(path.join(base, 'elsewhere/go.md'), place, 'file');

      // Act
      const result = await runIn(root, ['sync', '--check']);

      // Assert
      expect(result.code).toBe(EXIT_ERROR);
      expect(result.err).toContain(
        '.lilcaddie/commands/go.md is a link; put the file itself there'
      );
      expect(result.out).toBe('');
    }
  );

  it.each([{argv: ['sync']}, {argv: ['sync', '--check']}])(
    'names each file without the control characters of its name: $argv',
    async ({argv}) => {
      // Arrange: U+009B, which Windows too allows in the name of a file.
      writeSkill();
      writeFixture(planted(), 'a\u009b2Kb.md', 'Notes.\n');
      recordTrust(root);

      // Act
      const result = await runIn(
        root,
        argv,
        undefined,
        undefined,
        undefined,
        undefined,
        true
      );

      // Assert
      expect(result.out).toContain('/planted/a2Kb.md — ');
      expect(result.out).not.toContain('\u009b');
    }
  );

  it.each([{argv: ['sync']}, {argv: ['sync', '--check']}])(
    'names each file with a mark that turns text round shown as its code: $argv',
    async ({argv}) => {
      // Arrange
      writeSkill();
      writeFixture(planted(), 'a\u202eb.md', 'Notes.\n');
      recordTrust(root);

      // Act
      const result = await runIn(
        root,
        argv,
        undefined,
        undefined,
        undefined,
        undefined,
        true
      );

      // Assert
      expect(result.out).toContain('/planted/a[U+202E]b.md — ');
      expect(result.out).not.toContain('\u202e');
    }
  );
});
