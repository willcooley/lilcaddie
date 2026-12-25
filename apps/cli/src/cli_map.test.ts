import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  Engine,
  describeRuleCheck,
  openProject,
  type RefreshResult,
  type RuleView,
} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  printThenExit,
  stubHome,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import type {SandboxRequest} from './command.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-map-'));
  clearLilCaddieEnv();
  expect((await runIn(root, ['init'])).code).toBe(EXIT_OK);
  writeFixture(root, 'src/store.ts', 'export function openStore() {}\n');
  writeFixture(
    root,
    'src/main.ts',
    "import {openStore} from './store.js';\nexport function main() { openStore(); }\n"
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

describe('the code map from the command line', () => {
  it('index reports what it found, and the second run finds nothing new', async () => {
    const first = await lilcaddie('index');
    expect(first.code).toBe(EXIT_OK);
    expect(first.out).toMatch(/^[1-9]\d* added, 0 changed, 0 removed/);
    expect(first.out).toContain('- typescript: 2 files');

    const second = await lilcaddie('index');
    expect(second.out).toMatch(
      /^0 added, 0 changed, 0 removed, [1-9]\d* unchanged/
    );
  });

  it('map search finds a definition without index being run first', async () => {
    const result = await lilcaddie('map', 'search', 'openstore');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('function openStore — src/store.ts:1');
  });

  it('map search rejects a kind that does not exist', async () => {
    const result = await lilcaddie('map', 'search', 'x', '--kind', 'gadget');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/--kind must be one of: class, /);
  });

  it('map file outlines a file and shows the memory attached to it', async () => {
    await lilcaddie(
      'memory',
      'add',
      'Opening the store migrates it.',
      '--scope',
      'path:src/store.ts',
      '--kind',
      'warning'
    );

    const result = await lilcaddie('map', 'file', 'src/store.ts');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('src/store.ts · typescript');
    expect(result.out).toContain('- L1-1 function openStore');
    expect(result.out).toContain('## Imported by\n\n- src/main.ts');
    expect(result.out).toContain('- (warning) Opening the store migrates it.');
  });

  it('context shows each character of a note that nobody sees as its code', async () => {
    // Arrange
    await lilcaddie(
      'memory',
      'add',
      'It keeps\u202e orders.',
      '--key',
      'app-purpose'
    );

    // Act
    const context = await lilcaddie('context');

    // Assert
    expect(context.out).toContain('\n> It keeps[U+202E] orders.');
    expect(context.out).not.toContain('\u202e');
  });

  it('map file says why a file is not in the map', async () => {
    const result = await lilcaddie('map', 'file', 'README.md');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/README\.md is not in the code map/);
  });

  it('map refs and map affected answer from the same map', async () => {
    const refs = await lilcaddie('map', 'refs', 'openStore');
    expect(refs.out).toContain('src/main.ts:2 calls (in main)');

    const affected = await lilcaddie('map', 'affected', 'src/store.ts');
    expect(affected.out).toContain(
      'src/main.ts — import, 1 hop (via src/store.ts)'
    );
  });

  it('refuses a path outside the project, with the reason', async () => {
    const result = await lilcaddie('map', 'affected', '../outside.ts');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/is not a file inside this repository/);
  });
});

describe('view', () => {
  it('serves the viewer, prints where, and stops when it has nothing to wait for', async () => {
    const result = await lilcaddie('view', '--no-open', '--port', '0');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /✓ lilcaddie viewer: http:\/\/127\.0\.0\.1:\d+\//
    );
    expect(result.out).toMatch(/Its buttons approve, reject, end a run/);
    expect(result.out).not.toMatch(/Read-only/);
  });

  it('has no buttons when asked for none, or when nobody is at a terminal', async () => {
    const asked = await lilcaddie(
      'view',
      '--no-open',
      '--port',
      '0',
      '--read-only'
    );
    const unattended = await runIn(
      root,
      ['view', '--no-open', '--port', '0'],
      undefined,
      undefined,
      undefined,
      true
    );
    const named = await lilcaddie(
      'view',
      '--no-open',
      '--port',
      '0',
      '--host',
      'box.example'
    );

    for (const result of [asked, unattended, named]) {
      expect(result.code).toBe(EXIT_OK);
      expect(result.out).toMatch(/Read-only/);
      expect(result.out).not.toMatch(/Its buttons/);
    }
  });

  it('refuses a port that is not a number', async () => {
    const result = await lilcaddie('view', '--no-open', '--port', 'eighty');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/--port must be a whole number/);
  });
});

