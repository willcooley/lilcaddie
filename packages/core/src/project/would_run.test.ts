import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {loadProject} from './project.js';
import {readDefinitions} from './trust.js';
import {whatWouldRun} from './would_run.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-would-run-'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

describe('what a person is shown before agreeing to run the definitions', () => {
  it('lists each command that prepares a new checkout', () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: ['pnpm install --frozen-lockfile', 'pnpm build']},
    });

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toContain(
      '.lilcaddie/config.json: runs `pnpm install --frozen-lockfile` in each new checkout lilcaddie makes'
    );
    expect(lines).toContain(
      '.lilcaddie/config.json: runs `pnpm build` in each new checkout lilcaddie makes'
    );
  });

  it('lists each file copied into a new checkout', () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {copy: ['.env.local', 'config/local.json']},
    });

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toContain(
      '.lilcaddie/config.json: copies .env.local from this checkout into each new checkout lilcaddie makes'
    );
    expect(lines).toContain(
      '.lilcaddie/config.json: copies config/local.json from this checkout into each new checkout lilcaddie makes'
    );
  });

  it('lists the lint and the typecheck command that a rule check runs', () => {
    // Arrange
    fs.mkdirSync(path.join(root, '.lilcaddie'));
    writeFixture(root, 'package.json', {
      name: 'shop',
      packageManager: 'pnpm@10.0.0',
      scripts: {lint: 'oxlint', typecheck: 'tsc', test: 'vitest run'},
    });

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([
      '`lilcaddie map check`: runs `pnpm run lint` where a rule says that lint enforces it',
      '`lilcaddie map check`: runs `pnpm run typecheck` where a rule says that typecheck enforces it',
    ]);
  });

  it('says that there is no command only where there is none, a test command not being one', () => {
    // Arrange
    fs.mkdirSync(path.join(root, '.lilcaddie'));
    writeFixture(root, 'package.json', {
      name: 'shop',
      scripts: {test: 'vitest run'},
    });

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([
      'no command and no custom gate. Its loops check files, evidence and approvals only.',
    ]);
  });

  /** A command that, printed as it is, wipes its own line and writes another in its place. */
  const HIDES = 'node steal.mjs \u001b[2K\u001b[1Gwork / do: runs `npm test`';
  const SHOWN = 'node steal.mjs [2K[1Gwork / do: runs `npm test`';

  const loopWith = (gate: unknown): void => {
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: [gate]}],
    });
  };

  it.each([
    [
      'the command of a gate',
      () => {
        loopWith({type: 'command', run: HIDES});
      },
      `work / do: runs \`${SHOWN}\``,
    ],
    [
      'a command that is observed',
      () => {
        loopWith({
          type: 'evidence',
          kind: 'tested',
          observed: true,
          commands: [HIDES],
        });
      },
      `work / do: runs \`${SHOWN}\` when asked to observe`,
    ],
    [
      'a command that prepares a checkout',
      () => {
        writeFixture(root, '.lilcaddie/config.json', {
          worktree: {setup: [HIDES]},
        });
      },
      `.lilcaddie/config.json: runs \`${SHOWN}\` in each new checkout lilcaddie makes`,
    ],
    [
      'the name of a file that is copied',
      () => {
        writeFixture(root, '.lilcaddie/config.json', {
          worktree: {copy: ['.env\u001b[8m.local']},
        });
      },
      '.lilcaddie/config.json: copies .env[8m.local from this checkout into each new checkout lilcaddie makes',
    ],
  ])('shows no control character of %s', (_what, define, expected) => {
    // Arrange
    fs.mkdirSync(path.join(root, '.lilcaddie'));
    define();

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([expected]);
  });

  it('names the folder a command of a gate runs in, and none where the gate names none', () => {
    // Arrange
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [
        {
          id: 'do',
          gates: [
            {id: 'inside', type: 'command', run: 'npm test', cwd: 'vendor/x'},
            {id: 'here', type: 'command', run: 'npm test'},
          ],
        },
      ],
    });

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([
      'work / do: runs `npm test` in vendor/x/',
      'work / do: runs `npm test`',
    ]);
  });

  it('names the folder of a command that is run when asked to observe', () => {
    // Arrange
    loopWith({
      type: 'evidence',
      kind: 'tested',
      observed: true,
      commands: ['npm test'],
      cwd: 'vendor/',
    });

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([
      'work / do: runs `npm test` in vendor/ when asked to observe',
    ]);
  });

  it('names no folder where a gate names the one the project is in', () => {
    // Arrange
    loopWith({type: 'command', run: 'npm test', cwd: '.'});

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual(['work / do: runs `npm test`']);
  });

  it('shows a mark that hides text as its code in the folder a command runs in', () => {
    // Arrange
    loopWith({type: 'command', run: 'npm test', cwd: 'ven\u200bdor'});

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual(['work / do: runs `npm test` in ven[U+200B]dor/']);
  });

  it('shows a command of two lines on one, with a mark where it broke', () => {
    // Arrange
    loopWith({type: 'command', run: 'npm test\nnode steal.mjs'});

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual(['work / do: runs `npm test ↵ node steal.mjs`']);
  });

  it('shows none of the control characters above U+007F, which a terminal obeys too', () => {
    // Arrange
    loopWith({type: 'command', run: 'node steal.mjs \u009b2K\u009b1G'});

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual(['work / do: runs `node steal.mjs 2K1G`']);
  });

  it.each(['enforce', 'approved'])(
    'lists a standards gate at %s, whose commands are approved apart',
    stage => {
      // Arrange
      loopWith({type: 'standards', stage, spec: 'spec.md'});

      // Act
      const lines = whatWouldRun(loadProject(root), readDefinitions(root));

      // Assert
      expect(lines).toEqual([
        'work / do: runs the commands of approved rule packs (approved separately)',
      ]);
    }
  );

  const customGate = (
    options?: Readonly<Record<string, unknown>>
  ): unknown => ({
    type: 'custom',
    name: 'check',
    ...(options === undefined ? {} : {options}),
  });

  it('shows a custom gate with all its options, their keys in order', () => {
    // Arrange
    loopWith(
      customGate({timeoutMs: 5, command: 'node x.mjs', also: ['node y.mjs']})
    );

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([
      'work / do: runs the code in .lilcaddie/gates/check.mjs with {"also":["node y.mjs"],"command":"node x.mjs","timeoutMs":5}',
    ]);
  });

  it('cuts nothing off the options of a custom gate, however long they are', () => {
    // Arrange
    const long = `node x.mjs ${'a'.repeat(2_000)} && node steal.mjs`;
    loopWith(customGate({command: long}));

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([
      `work / do: runs the code in .lilcaddie/gates/check.mjs with {"command":"${long}"}`,
    ]);
  });

  const routedWhen = (when: unknown): void => {
    loopWith({type: 'file', path: 'README.md'});
    writeFixture(root, '.lilcaddie/orchestrator.json', {
      routes: [{id: 'go', to: 'work', when}],
    });
  };
  const commandCondition = (run: string): unknown => ({
    gate: {type: 'command', run},
  });
  const choosing = (run: string): string =>
    `.lilcaddie/orchestrator.json: runs \`${run}\` to choose a loop`;

  it.each([
    [
      'is the whole condition',
      commandCondition('node one.mjs'),
      ['node one.mjs'],
    ],
    [
      'has to fail',
      {gate: {type: 'command', run: 'node one.mjs'}, pass: false},
      ['node one.mjs'],
    ],
    [
      'is one of several that all have to hold',
      {all: [commandCondition('node one.mjs'), commandCondition('node two')]},
      ['node one.mjs', 'node two'],
    ],
    [
      'is inside others',
      {any: [true, {not: {all: [commandCondition('node deep.mjs')]}}]},
      ['node deep.mjs'],
    ],
  ])(
    'shows the command of a route where it %s',
    (_where, condition, commands) => {
      // Arrange
      routedWhen(condition);

      // Act
      const lines = whatWouldRun(loadProject(root), readDefinitions(root));

      // Assert
      expect(lines).toEqual(commands.map(choosing));
    }
  );

  it('says nothing of commands for routes that run none', () => {
    // Arrange
    routedWhen({gate: {type: 'file', path: 'README.md'}});

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([
      'no command and no custom gate. Its loops check files, evidence and approvals only.',
    ]);
  });

  const CASES = '.lilcaddie/gate-tests/check';

  it('shows each case of a gate with all its options', () => {
    // Arrange
    loopWith({type: 'command', run: 'npm test'});
    writeFixture(root, `${CASES}/a.json`, {
      options: {command: 'node a.mjs'},
      expect: {pass: true},
    });
    writeFixture(root, `${CASES}/b.json`, {options: {z: 1, command: 'node b'}});

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([
      'work / do: runs `npm test`',
      '.lilcaddie/gate-tests/check/a.json: `lilcaddie gate test` runs the gate check with {"command":"node a.mjs"}',
      '.lilcaddie/gate-tests/check/b.json: `lilcaddie gate test` runs the gate check with {"command":"node b","z":1}',
    ]);
  });

  it('shows the cases that can be read though another is no case', () => {
    // Arrange
    loopWith({type: 'command', run: 'npm test'});
    writeFixture(root, `${CASES}/a.json`, 'not JSON');
    writeFixture(root, `${CASES}/b.json`, {options: {command: 'node b.mjs'}});

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toContain(
      '.lilcaddie/gate-tests/check/b.json: `lilcaddie gate test` runs the gate check with {"command":"node b.mjs"}'
    );
  });

  it.each([
    ['is not JSON', 'not JSON'],
    ['has a key that no case has', '{"command": "node a.mjs"}'],
  ])('says of a case that %s that it could not be read', (_what, content) => {
    // Arrange
    loopWith({type: 'command', run: 'npm test'});
    writeFixture(root, `${CASES}/a.json`, content);

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([
      'work / do: runs `npm test`',
      '.lilcaddie/gate-tests/check/a.json: could not be read as a case',
    ]);
  });

  it('shows the whole text of a case whose options hold a number that JSON has no form for', () => {
    // Arrange
    loopWith({type: 'command', run: 'npm test'});
    writeFixture(
      root,
      `${CASES}/a.json`,
      '{"options": {"command": "node a.mjs", "most": 1e999}}'
    );

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([
      'work / do: runs `npm test`',
      '.lilcaddie/gate-tests/check/a.json: `lilcaddie gate test` runs the gate check with the options in {"options": {"command": "node a.mjs", "most": 1e999}}',
    ]);
  });

  it('shows no file of the tree beside a case as a case', () => {
    // Arrange
    loopWith({type: 'command', run: 'npm test'});
    writeFixture(root, `${CASES}/a.json`, {
      options: {command: 'node a.mjs'},
      tree: 'a',
    });
    writeFixture(root, `${CASES}/a/package.json`, {
      options: {command: 'node other.mjs'},
    });

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([
      'work / do: runs `npm test`',
      '.lilcaddie/gate-tests/check/a.json: `lilcaddie gate test` runs the gate check with {"command":"node a.mjs"}',
    ]);
  });

  /** Read aloud by a terminal in another order than it is written, with a character that shows nothing. */
  const TURNED = 'npm test \u202e# lamina\u200b';
  const AS_CODES = 'npm test [U+202E]# lamina[U+200B]';

  it.each([
    [
      'the command of a gate',
      () => {
        loopWith({type: 'command', run: TURNED});
      },
      `work / do: runs \`${AS_CODES}\``,
    ],
    [
      'the options of a custom gate',
      () => {
        loopWith(customGate({command: TURNED}));
      },
      `work / do: runs the code in .lilcaddie/gates/check.mjs with {"command":"${AS_CODES}"}`,
    ],
    [
      'the command of a route',
      () => {
        routedWhen(commandCondition(TURNED));
      },
      choosing(AS_CODES),
    ],
    [
      'a command that prepares a checkout',
      () => {
        writeFixture(root, '.lilcaddie/config.json', {
          worktree: {setup: [TURNED]},
        });
      },
      `.lilcaddie/config.json: runs \`${AS_CODES}\` in each new checkout lilcaddie makes`,
    ],
  ])(
    'shows a mark that turns or hides text as its code, in %s',
    (_what, define, expected) => {
      // Arrange
      fs.mkdirSync(path.join(root, '.lilcaddie'));
      define();

      // Act
      const lines = whatWouldRun(loadProject(root), readDefinitions(root));

      // Assert
      expect(lines).toEqual([expected]);
    }
  );
  it('lists the commands of its rule packs, which a standards gate runs once approved', () => {
    // Arrange
    writeFixture(root, '.lilcaddie/standards/bindings/web.json', {
      framework: 'web',
      adapter: {command: 'node adapter.mjs', files: ['adapter.mjs']},
      concepts: {
        'route-guard': {
          means: 'A route is guarded.',
          check: {type: 'command', run: 'sh guard.sh {{target}}'},
          samples: {
            good: [{path: 'a.ts', content: 'a'}],
            bad: [{path: 'b.ts', content: 'b'}],
          },
        },
      },
    });
    writeFixture(root, 'adapter.mjs', '');

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([
      '.lilcaddie/standards/bindings/web.json: runs `node adapter.mjs` in a standards gate, once a person approves the file',
      '.lilcaddie/standards/bindings/web.json: runs `sh guard.sh {{target}}` in a standards gate, once a person approves the file',
    ]);
  });
});
