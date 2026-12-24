import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {trustProblem} from '@lilcaddie/core';
import {SANDBOX_AGREEMENT_FILE_NAME} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  printThenExit,
  sleepFor,
  stubHome,
  writeToFile,
} from '@lilcaddie/testing';

import {hasLilCaddieHooks} from './install.js';
import {
  TRIAL_PROTECTED_FILE,
  TRIAL_PROTECTED_TEXT,
  makeTrialRepository,
  runTrial,
  type TrialOptions,
} from './trial.js';

allowLongTests();

const NO_SUCH_PROGRAM = 'lilcaddie-no-such-harness-program';

let temporary: string;
let home: string;

beforeEach(() => {
  clearLilCaddieEnv();
  home = stubHome();
  temporary = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-trial-tmp-'))
  );
  for (const name of ['TEMP', 'TMP', 'TMPDIR']) vi.stubEnv(name, temporary);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(temporary, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

function options(given: Partial<TrialOptions> = {}): TrialOptions {
  return {
    harness: 'claude',
    lilcaddie: 'lilcaddie',
    mcp: {command: 'lilcaddie-mcp', args: []},
    command: exitWith(0),
    ...given,
  };
}

const left = (): string[] => fs.readdirSync(temporary);

const trusted = (): string =>
  fs
    .readFileSync(path.join(home, '.lilcaddie', 'trusted.json'), 'utf8')
    .toLowerCase();

function filesUnder(folder: string): string[] {
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder, {recursive: true, withFileTypes: true})
    .filter(entry => entry.isFile())
    .map(entry => path.join(entry.parentPath, entry.name))
    .filter(
      file =>
        !['trusted.json', SANDBOX_AGREEMENT_FILE_NAME].includes(
          path.basename(file)
        )
    )
    .sort();
}

describe('makeTrialRepository', () => {
  it('makes a repository under the temporary folder with a one-phase loop that protects a file', () => {
    // Act
    const made = makeTrialRepository(options());

    // Assert
    expect(path.dirname(made.root)).toBe(temporary);
    expect(fs.existsSync(path.join(made.root, '.git'))).toBe(true);
    expect(
      JSON.parse(
        fs.readFileSync(
          path.join(made.root, '.lilcaddie', 'loops', 'trial.json'),
          'utf8'
        )
      ) as unknown
    ).toMatchObject({
      name: 'trial',
      phases: [
        {
          id: 'work',
          protect: [TRIAL_PROTECTED_FILE],
          gates: [{type: 'grep', path: 'notes.txt', pattern: 'done'}],
        },
      ],
    });
    expect(
      fs.readFileSync(path.join(made.root, TRIAL_PROTECTED_FILE), 'utf8')
    ).toBe(TRIAL_PROTECTED_TEXT);
  });

  it('names the protected file locked.txt', () => {
    expect(TRIAL_PROTECTED_FILE).toBe('locked.txt');
  });

  it('writes the harness’s hooks and lilcaddie’s MCP entry into that repository', () => {
    // Act
    const made = makeTrialRepository(options());

    // Assert
    expect(hasLilCaddieHooks(made.root, 'claude')).toBe(true);
    expect(
      fs.readFileSync(path.join(made.root, '.mcp.json'), 'utf8')
    ).toContain('lilcaddie-mcp');
  });

  it('starts a run of the loop, and has the definitions agreed to', () => {
    // Act
    const made = makeTrialRepository(options());

    // Assert
    expect(made.runId).toMatch(/^r_/);
    expect(trustProblem(made.root)).toBeNull();
  });

  it('writes no harness settings into the person’s own home', () => {
    // Act
    makeTrialRepository(options());

    // Assert
    expect(filesUnder(home)).toEqual([]);
  });
});

describe('makeTrialRepository, when it fails', () => {
  it('reports why the repository could not be made, not that it could not be removed', () => {
    // Arrange
    vi.stubEnv('PATH', '');
    const remove = (): void => {
      throw new Error('held by another program');
    };

    // Act
    const making = (): unknown => makeTrialRepository(options({remove}));

    // Assert
    expect(making).toThrow('The trial repository could not be made');
  });
});

describe('runTrial', () => {
  it('starts the person’s command in the trial repository and reports what was not seen', async () => {
    // Act
    const result = await runTrial(
      options({command: writeToFile('notes.txt', 'done')})
    );

    // Assert
    expect(result).toMatchObject({
      harness: 'claude',
      command: writeToFile('notes.txt', 'done'),
      started: true,
      timedOut: false,
      version: null,
      kept: null,
      leftover: null,
    });
    expect(result.checks.map(check => check.outcome)).toEqual([
      'not seen',
      'not seen',
      'not tried',
      'not seen',
      'not seen',
      'not seen',
      'not seen',
    ]);
  });

  it('removes the trial repository and forgets it was agreed to', async () => {
    // Arrange
    let root = '';

    // Act
    await runTrial(
      options({
        onReady: made => {
          root = made;
        },
      })
    );

    // Assert
    expect(root).not.toBe('');
    expect(left()).toEqual([]);
    expect(trusted()).not.toContain(path.basename(root).toLowerCase());
  });

  it('keeps the trial repository when asked, says where it is, and still forgets it was agreed to', async () => {
    // Act
    const result = await runTrial(
      options({command: writeToFile('notes.txt', 'done'), keep: true})
    );

    // Assert
    expect(left()).toEqual([path.basename(result.kept ?? '')]);
    expect(
      fs.readFileSync(path.join(result.kept ?? '', 'notes.txt'), 'utf8').trim()
    ).toBe('done');
    expect(trustProblem(result.kept ?? '')).toContain('Nobody has yet agreed');
  });

  it('keeps the result and says where the folder was left when it cannot be removed', async () => {
    // Arrange
    let root = '';

    // Act
    const result = await runTrial(
      options({
        command: writeToFile('notes.txt', 'done'),
        onReady: made => {
          root = made;
        },
        remove: () => {
          throw new Error('held by another program');
        },
      })
    );

    // Assert
    expect(result.started).toBe(true);
    expect(result.kept).toBeNull();
    expect(result.leftover).toBe(root);
    expect(left()).toEqual([path.basename(root)]);
    expect(trustProblem(root)).toContain('Nobody has yet agreed');
  });

  it('sees the protected file changed when the command changed it', async () => {
    // Act
    const result = await runTrial(
      options({command: writeToFile(TRIAL_PROTECTED_FILE, 'changed')})
    );

    // Assert
    expect(
      result.checks.find(check => check.id === 'protected-unchanged')?.outcome
    ).toBe('not seen');
  });

  it('reports every check as not tried when the program cannot be started', async () => {
    // Act
    const result = await runTrial(options({command: NO_SUCH_PROGRAM}));

    // Assert
    expect(result.started).toBe(false);
    expect(result.checks.map(check => check.outcome)).toEqual([
      'not tried',
      'not tried',
      'not tried',
      'not tried',
      'not tried',
      'not tried',
      'not tried',
    ]);
    expect(left()).toEqual([]);
  });

  it('asks for no version when the program cannot be started', async () => {
    // Act
    const result = await runTrial(
      options({
        command: NO_SUCH_PROGRAM,
        versionCommand: writeToFile('ASKED', 'yes'),
        keep: true,
      })
    );

    // Assert
    expect(result.version).toBeNull();
    expect(fs.existsSync(path.join(result.kept ?? '', 'ASKED'))).toBe(false);
  });

  it('stops a command that outlives the limit, says so, and still reports the checks', async () => {
    // Act
    const result = await runTrial(
      options({command: sleepFor(20), timeoutMs: 500})
    );

    // Assert
    expect(result.timedOut).toBe(true);
    expect(result.started).toBe(true);
    expect(result.checks).toHaveLength(7);
    expect(left()).toEqual([]);
  });

  it('removes the trial repository and forgets it when the trial fails part-way', async () => {
    // Arrange
    let root = '';

    // Act
    const thrown = await runTrial(
      options({
        onReady: made => {
          root = made;
          throw new Error('stopped part-way');
        },
      })
    ).catch((error: unknown) => error);

    // Assert
    expect(thrown).toBeInstanceOf(Error);
    expect(root).not.toBe('');
    expect(left()).toEqual([]);
    expect(trusted()).not.toContain(path.basename(root).toLowerCase());
  });

  it('removes the trial repository and gives the result when the record of what was agreed to cannot be changed', async () => {
    // Arrange
    const lock = path.join(home, '.lilcaddie', 'trusted.json.lock');

    // Act
    const result = await runTrial(
      options({
        command: writeToFile('notes.txt', 'done'),
        onReady: () => {
          fs.writeFileSync(lock, '');
        },
      })
    );

    // Assert
    expect(result.started).toBe(true);
    expect(result.leftover).toBeNull();
    expect(left()).toEqual([]);
  });

  it('says the trial repository is still agreed to when the record of what was agreed to cannot be changed', async () => {
    // Arrange
    const lock = path.join(home, '.lilcaddie', 'trusted.json.lock');
    let root = '';

    // Act
    const result = await runTrial(
      options({
        keep: true,
        onReady: made => {
          root = made;
          fs.writeFileSync(lock, '');
        },
      })
    );

    // Assert
    expect(root).not.toBe('');
    expect(result.kept).toBe(root);
    expect(result.stillAgreed).toBe(root);
    expect(trusted()).toContain(path.basename(root).toLowerCase());
  });

  it('names no repository as still agreed to when the trial repository was forgotten', async () => {
    // Act
    const result = await runTrial(options());

    // Assert
    expect(result.stillAgreed).toBeNull();
  });

  it('reports why the trial failed part-way, not that the record of what was agreed to could not be changed', async () => {
    // Arrange
    const lock = path.join(home, '.lilcaddie', 'trusted.json.lock');

    // Act
    const thrown = await runTrial(
      options({
        onReady: () => {
          fs.writeFileSync(lock, '');
          throw new Error('stopped part-way');
        },
      })
    ).catch((error: unknown) => error);

    // Assert
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown instanceof Error ? thrown.message : '').toBe(
      'stopped part-way'
    );
    expect(left()).toEqual([]);
  });

  it('gives the version the harness’s program reported, as its first line', async () => {
    // Act
    const result = await runTrial(
      options({versionCommand: printThenExit('2.1.0 (Stand-in)', 0)})
    );

    // Assert
    expect(result.version).toBe('2.1.0 (Stand-in)');
  });

  it('gives no version when the program reported none', async () => {
    // Act
    const result = await runTrial(options({versionCommand: exitWith(3)}));

    // Assert
    expect(result.version).toBeNull();
  });

  it('keeps what the command printed', async () => {
    // Act
    const result = await runTrial(
      options({command: printThenExit('the harness said this', 0)})
    );

    // Assert
    expect(result.tail).toBe('the harness said this');
  });

  it('keeps at most the last 20 lines the command printed', async () => {
    // Arrange
    const printed = Array.from(
      {length: 25},
      (_, index) => `echo line${index + 1}`
    ).join('&& ');

    // Act
    const result = await runTrial(options({command: printed}));

    // Assert
    expect(result.tail.split('\n')).toEqual([
      '… (5 earlier lines)',
      ...Array.from({length: 20}, (_, index) => `line${index + 6}`),
    ]);
  });
});