describe('the architecture from the command line', () => {
  it('map part answers for the application where no part is named, without index being run first', async () => {
    // Arrange
    const argv = ['map', 'part'];

    // Act
    const result = await lilcaddie(...argv);

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('package:src');
    expect(result.out).toContain('No explanation is written.');
    expect(result.out).toContain('lilcaddie map propose explanation app');
  });

  it('map part names the closest parts for one that does not exist', async () => {
    // Arrange
    const argv = ['map', 'part', 'package:sr'];

    // Act
    const result = await lilcaddie(...argv);

    // Assert
    expect(result.out).toContain(
      'There is no part "package:sr". The closest are:\n- package:src\n'
    );
  });

  it('map propose keeps a draft that map proposals shows with the command that approves it', async () => {
    // Arrange
    const proposed = await lilcaddie(
      'map',
      'propose',
      'explanation',
      'module:src',
      '--text',
      'It opens the store.'
    );

    // Act
    const waiting = await lilcaddie('map', 'proposals');

    // Assert
    expect(proposed.code).toBe(EXIT_OK);
    expect(waiting.out).toContain('explanation of module:src');
    expect(waiting.out).toContain('It opens the store.');
    expect(waiting.out).toMatch(/lilcaddie approve d_[a-z0-9]+/);
  });

  it('map propose refuses a kind that does not exist, keeping nothing', async () => {
    // Arrange
    const refused = await lilcaddie('map', 'propose', 'poem', '--text', 'x');

    // Act
    const waiting = await lilcaddie('map', 'proposals');

    // Assert
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toContain('explanation, feature, walkthrough, reading');
    expect(waiting.out).toBe('No proposal waits.');
  });

  it('map check is refused in a checkout nobody trusts, naming the command that trusts it', async () => {
    // Arrange
    const untrusted = true;

    // Act
    const result = await runIn(
      root,
      ['map', 'check'],
      undefined,
      undefined,
      undefined,
      undefined,
      untrusted
    );

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('lilcaddie trust');
  });
});

describe('the length of an answer about a part', () => {
  const MAX_ANSWER_CHARS = 20_000;
  const RULES = 62;
  const TITLE_CHARS = 200;
  const MAX_TITLE_CHARS = 300;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function writeRules(titleChars: readonly number[]): void {
    writeFixture(
      root,
      'AGENTS.md',
      titleChars
        .map((chars, at) => `### F${at + 1} — ${'x'.repeat(chars)}\n`)
        .join('\n')
    );
  }

  it('is 20,000 characters at most, the notes on what was not parsed included', async () => {
    // Arrange
    const chars = Array.from({length: RULES}, () => TITLE_CHARS);
    writeRules(chars);
    let missing =
      MAX_ANSWER_CHARS - (await lilcaddie('map', 'part')).out.length;
    writeRules(
      chars.map(length => {
        const more = Math.min(missing, MAX_TITLE_CHARS - length);
        missing -= more;
        return length + more;
      })
    );
    expect((await lilcaddie('map', 'part')).out).toHaveLength(MAX_ANSWER_CHARS);
    const session = openProject(root);
    let refreshed: RefreshResult;
    try {
      refreshed = await session.engine.refreshCodeMap();
    } finally {
      session.close();
    }
    vi.spyOn(Engine.prototype, 'refreshCodeMap').mockResolvedValue({
      ...refreshed,
      unavailable: ['kotlin'],
    });

    // Act
    const result = await lilcaddie('map', 'part');

    // Assert
    expect(result.out).toContain(
      'Note: kotlin files are listed but not parsed in this installation'
    );
    expect(result.out.length).toBeLessThanOrEqual(MAX_ANSWER_CHARS);
  });
});

describe('the rule check from the command line', () => {
  const AT = '2026-12-22T10:00:00.000Z';

  function lintIs(command: string): void {
    writeFixture(root, 'package.json', {
      name: 'shop',
      scripts: {lint: command},
    });
    writeFixture(
      root,
      'AGENTS.md',
      '### D1 — Parse\n\n_Enforced by: **lint**._\n\n### D2 — One clock\n\n_Enforced by: **lint**._\n'
    );
  }

  function rulesNow(): readonly RuleView[] {
    const session = openProject(root);
    try {
      const answer = session.engine.architectureOf();
      return answer.state === 'part' ? answer.rules : [];
    } finally {
      session.close();
    }
  }

  it('says what ran, when, and that every rule is met', async () => {
    // Arrange
    lintIs(exitWith(0));
    vi.stubEnv(ENV.now, AT);

    // Act
    const result = await lilcaddie('map', 'check');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('`npm run lint` exited 0.');
    expect(result.out).toContain('2 met, 0 broken, 0 not checked');
    expect(result.out).toContain(AT);
  });

  it('names a broken rule on one line with its place and what judged it', async () => {
    // Arrange
    lintIs(printThenExit('src/store.ts:1:1: [D1] Parse it.', 1));

    // Act
    const result = await lilcaddie('map', 'check');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('0 met, 1 broken, 1 not checked');
    expect(result.out.split('\n')).toContain(
      '- D1 — Parse (judged by: lint): at src/store.ts:1'
    );
  });

  it('is told in the words that an agent is told it in', async () => {
    // Arrange
    lintIs(printThenExit('src/store.ts:1:1: [D1] Parse it.', 1));
    vi.stubEnv(ENV.now, AT);

    // Act
    const result = await lilcaddie('map', 'check');

    // Assert
    const told = describeRuleCheck(
      {
        at: AT,
        commands: [{kind: 'lint', run: 'npm run lint', code: 1}],
        broken: [{rule: 'D1', file: 'src/store.ts', line: 1}],
        met: [],
      },
      rulesNow()
    );
    expect(result.out).toContain(told);
  });

  describe('before a person has agreed to run the commands', () => {
    const LINT_LEAVES_A_FILE = writeToFile('ran.txt', 'yes');
    const ran = (): boolean => fs.existsSync(path.join(root, 'ran.txt'));
    let home: string;

    beforeEach(() => {
      home = stubHome();
      lintIs(LINT_LEAVES_A_FILE);
    });

    afterEach(() => {
      fs.rmSync(home, {recursive: true, force: true});
    });

    function defineNothing(): void {
      fs.rmSync(path.join(root, '.lilcaddie'), {recursive: true, force: true});
      fs.mkdirSync(path.join(root, '.lilcaddie'));
    }

    function defineLoop(): void {
      writeFixture(root, '.lilcaddie/loops/build.json', {
        name: 'build',
        phases: [{id: 'work', gates: [{type: 'command', run: exitWith(0)}]}],
      });
    }

    function keepRecordInSandbox(): void {
      writeFixture(root, '.lilcaddie/sandbox.json', {state: 'volume'});
    }

    const asShipped = (...argv: string[]) =>
      runIn(root, argv, undefined, undefined, undefined, undefined, true);

    /** Each command that reached the container, which answers 0. */
    function container(): {
      readonly asked: string[][];
      run(...argv: string[]): ReturnType<typeof runIn>;
    } {
      const asked: string[][] = [];
      const answer = (request: SandboxRequest): Promise<number> => {
        asked.push([...request.argv]);
        return Promise.resolve(EXIT_OK);
      };
      return {
        asked,
        run: (...argv) =>
          runIn(root, argv, undefined, undefined, answer, undefined, true),
      };
    }

    function checksRecorded(): number {
      const session = openProject(root);
      try {
        return session.engine.queryLedger({kind: 'rules.checked'}).events
          .length;
      } finally {
        session.close();
      }
    }

    it.each<[string, () => void]>([
      ['a loop is defined', defineLoop],
      ['nothing is defined', defineNothing],
    ])(
      'is refused where %s, with nothing run or recorded',
      async (_where, define) => {
        // Arrange
        define();

        // Act
        const result = await asShipped('map', 'check');

        // Assert
        expect(result.code).toBe(EXIT_ERROR);
        expect(result.err).toContain('Nothing was run.');
        expect(result.err).toContain('lilcaddie trust');
        expect(ran()).toBe(false);
        expect(checksRecorded()).toBe(0);
      }
    );

    it.each<[string, () => void]>([
      ['a loop is defined', defineLoop],
      ['nothing is defined', defineNothing],
    ])(
      'is refused before the sandbox is reached where %s',
      async (_where, define) => {
        // Arrange
        define();
        keepRecordInSandbox();
        const there = container();

        // Act
        const result = await there.run('map', 'check');

        // Assert
        expect(result.code).toBe(EXIT_ERROR);
        expect(result.err).toContain('Nothing was run.');
        expect(result.err).toContain('lilcaddie trust');
        expect(there.asked).toEqual([]);
        expect(ran()).toBe(false);
      }
    );

    it.each<[string, () => void]>([
      ['a loop is defined', defineLoop],
      ['nothing is defined', defineNothing],
    ])(
      'reaches the sandbox once a person has agreed, where %s',
      async (_where, define) => {
        // Arrange
        define();
        keepRecordInSandbox();
        await asShipped('trust');
        const there = container();

        // Act
        const result = await there.run('map', 'check');

        // Assert
        expect(result.code).toBe(EXIT_OK);
        expect(there.asked).toEqual([['map', 'check']]);
      }
    );

    it('leaves the gates of a repository that defines nothing as they were: they reach the sandbox', async () => {
      // Arrange
      defineNothing();
      keepRecordInSandbox();
      const there = container();

      // Act
      const result = await there.run('check');

      // Assert
      expect(result.code).toBe(EXIT_OK);
      expect(there.asked).toEqual([['check']]);
    });

    it('leaves reading the map as it was: it reaches the sandbox', async () => {
      // Arrange
      defineNothing();
      keepRecordInSandbox();
      const there = container();

      // Act
      const result = await there.run('map', 'part');

      // Assert
      expect(result.code).toBe(EXIT_OK);
      expect(there.asked).toEqual([['map', 'part']]);
    });
  });
});

describe('a proposal for the map from the command line', () => {
  beforeEach(() => {
    writeFixture(root, 'AGENTS.md', '### D1 — Parse\n');
  });

  it('may be a feature with the files that carry it', async () => {
    // Arrange
    const argv = [
      'map',
      'propose',
      'feature',
      'Keep orders',
      '--file',
      'src/store.ts',
      '--file',
      'src/main.ts',
      '--text',
      'It keeps what was ordered.',
    ];

    // Act
    const proposed = await lilcaddie(...argv);

    // Assert
    expect(proposed.code).toBe(EXIT_OK);
    const waiting = await lilcaddie('map', 'proposals');
    expect(waiting.out).toContain('feature keep-orders');
    expect(waiting.out).toContain(
      '> Keep orders: It keeps what was ordered.\n> Files:\n> - src/store.ts\n> - src/main.ts'
    );
  });

  it('past the 500 that are listed is counted under the list', async () => {
    // Arrange
    const session = openProject(root, {actor: 'test'});
    try {
      await session.engine.refreshCodeMap();
      for (let at = 1; at <= 501; at++) {
        session.engine.proposeForMap({
          kind: 'feature',
          name: `Feature ${at}`,
          text: 'It keeps orders.',
          files: ['src/store.ts'],
        });
      }
    } finally {
      session.close();
    }

    // Act
    const waiting = await lilcaddie('map', 'proposals');

    // Assert
    expect(waiting.code).toBe(EXIT_OK);
    expect(waiting.out).toContain('feature feature-500');
    expect(waiting.out).not.toContain('feature feature-501');
    expect(waiting.out).toContain(
      '1 more waits, shown here once some of these are approved or rejected.'
    );
  });

  it('is listed without an error where an approved record is damaged, so that it can be replaced', async () => {
    // Arrange
    const propose = (text: string) =>
      lilcaddie('map', 'propose', 'explanation', 'app', '--text', text);
    await propose('A shop.');
    const session = openProject(root, {actor: 'test'});
    try {
      for (const {id} of session.engine.mapProposals()) {
        session.engine.approveDecision(id, {by: 'ada'});
      }
    } finally {
      session.close();
    }
    const record = new DatabaseSync(
      path.join(root, '.lilcaddie/state/lilcaddie.db')
    );
    // The approval now leads to another event than the one that holds its text.
    record.exec('UPDATE decisions SET event_seq = 1');
    record.close();
    expect(await propose('It sells orders.')).toMatchObject({
      code: EXIT_OK,
      err: '',
    });

    // Act
    const waiting = await lilcaddie('map', 'proposals');

    // Assert
    expect(waiting.err).toBe('');
    expect(waiting.code).toBe(EXIT_OK);
    expect(waiting.out).toContain('> It sells orders.');
  });

  it('may be a walkthrough, its steps in the order given and an equals sign kept in their text', async () => {
    // Arrange
    const argv = [
      'map',
      'propose',
      'walkthrough',
      '--step',
      'file:src/main.ts=It starts with a=b.',
      '--step',
      'module:src=It opens the store.',
    ];

    // Act
    const proposed = await lilcaddie(...argv);

    // Assert
    expect(proposed.code).toBe(EXIT_OK);
    const waiting = await lilcaddie('map', 'proposals');
    expect(waiting.out).toContain('walkthrough of the application');
    expect(waiting.out).toContain(
      '> 1. file:src/main.ts: It starts with a=b.\n> 2. module:src: It opens the store.'
    );
  });

  it.each([
    [
      'a file with its line',
      ['--at', 'src/store.ts:1'],
      'broken at src/store.ts:1: It casts.',
    ],
    [
      'a file alone',
      ['--at', 'src/store.ts'],
      'broken at src/store.ts: It casts.',
    ],
    ['no place', [], 'broken: It casts.'],
  ])('may be a reading of a rule that names %s', async (_what, at, text) => {
    // Arrange
    const reading = ['D1', '--verdict', 'broken', '--text', 'It casts.'];

    // Act
    const proposed = await lilcaddie(
      'map',
      'propose',
      'reading',
      ...reading,
      ...at
    );

    // Assert
    expect(proposed.code).toBe(EXIT_OK);
    const waiting = await lilcaddie('map', 'proposals');
    expect(waiting.out).toContain('reading of D1');
    expect(waiting.out).toContain(`> ${text}`);
  });

  /** Shown in another order than it is written, with a character that shows nothing. */
  const TURNED = 'It keeps\u202e orders.\nIt never\u200b sells.';
  const AS_CODES = '> It keeps[U+202E] orders.\n> It never[U+200B] sells.';

  it('is listed with each character of its text that nobody sees shown as its code', async () => {
    // Arrange
    await lilcaddie('map', 'propose', 'explanation', 'app', '--text', TURNED);

    // Act
    const waiting = await lilcaddie('map', 'proposals');

    // Assert
    expect(waiting.out).toContain(`\n${AS_CODES}\n`);
    expect(waiting.out).not.toMatch(/[\u202e\u200b]/);
  });

  it('is listed with each character of what it is about that nobody sees shown as its code', async () => {
    // Arrange
    writeFixture(root, 'pay\u200bments/pay.ts', 'export const pay = 1;\n');
    await lilcaddie(
      'map',
      'propose',
      'explanation',
      'module:pay\u200bments',
      '--text',
      'It takes the money.'
    );

    // Act
    const waiting = await lilcaddie('map', 'proposals');

    // Assert
    expect(waiting.out).toContain(
      ' — explanation of module:pay[U+200B]ments, proposed at '
    );
    expect(waiting.out).not.toContain('\u200b');
  });

  it('is shown on the map, once approved, with each character that nobody sees shown as its code', async () => {
    // Arrange
    await lilcaddie('map', 'propose', 'explanation', 'app', '--text', TURNED);
    const session = openProject(root, {actor: 'test'});
    try {
      for (const {id} of session.engine.mapProposals()) {
        session.engine.approveDecision(id, {by: 'ada'});
      }
    } finally {
      session.close();
    }

    // Act
    const part = await lilcaddie('map', 'part');

    // Assert
    expect(part.out).toContain(`\n${AS_CODES}\n`);
    expect(part.out).not.toMatch(/[\u202e\u200b]/);
  });

  it.each([
    [
      'a step without a text',
      ['walkthrough', '--step', 'module:src'],
      '--step takes <part>=<text>, got "module:src".',
    ],
    ['a walkthrough without a step', ['walkthrough'], 'Missing --step.'],
    [
      'an option of another kind',
      ['explanation', 'app', '--text', 'A shop.', '--file', 'src/store.ts'],
      '--file is not an option for this kind.',
    ],
    [
      'an explanation without a text',
      ['explanation', 'app'],
      'Missing --text.',
    ],
    [
      'an explanation without a part',
      ['explanation', '--text', 'A shop.'],
      'Missing the part.',
    ],
    [
      'a feature without a file',
      ['feature', 'Keep orders', '--text', 'It keeps them.'],
      'Missing --file.',
    ],
    [
      'a verdict that is none',
      ['reading', 'D1', '--verdict', 'maybe', '--text', 'It casts.'],
      '--verdict must be one of: broken, met.',
    ],
  ])('is refused for %s, with nothing kept', async (_what, argv, problem) => {
    // Arrange
    const propose = ['map', 'propose', ...argv];

    // Act
    const refused = await lilcaddie(...propose);

    // Assert
    expect(refused.code).toBe(EXIT_ERROR);
    expect(refused.err).toContain(problem);
    expect((await lilcaddie('map', 'proposals')).out).toBe(
      'No proposal waits.'
    );
  });
});
