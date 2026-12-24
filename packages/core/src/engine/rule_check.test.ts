import {sql} from 'drizzle-orm';
import {execFileSync} from 'node:child_process';
import nodeFs, * as fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, errorChain, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  fileLinksCanBeMade,
  clearLilCaddieEnv,
  standInSandbox,
  thrownBy,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {describeArchitecture} from '../architecture/describe.js';
import type {ArchitectureView, RuleView} from '../architecture/view.js';
import {parseLoop} from '../loop/definition.js';
import {readProfile} from '../profile/profile.js';
import {appendEvent, queryEvents} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {Engine} from './engine.js';

allowLongTests();

let root: string;
let store: Store;

const STANDARDS = [
  '### D1 — Parse outside data',
  '',
  '_Enforced by: **lint**._',
  '',
  '### D9 — One clock',
  '',
  '_Enforced by: **lint**._',
  '',
  '### N2 — Say what happened',
  '',
  '_Enforced by: **review**._',
].join('\n');

beforeEach(() => {
  clearLilCaddieEnv();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-rule-check-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  writeFixture(root, 'package.json', {
    name: 'shop',
    scripts: {lint: 'node lint.mjs'},
  });
  writeFixture(root, 'AGENTS.md', 'Read docs/ENGINEERING.md.\n');
  writeFixture(root, 'docs/ENGINEERING.md', STANDARDS);
  writeFixture(root, 'src/orders.ts', 'export const orders = 1;\n');
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

/** A lint that leaves a file behind, so that a test can tell whether it ran. */
function lintThat(prints: string, exits: number): void {
  writeFixture(
    root,
    'lint.mjs',
    `import {writeFileSync} from 'node:fs';\nwriteFileSync('ran.txt', 'yes');\nconsole.log(${JSON.stringify(prints)});\nprocess.exitCode = ${exits};\n`
  );
}

const ran = (): boolean => fs.existsSync(path.join(root, 'ran.txt'));

const engineThat = (untrusted: string | null): Engine =>
  new Engine({store, root, loops: new Map(), untrusted: () => untrusted});

function statesOf(view: ArchitectureView): Readonly<Record<string, string>> {
  return Object.fromEntries(view.rules.map(rule => [rule.id, rule.state]));
}

function shown(engine: Engine, part?: string): ArchitectureView {
  const answer = engine.architectureOf(part);
  if (answer.state !== 'part') throw new Error(`answered ${answer.state}`);
  return answer;
}

/** Stands in for the machine that runs commands, so that no tool named here has to be installed. */
function everyCommandPasses(): void {
  standInSandbox();
  vi.stubEnv(ENV.runner, 'http://127.0.0.1:9');
  vi.stubGlobal('fetch', (address: string) =>
    Promise.resolve(
      Response.json(
        address.endsWith('/agreement')
          ? {problem: null}
          : {code: 0, timedOut: false, output: ''}
      )
    )
  );
}

describe('a rule check', () => {
  it('that passes shows as met only the rules whose text names its command, with the time', async () => {
    // Arrange
    const engine = engineThat(null);
    lintThat('No problems.', 0);
    vi.stubEnv(ENV.now, '2026-12-22T10:00:00.000Z');

    // Act
    await engine.checkRules();

    // Assert
    const view = shown(engine);
    expect(view.checkedAt).toBe('2026-12-22T10:00:00.000Z');
    expect(statesOf(view)).toEqual({
      D1: 'met',
      D9: 'met',
      N2: 'not-checked',
    });
  });

  it('that fails shows the rule its message names as broken, and the others as not checked', async () => {
    // Arrange
    const engine = engineThat(null);
    lintThat('src/orders.ts:1:14: [D1] Parse it.', 1);

    // Act
    await engine.checkRules();

    // Assert
    const view = shown(engine);
    expect(statesOf(view)).toEqual({
      D1: 'broken',
      D9: 'not-checked',
      N2: 'not-checked',
    });
    expect(view.rules.find(rule => rule.id === 'D1')).toMatchObject({
      judgedBy: 'lint',
      places: [{file: 'src/orders.ts', line: 1}],
    });
  });

  it('marks every part that holds the file with the number of broken rules inside', async () => {
    // Arrange
    const engine = engineThat(null);
    lintThat(
      'src/orders.ts:1:1: [D1] Parse it.\nsrc/orders.ts:1:9: [D9] Use it.',
      1
    );

    // Act
    await engine.checkRules();

    // Assert
    expect(shown(engine).parts.map(part => [part.id, part.broken])).toEqual([
      ['package:.', 2],
    ]);
    expect(
      shown(engine, 'module:src').parts.map(part => [part.id, part.broken])
    ).toEqual([['file:src/orders.ts', 2]]);
  });

  it('is marked as out of date once the source changes', async () => {
    // Arrange
    const engine = engineThat(null);
    lintThat('No problems.', 0);
    await engine.checkRules();
    writeFixture(root, 'src/orders.ts', 'export const orders = 2_000;\n');

    // Act
    await engine.refreshCodeMap();

    // Assert
    const checked = shown(engine).rules.filter(rule => rule.state === 'met');
    expect(checked.map(rule => [rule.id, rule.outdated])).toEqual([
      ['D1', true],
      ['D9', true],
    ]);
  });

  it('is refused in a checkout nobody trusts, naming the command, before anything runs', async () => {
    // Arrange
    const engine = engineThat('Nobody has agreed to run it.');
    lintThat('No problems.', 0);

    // Act
    const error = await engine.checkRules().catch((thrown: unknown) => thrown);

    // Assert
    expect(isLilCaddieError(error, 'E_UNTRUSTED')).toBe(true);
    expect(isLilCaddieError(error) ? error.hint : '').toContain(
      'lilcaddie trust'
    );
    expect(ran()).toBe(false);
  });

  it('that is refused leaves the recorded results as they were', async () => {
    // Arrange
    lintThat('No problems.', 0);
    await engineThat(null).checkRules();
    const before = shown(engineThat(null));
    const head = engineThat(null).ledgerHead();

    // Act
    await engineThat('Not trusted.')
      .checkRules()
      .catch(() => undefined);

    // Assert
    expect(shown(engineThat(null))).toEqual(before);
    expect(engineThat(null).ledgerHead()).toBe(head);
  });

  it('is the only thing that runs a command: opening the map runs none', async () => {
    // Arrange
    const engine = engineThat(null);
    lintThat('No problems.', 0);
    await engine.refreshCodeMap();

    // Act
    engine.architectureOf();

    // Assert
    expect(ran()).toBe(false);
  });
});

describe('the controls of a rule pack the project has taken up', () => {
  const PACK = {
    id: 'orders',
    title: 'Order rules',
    controls: [
      {
        id: 'orders.total-not-negative',
        title: 'An order total is never negative',
        domain: 'business',
        checks: [
          {type: 'grep', paths: ['src/**/*.ts'], pattern: 'assertTotal'},
        ],
      },
    ],
  };
  const FILE = '.lilcaddie/standards/packs/orders.json';

  function judging(): Engine {
    const work = parseLoop(
      {
        name: 'work',
        phases: [
          {
            id: 'spec',
            gates: [{type: 'standards', stage: 'resolve', spec: 'spec.md'}],
          },
          {
            id: 'verify',
            gates: [{type: 'standards', stage: 'enforce', spec: 'spec.md'}],
          },
        ],
      },
      'test'
    );
    return new Engine({store, root, loops: new Map([[work.name, work]])});
  }

  const control = (engine: Engine): RuleView | undefined =>
    shown(engine).rules.find(rule => rule.id === 'orders.total-not-negative');

  beforeEach(async () => {
    writeFixture(root, FILE, PACK);
    writeFixture(root, 'spec.md', '# Orders\n\n## Capabilities\n\n- none\n');
    await judging().refreshCodeMap();
  });

  it('are not rules of the project until a person approves the pack', () => {
    // Arrange
    const engine = judging();

    // Act
    const found = control(engine);

    // Assert
    expect(found).toBeUndefined();
  });

  it('are not checked before a standards gate has judged them', async () => {
    // Arrange
    const engine = judging();
    await engine.recordStandardsSignoff({
      kind: 'approve',
      subject: FILE,
      reason: 'These are the order rules we agreed.',
    });

    // Act
    const found = control(engine);

    // Assert
    expect(found).toMatchObject({
      title: 'An order total is never negative',
      file: FILE,
      state: 'not-checked',
      judgedBy: null,
    });
  });

  it('are broken where the last standards gate failed them', async () => {
    // Arrange
    const engine = judging();
    await engine.recordStandardsSignoff({
      kind: 'approve',
      subject: FILE,
      reason: 'These are the order rules we agreed.',
    });
    engine.startRun('work', {goal: 'Orders'});
    await engine.advance();
    await engine.advance();

    // Act
    const found = control(engine);

    // Assert
    expect(found).toMatchObject({state: 'broken', judgedBy: 'rule-pack'});
  });

  describe('once a standards gate has judged them', () => {
    let engine: Engine;

    beforeEach(async () => {
      writeFixture(root, 'src/stock.ts', 'export const stock = 1;\n');
      engine = judging();
      await engine.refreshCodeMap();
      await engine.recordStandardsSignoff({
        kind: 'approve',
        subject: FILE,
        reason: 'These are the order rules we agreed.',
      });
      engine.startRun('work', {goal: 'Orders'});
      await engine.advance();
      await engine.advance();
    });

    it('are told as they were judged while the source is as it was', async () => {
      // Arrange
      await engine.refreshCodeMap();

      // Act
      const found = control(engine);

      // Assert
      expect(found).toMatchObject({state: 'broken', outdated: false});
    });

    it('are marked as out of date once a source file changes', async () => {
      // Arrange
      writeFixture(root, 'src/orders.ts', 'export const orders = 2_000;\n');
      await engine.refreshCodeMap();

      // Act
      const found = control(engine);

      // Assert
      expect(found).toMatchObject({state: 'broken', outdated: true});
    });

    it('are marked as out of date once a source file is gone', async () => {
      // Arrange
      fs.rmSync(path.join(root, 'src/stock.ts'));
      await engine.refreshCodeMap();

      // Act
      const found = control(engine);

      // Assert
      expect(found).toMatchObject({state: 'broken', outdated: true});
    });

    it('stay current while only lilcaddie’s own folder changes', async () => {
      // Arrange
      writeFixture(root, '.lilcaddie/gates/own.mjs', 'export default 1;\n');
      await engine.refreshCodeMap();

      // Act
      const found = control(engine);

      // Assert
      expect(found).toMatchObject({state: 'broken', outdated: false});
    });

    it('are told as last judged, though a gate has only listed them since', async () => {
      // Arrange
      engine.startRun('work', {goal: 'More orders', force: true});
      await engine.advance();

      // Act
      const found = control(engine);

      // Assert
      expect(found).toMatchObject({state: 'broken', judgedBy: 'rule-pack'});
    });

    it('are met once a later judging finds them met', async () => {
      // Arrange
      writeFixture(root, 'src/orders.ts', 'export const assertTotal = 1;\n');
      await engine.advance();
      await engine.refreshCodeMap();

      // Act
      const found = control(engine);

      // Assert
      expect(found).toMatchObject({state: 'met', judgedBy: 'rule-pack'});
    });
  });
});

describe('a rule check in a repository whose commands nobody agreed to run', () => {
  const PROBLEM =
    'Nobody has yet agreed, on this machine, to run the commands of shop.';
  const engineNotAgreed = (): Engine =>
    new Engine({
      store,
      root,
      loops: new Map(),
      untrusted: () => null,
      unagreed: () => PROBLEM,
    });

  it('is refused though the definitions raise no question, with nothing read, run or recorded', async () => {
    // Arrange
    const engine = engineNotAgreed();
    writeFixture(root, 'package.json', {
      name: 'shop',
      scripts: {lint: writeToFile('ran.txt', 'yes')},
    });

    // Act
    const error = await engine.checkRules().catch((thrown: unknown) => thrown);

    // Assert
    expect(isLilCaddieError(error, 'E_UNTRUSTED')).toBe(true);
    expect(isLilCaddieError(error) ? error.message : '').toContain(PROBLEM);
    expect(isLilCaddieError(error) ? error.hint : '').toContain(
      'lilcaddie trust'
    );
    expect(ran()).toBe(false);
    expect(engine.ledgerHead()).toBe(0);
  });

  it('is the only thing refused: a gate still runs its command', async () => {
    // Arrange
    const loop = parseLoop(
      {
        name: 'work',
        phases: [
          {
            id: 'build',
            gates: [{type: 'command', run: writeToFile('ran.txt', 'yes')}],
          },
        ],
      },
      'test'
    );
    const engine = new Engine({
      store,
      root,
      loops: new Map([[loop.name, loop]]),
      untrusted: () => null,
      unagreed: () => PROBLEM,
    });
    engine.startRun('work');

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(advanced.outcome).toBe('completed');
    expect(ran()).toBe(true);
  });
});

describe('what a rule check says of a command', () => {
  interface Answer {
    readonly code: number;
    readonly timedOut: boolean;
    readonly output: string;
    readonly ran?: boolean;
    readonly cut?: boolean;
  }

  /**
   * Inside the sandbox another machine runs the commands: this is what it
   * answers, and what it says of the agreement. It gives back the commands it
   * was asked to run.
   */
  function machineAnswers(
    answer: Answer,
    problem: string | null = null
  ): readonly unknown[] {
    const asked: unknown[] = [];
    standInSandbox();
    vi.stubEnv(ENV.runner, 'http://127.0.0.1:9');
    vi.stubGlobal('fetch', (address: string, request: {body: string}) => {
      if (address.endsWith('/agreement')) {
        return Promise.resolve(Response.json({problem}));
      }
      asked.push(JSON.parse(request.body));
      return Promise.resolve(Response.json(answer));
    });
    return asked;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is no more than its exit code where it ran to its end', async () => {
    // Arrange
    machineAnswers({code: 1, timedOut: false, output: 'It failed.'});

    // Act
    const check = await engineThat(null).checkRules();

    // Assert
    expect(check.commands).toEqual([
      {kind: 'lint', run: 'npm run lint', code: 1},
    ]);
  });

  it.each<[string, Answer, string]>([
    [
      'it ran out of time',
      {code: 124, timedOut: true, output: ''},
      'timed-out',
    ],
    [
      'the machine that runs commands did not run it',
      {code: 1, timedOut: false, ran: false, output: ''},
      'not-run',
    ],
    [
      'the shell found no such program',
      {code: 127, timedOut: false, output: ''},
      'not-run',
    ],
    [
      'its output was cut',
      {code: 0, timedOut: false, cut: true, output: ''},
      'cut',
    ],
    [
      'it ran out of time with its output cut',
      {code: 124, timedOut: true, cut: true, output: ''},
      'timed-out',
    ],
    [
      'it did not run, whatever else is said of it',
      {code: 1, timedOut: true, ran: false, cut: true, output: ''},
      'not-run',
    ],
  ])('names the problem where %s', async (_when, answer, problem) => {
    // Arrange
    machineAnswers(answer);

    // Act
    const check = await engineThat(null).checkRules();

    // Assert
    expect(check.commands).toEqual([
      {kind: 'lint', run: 'npm run lint', code: answer.code, problem},
    ]);
    expect(check.met).toEqual([]);
  });

  it('is asked of the other machine as a command of the project’s own, with 10 minutes to run', async () => {
    // Arrange
    const asked = machineAnswers({code: 0, timedOut: false, output: ''});

    // Act
    await engineThat(null).checkRules();

    // Assert
    expect(asked).toEqual([
      {command: 'npm run lint', timeoutMs: 600_000, projectCommand: true},
    ]);
  });

  it('is nothing where the other machine says that nobody agreed: none is sent and nothing is recorded', async () => {
    // Arrange
    const problem =
      'Nobody has yet agreed, on this machine, to run the commands of shop.';
    const asked = machineAnswers(
      {code: 0, timedOut: false, output: ''},
      problem
    );
    const engine = engineThat(null);

    // Act
    const error = await engine.checkRules().catch((thrown: unknown) => thrown);

    // Assert
    expect(isLilCaddieError(error, 'E_UNTRUSTED')).toBe(true);
    expect(isLilCaddieError(error) ? error.message : '').toContain(
      `Nothing was run. ${problem}`
    );
    expect(isLilCaddieError(error) ? error.hint : '').toContain(
      'lilcaddie trust'
    );
    expect(asked).toEqual([]);
    expect(engine.ledgerHead()).toBe(0);
  });

  it.each([
    ['the first command', 0],
    ['the second command', 1],
  ])(
    'is nothing where the other machine refuses %s, and the earlier check stays the newest',
    async (_which, answered) => {
      // Arrange
      writeFixture(root, 'package.json', {
        name: 'shop',
        scripts: {lint: 'node lint.mjs', typecheck: 'node types.mjs'},
      });
      writeFixture(
        root,
        'docs/ENGINEERING.md',
        `${STANDARDS}\n\n### G1 — Type it\n\n_Enforced by: **typecheck**._\n`
      );
      const engine = engineThat(null);
      vi.stubEnv(ENV.now, '2026-12-22T10:00:00.000Z');
      machineAnswers({code: 0, timedOut: false, output: ''});
      await engine.checkRules();
      vi.stubEnv(ENV.now, '2026-12-22T11:00:00.000Z');
      let left = answered;
      vi.stubGlobal('fetch', (address: string) => {
        if (address.endsWith('/agreement')) {
          return Promise.resolve(Response.json({problem: null}));
        }
        left -= 1;
        return Promise.resolve(
          left >= 0
            ? Response.json({code: 1, timedOut: false, output: ''})
            : Response.json(
                {error: 'Nothing was run. It changed.', hint: 'Agree first.'},
                {status: 403}
              )
        );
      });

      // Act
      const error = await engine
        .checkRules()
        .catch((thrown: unknown) => thrown);

      // Assert
      expect(isLilCaddieError(error, 'E_UNTRUSTED')).toBe(true);
      expect(error).toMatchObject({
        message: 'Nothing was run. It changed.\n→ Agree first.',
        hint: 'Agree first.',
      });
      expect(
        queryEvents(store.db, {kind: 'rules.checked'}).events
      ).toHaveLength(1);
      expect(shown(engine).checkedAt).toBe('2026-12-22T10:00:00.000Z');
      expect(statesOf(shown(engine))).toEqual({
        D1: 'met',
        D9: 'met',
        G1: 'met',
        N2: 'not-checked',
      });
    }
  );

  it('is nothing where the other machine cannot be reached, with nothing run here instead or recorded', async () => {
    // Arrange
    standInSandbox();
    vi.stubEnv(ENV.runner, 'http://127.0.0.1:9/secret');
    lintThat('No problems.', 0);
    const engine = engineThat(null);

    // Act
    const error = await engine.checkRules().catch((thrown: unknown) => thrown);

    // Assert
    expect(isLilCaddieError(error, 'E_UNTRUSTED')).toBe(true);
    expect(isLilCaddieError(error) ? error.message : '').toContain(
      'Nothing was run.'
    );
    expect(ran()).toBe(false);
    expect(engine.ledgerHead()).toBe(0);
  });

  it('is recorded with the problem', async () => {
    // Arrange
    machineAnswers({code: 124, timedOut: true, output: ''});
    const engine = engineThat(null);

    // Act
    await engine.checkRules();

    // Assert
    const [event] = queryEvents(store.db, {kind: 'rules.checked'}).events;
    expect(event?.payload['commands']).toEqual([
      {kind: 'lint', run: 'npm run lint', code: 124, problem: 'timed-out'},
    ]);
  });

  it('meets no rule where its output was cut, though it ended without an error', async () => {
    // Arrange
    machineAnswers({
      code: 0,
      timedOut: false,
      cut: true,
      output: 'src/orders.ts:1:14: [D9] Use it.',
    });
    const engine = engineThat(null);

    // Act
    await engine.checkRules();

    // Assert
    expect(statesOf(shown(engine))).toEqual({
      D1: 'not-checked',
      D9: 'broken',
      N2: 'not-checked',
    });
  });

  it('keeps 1,000 places where rules are broken', async () => {
    // Arrange
    const lines = Array.from(
      {length: 1_000},
      (_, at) => `src/orders.ts:${at + 1}:1: [D1] Parse it.`
    );
    machineAnswers({code: 1, timedOut: false, output: lines.join('\n')});

    // Act
    const check = await engineThat(null).checkRules();

    // Assert
    expect(check.broken).toHaveLength(1_000);
    expect(check.broken.at(-1)).toEqual({
      rule: 'D1',
      file: 'src/orders.ts',
      line: 1_000,
    });
  });

  it('keeps no more than 1,000 places, one of each broken rule among them', async () => {
    // Arrange
    const lines = Array.from(
      {length: 1_001},
      (_, at) => `src/orders.ts:${at + 1}:1: [D1] Parse it.`
    );
    machineAnswers({
      code: 1,
      timedOut: false,
      output: [...lines, 'src/orders.ts:7:1: [D9] Use it.'].join('\n'),
    });

    // Act
    const check = await engineThat(null).checkRules();

    // Assert
    expect(check.broken).toHaveLength(1_000);
    expect(check.broken.filter(place => place.rule === 'D9')).toEqual([
      {rule: 'D9', file: 'src/orders.ts', line: 7},
    ]);
  });
});

describe('the result of an earlier rule check', () => {
  it('that says nothing of a problem is still read', async () => {
    // Arrange
    const engine = engineThat(null);
    await engine.refreshCodeMap();
    store.write(tx =>
      appendEvent(tx, {
        kind: 'rules.checked',
        actor: 'cli:ada',
        payload: {
          commands: [{kind: 'lint', run: 'npm run lint', code: 1}],
          broken: [{rule: 'D1', file: 'src/orders.ts', line: 1, by: 'lint'}],
          met: [],
          source: 'an earlier source',
        },
      })
    );

    // Act
    const view = shown(engine);

    // Assert
    expect(statesOf(view)).toEqual({
      D1: 'broken',
      D9: 'not-checked',
      N2: 'not-checked',
    });
  });

  async function checkedOnce(): Promise<Engine> {
    const engine = engineThat(null);
    lintThat('No problems.', 0);
    await engine.checkRules();
    return engine;
  }

  const outdatedIn = (view: ArchitectureView): readonly unknown[] =>
    view.rules
      .filter(rule => rule.state === 'met')
      .map(rule => [rule.id, rule.outdated]);

  it('is out of date once the text of a rule changes', async () => {
    // Arrange
    const engine = await checkedOnce();
    writeFixture(
      root,
      'docs/ENGINEERING.md',
      STANDARDS.replace('Parse outside data', 'Parse all data')
    );

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(outdatedIn(shown(engine))).toEqual([
      ['D1', true],
      ['D9', true],
    ]);
  });

  it('is out of date once another command enforces the rules', async () => {
    // Arrange
    const engine = await checkedOnce();
    writeFixture(root, 'package.json', {
      name: 'shop',
      packageManager: 'pnpm@10.0.0',
      scripts: {lint: 'node lint.mjs'},
    });

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(outdatedIn(shown(engine))).toEqual([
      ['D1', true],
      ['D9', true],
    ]);
  });

  it('is current while only a document without rules changes', async () => {
    // Arrange
    const engine = await checkedOnce();
    writeFixture(root, 'README.md', '# Shop\n');

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(outdatedIn(shown(engine))).toEqual([
      ['D1', false],
      ['D9', false],
    ]);
  });
});

describe('what the commands of a rule check run', () => {
  beforeEach(everyCommandPasses);

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const ALL_OUTDATED = [
    ['D1', true],
    ['D9', true],
  ];
  const NONE_OUTDATED = [
    ['D1', false],
    ['D9', false],
  ];

  /** The rules that are met, each with whether the check is out of date, after `change` was made to what it rested on. */
  async function afterChange(change: () => void): Promise<readonly unknown[]> {
    const engine = engineThat(null);
    await engine.checkRules();
    change();
    await engine.refreshCodeMap();
    return shown(engine)
      .rules.filter(rule => rule.state === 'met')
      .map(rule => [rule.id, rule.outdated]);
  }

  function writeScripts(
    file: string,
    scripts: Readonly<Record<string, string>>
  ): void {
    writeFixture(root, file, {
      name: file === 'package.json' ? 'shop' : 'api',
      workspaces: ['packages/*'],
      scripts,
    });
  }

  const PACKAGE = 'packages/api/package.json';

  it.each([
    [
      'the script itself changes',
      'package.json',
      {lint: 'eslint src'},
      {lint: 'eslint src --quiet'},
      ALL_OUTDATED,
    ],
    [
      'a script that it starts changes',
      'package.json',
      {lint: 'npm run code', code: 'eslint src'},
      {lint: 'npm run code', code: 'node nothing.mjs'},
      ALL_OUTDATED,
    ],
    [
      'the script of a package that it hands on to changes',
      PACKAGE,
      {lint: 'eslint src'},
      {lint: 'node nothing.mjs'},
      ALL_OUTDATED,
    ],
    [
      'only a script that it does not start changes',
      'package.json',
      {lint: 'eslint src', build: 'tsc'},
      {lint: 'eslint src', build: 'node build.mjs'},
      NONE_OUTDATED,
    ],
  ])(
    'puts the rules it met out of date where %s',
    async (_, file, before, after, expected) => {
      // Arrange
      if (file === PACKAGE) {
        writeScripts('package.json', {lint: 'turbo run lint'});
      }
      writeScripts(file, before);

      // Act
      const met = await afterChange(() => {
        writeScripts(file, after);
      });

      // Assert
      expect(met).toEqual(expected);
    }
  );

  it.each([
    [
      'the name of a script that npm runs before it',
      {lint: 'eslint src', prelint: 'node ready.mjs'},
      'package.json',
      {lint: 'eslint src', prelint: 'node other.mjs'},
    ],
    [
      'the name of a script that npm runs after it',
      {lint: 'eslint src', postlint: 'node tidy.mjs'},
      'package.json',
      {lint: 'eslint src', postlint: 'node other.mjs'},
    ],
    [
      'node --run',
      {lint: 'node --run code', code: 'eslint src'},
      'package.json',
      {lint: 'node --run code', code: 'node nothing.mjs'},
    ],
    [
      'a runner of scripts',
      {lint: 'run-s code', code: 'eslint src'},
      'package.json',
      {lint: 'run-s code', code: 'node nothing.mjs'},
    ],
    [
      'a pattern of a runner of scripts',
      {lint: 'run-p code:*', 'code:js': 'eslint src'},
      'package.json',
      {lint: 'run-p code:*', 'code:js': 'node nothing.mjs'},
    ],
    [
      'a pattern of pnpm',
      {lint: 'pnpm run "/^code:(js|css)$/"', 'code:js': 'eslint src'},
      'package.json',
      {
        lint: 'pnpm run "/^code:(js|css)$/"',
        'code:js': 'node nothing.mjs',
      },
    ],
    [
      'the name of its workspace',
      {lint: 'npm run lint -w api'},
      PACKAGE,
      {lint: 'node nothing.mjs'},
    ],
    [
      'the folder of its package',
      {lint: 'npm --prefix packages/api run lint'},
      PACKAGE,
      {lint: 'node nothing.mjs'},
    ],
    [
      'going to the folder of its package',
      {lint: 'cd packages/api && npm run lint'},
      PACKAGE,
      {lint: 'node nothing.mjs'},
    ],
  ])(
    'puts the rules it met out of date where a script changes that it starts by %s',
    async (_, scripts, file, after) => {
      // Arrange
      writeScripts('package.json', scripts);
      writeScripts(PACKAGE, {lint: 'eslint src'});

      // Act
      const met = await afterChange(() => {
        writeScripts(file, after);
      });

      // Assert
      expect(met).toEqual(ALL_OUTDATED);
    }
  );

  it.each([
    'turbo run lint',
    'turbo run lint --filter=api',
    'turbo run api#lint',
    'npx turbo@2 run lint',
    'npx -y turbo@latest run lint',
    'node_modules/.bin/turbo run lint',
    'npx lerna@8 run lint',
    'nx run api:lint',
    'nx run api:lint:production',
    'npm run lint --workspaces',
    'npm run lint --ws',
    'npm run lint --workspace api',
    'pnpm -r lint',
    'npx pnpm@9 -r lint',
    'pnpm recursive run lint',
    'pnpm --filter api lint',
    'pnpm -F api lint',
    'pnpm --dir packages/api lint',
    'pnpm -C packages/api lint',
    'yarn --cwd packages/api lint',
    'yarn workspace api lint',
    'yarn workspaces foreach run lint',
    'cd packages/api; npm run lint',
    'pushd packages/api && npm run lint',
    '(cd packages/api && npm run lint)',
  ])(
    'puts the rules it met out of date where the script of a package changes that it reaches by: %s',
    async lint => {
      // Arrange
      writeScripts('package.json', {lint});
      writeScripts(PACKAGE, {lint: 'eslint src'});

      // Act
      const met = await afterChange(() => {
        writeScripts(PACKAGE, {lint: 'node nothing.mjs'});
      });

      // Assert
      expect(met).toEqual(ALL_OUTDATED);
    }
  );

  it.each([
    'run-s code:{js,css}',
    'run-s "code:@(js|css)"',
    'run-p code:?s',
    'concurrently npm:code:js',
    'concurrently "npm:code:*"',
    'npm run code:js --silent',
  ])(
    'puts the rules it met out of date where a script of the same package changes that it reaches by: %s',
    async lint => {
      // Arrange
      writeScripts('package.json', {lint, 'code:js': 'eslint src'});

      // Act
      const met = await afterChange(() => {
        writeScripts('package.json', {lint, 'code:js': 'node nothing.mjs'});
      });

      // Assert
      expect(met).toEqual(ALL_OUTDATED);
    }
  );

  it.each([
    'npm --prefix website run lint',
    'cd website && npm run lint',
    'yarn --cwd website lint',
  ])(
    'puts the rules it met out of date where a script changes of a package that is no member of the workspace: %s',
    async lint => {
      // Arrange
      writeScripts('package.json', {lint});
      writeScripts('website/package.json', {lint: 'eslint src'});

      // Act
      const met = await afterChange(() => {
        writeScripts('website/package.json', {lint: 'node nothing.mjs'});
      });

      // Assert
      expect(met).toEqual(ALL_OUTDATED);
    }
  );

  it.each([
    'eslint src',
    'eslint src && tsc --noEmit',
    'npx eslint src/code',
    'npm run code',
    'npm run code -- --fix',
    'npm run code && eslint src',
    'npm run "code"',
    'yarn run code',
    'node --run code',
    'npx eslint code/src',
    'eslint src --code',
  ])(
    'leaves the rules it met as they were where scripts change that it does not start, by: %s',
    async lint => {
      // Arrange
      const code = 'eslint src';
      writeScripts('package.json', {lint, code, build: 'tsc'});
      writeScripts(PACKAGE, {lint: 'eslint src', code});

      // Act
      const met = await afterChange(() => {
        writeScripts('package.json', {lint, code, build: 'node build.mjs'});
        writeScripts(PACKAGE, {
          lint: 'node nothing.mjs',
          code: 'node other.mjs',
        });
      });

      // Assert
      expect(met).toEqual(NONE_OUTDATED);
    }
  );

  it.each([
    [
      'by options that reach a script it starts',
      'npm run code -- --workspaces',
      {code: 'npm run deep', deep: 'eslint src'},
      PACKAGE,
      {deep: 'eslint src'},
      {deep: 'node nothing.mjs'},
    ],
    [
      'by options that reach a later command of a script',
      'npm run code -- --workspaces',
      {code: 'tsc && npm run deep', deep: 'eslint src'},
      PACKAGE,
      {deep: 'eslint src'},
      {deep: 'node nothing.mjs'},
    ],
    [
      'by a name that only begins with that of one started without run',
      'npm test:unit',
      {'test:unit': 'eslint src'},
      PACKAGE,
      {build: 'eslint src'},
      {build: 'node nothing.mjs'},
    ],
    [
      'by its name after the options of another',
      'npm run code -- build',
      {code: 'eslint src'},
      PACKAGE,
      {build: 'eslint src'},
      {build: 'node nothing.mjs'},
    ],
    [
      'by a command of npm that has the name of a script',
      'npm ci && eslint src',
      {ci: 'eslint src'},
      PACKAGE,
      {prepare: 'eslint src'},
      {prepare: 'node nothing.mjs'},
    ],
    [
      'by a command of npm that starts two scripts',
      'npm restart',
      {restart: 'eslint src'},
      PACKAGE,
      {start: 'eslint src'},
      {start: 'node nothing.mjs'},
    ],
    [
      'by a name that could be a command of the package manager',
      'yarn code',
      {code: 'eslint src'},
      PACKAGE,
      {build: 'eslint src'},
      {build: 'node nothing.mjs'},
    ],
    [
      'by the tests of bun, which are not the script of that name',
      'bun test',
      {test: 'eslint src'},
      PACKAGE,
      {build: 'eslint src'},
      {build: 'node nothing.mjs'},
    ],
    [
      'by a program that is not known, with its name',
      'just code',
      {},
      PACKAGE,
      {code: 'eslint src'},
      {code: 'node nothing.mjs'},
    ],
    [
      'by a program that is not known, with its name after a package',
      'moon run api:code',
      {},
      PACKAGE,
      {code: 'eslint src'},
      {code: 'node nothing.mjs'},
    ],
    [
      'by a program that is not known, with a pattern',
      'just "code:*"',
      {},
      PACKAGE,
      {'code:js': 'eslint src'},
      {'code:js': 'node nothing.mjs'},
    ],
    [
      'by a program that is not known, with a pattern after a package',
      'moon run api:cod*',
      {},
      PACKAGE,
      {code: 'eslint src'},
      {code: 'node nothing.mjs'},
    ],
  ])(
    'puts the rules it met out of date where a script changes that it may start %s: %s',
    async (_, lint, scripts, file, before, after) => {
      // Arrange
      writeScripts('package.json', {...scripts, lint});
      writeScripts(file, before);

      // Act
      const met = await afterChange(() => {
        writeScripts(file, after);
      });

      // Assert
      expect(met).toEqual(ALL_OUTDATED);
    }
  );

  it.each([
    ['npm test', 'test'],
    ['pnpm start', 'start'],
  ])(
    'follows a script that is started without the word run: %s',
    async (lint, name) => {
      // Arrange
      writeScripts('package.json', {lint, [name]: 'eslint src'});
      writeScripts(PACKAGE, {build: 'tsc'});

      // Act
      const other = await afterChange(() => {
        writeScripts(PACKAGE, {build: 'node build.mjs'});
      });
      const own = await afterChange(() => {
        writeScripts('package.json', {lint, [name]: 'node nothing.mjs'});
      });

      // Assert
      expect([other, own]).toEqual([NONE_OUTDATED, ALL_OUTDATED]);
    }
  );

  it('puts the rules it met out of date where a script changes beside an entry that is no text', async () => {
    // Arrange
    const scriptsWith = (lint: string): void => {
      writeFixture(root, PACKAGE, {
        name: 'api',
        scripts: {'//': ['a note'], lint},
      });
    };
    writeScripts('package.json', {lint: 'turbo run lint'});
    scriptsWith('eslint src');

    // Act
    const met = await afterChange(() => {
      scriptsWith('node nothing.mjs');
    });

    // Assert
    expect(met).toEqual(ALL_OUTDATED);
  });

  it('leaves the rules it met as they were where a package without scripts, no member of the workspace, comes', async () => {
    // Arrange
    writeScripts('package.json', {lint: 'turbo run lint'});
    writeScripts(PACKAGE, {lint: 'eslint src'});

    // Act
    const met = await afterChange(() => {
      writeFixture(root, 'website/package.json', {name: 'website'});
    });

    // Assert
    expect(met).toEqual(NONE_OUTDATED);
  });

  it('counts no script of a package, no member of the workspace, that became a link out of the repository', async () => {
    // Arrange
    writeScripts('package.json', {lint: 'turbo run lint'});
    writeScripts('website/package.json', {lint: 'eslint src'});
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-away-'));
    try {
      const engine = engineThat(null);
      await engine.checkRules();
      const folder = path.join(root, 'website');
      fs.cpSync(folder, outside, {recursive: true});
      fs.rmSync(folder, {recursive: true});
      fs.symlinkSync(outside, folder, 'junction');

      // Act
      const {rules} = shown(engine);

      // Assert
      expect(
        rules
          .filter(rule => rule.state === 'met')
          .map(rule => [rule.id, rule.outdated])
      ).toEqual(ALL_OUTDATED);
    } finally {
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });

  it.each(['clippy.toml', '.editorconfig'])(
    'puts the rules it met out of date where the configuration of a tool changes at the top of an application without a package.json: %s',
    async file => {
      // Arrange
      fs.rmSync(path.join(root, 'package.json'));
      writeFixture(root, 'Cargo.toml', '[package]\nname = "shop"\n');
      writeFixture(root, file, '# one\n');

      // Act
      const met = await afterChange(() => {
        writeFixture(root, file, '# two\n');
      });

      // Assert
      expect(met).toEqual(ALL_OUTDATED);
    }
  );

  it('puts the rules it met out of date where a package became a link out of the repository, though the same is there', async () => {
    // Arrange
    writeScripts(PACKAGE, {});
    writeFixture(root, 'packages/api/tsconfig.json', '{"a": 1}');
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-away-'));
    try {
      const engine = engineThat(null);
      await engine.checkRules();
      const folder = path.join(root, 'packages/api');
      fs.cpSync(folder, outside, {recursive: true});
      fs.rmSync(folder, {recursive: true});
      fs.symlinkSync(outside, folder, 'junction');

      // Act
      const {rules} = shown(engine);

      // Assert
      expect(
        rules
          .filter(rule => rule.state === 'met')
          .map(rule => [rule.id, rule.outdated])
      ).toEqual(ALL_OUTDATED);
    } finally {
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });

  it.runIf(fileLinksCanBeMade())(
    'puts the rules it met out of date where what a linked configuration leads to in the repository changes',
    async () => {
      // Arrange
      writeFixture(root, 'shared/base.json', '{"a": 1}');
      fs.symlinkSync(
        path.join(root, 'shared/base.json'),
        path.join(root, 'tsconfig.json'),
        'file'
      );

      // Act
      const met = await afterChange(() => {
        writeFixture(root, 'shared/base.json', '{"a": 2}');
      });

      // Assert
      expect(met).toEqual(ALL_OUTDATED);
    }
  );

  it.runIf(fileLinksCanBeMade())(
    'does not read a linked configuration that leads out of the repository',
    async () => {
      // Arrange
      const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-away-'));
      try {
        writeFixture(outside, 'base.json', '{"a": 1}');
        fs.symlinkSync(
          path.join(outside, 'base.json'),
          path.join(root, 'tsconfig.json'),
          'file'
        );

        // Act
        const met = await afterChange(() => {
          writeFixture(outside, 'base.json', '{"a": 2}');
        });

        // Assert
        expect(met).toEqual(NONE_OUTDATED);
      } finally {
        fs.rmSync(outside, {recursive: true, force: true});
      }
    }
  );

  it('puts the rules it met out of date where the folder of a package cannot be listed, and not as one that holds no configuration', async () => {
    // Arrange
    writeScripts(PACKAGE, {});
    const engine = engineThat(null);
    await engine.checkRules();
    fs.rmSync(path.join(root, 'packages/api'), {recursive: true});

    // Act
    const {rules} = shown(engine);

    // Assert
    expect(
      rules
        .filter(rule => rule.state === 'met')
        .map(rule => [rule.id, rule.outdated])
    ).toEqual(ALL_OUTDATED);
  });

  it.each([
    'eslint.config.js',
    '.eslintrc',
    '.eslintrc.json',
    '.oxlintrc.json',
    'biome.json',
    'biome.jsonc',
    'tsconfig.json',
    'tsconfig.build.json',
    'jsconfig.json',
    'deno.json',
    'deno.jsonc',
    'pyproject.toml',
    'setup.cfg',
    'ruff.toml',
    '.ruff.toml',
    '.flake8',
    '.pylintrc',
    'mypy.ini',
    '.mypy.ini',
    'pyrightconfig.json',
    '.golangci.yml',
    'clippy.toml',
    '.clippy.toml',
    '.rubocop.yml',
    '.stylelintrc',
    '.stylelintrc.json',
    'checkstyle.xml',
    'detekt.yml',
    '.editorconfig',
    'packages/api/tsconfig.json',
    'packages/api/.eslintrc.json',
  ])(
    'puts the rules it met out of date where the configuration of a tool changes: %s',
    async file => {
      // Arrange
      writeScripts(PACKAGE, {});
      writeFixture(root, file, '// one\n');

      // Act
      const met = await afterChange(() => {
        writeFixture(root, file, '// two\n');
      });

      // Assert
      expect(met).toEqual(ALL_OUTDATED);
    }
  );

  it.each([
    [
      'comes',
      (): void => undefined,
      (): void => {
        writeFixture(root, 'tsconfig.json', '{}');
      },
    ],
    [
      'is gone',
      (): void => {
        writeFixture(root, 'tsconfig.json', '{}');
      },
      (): void => {
        fs.rmSync(path.join(root, 'tsconfig.json'));
      },
    ],
  ])(
    'puts the rules it met out of date where such a configuration %s',
    async (_, before, change) => {
      // Arrange
      before();

      // Act
      const met = await afterChange(change);

      // Assert
      expect(met).toEqual(ALL_OUTDATED);
    }
  );

  it.each([
    ['a tool writes its cache', 'tsconfig.tsbuildinfo', '{"version": 2}'],
    ['a linter writes its cache', '.eslintcache', '[2]'],
    ['a folder of no package holds one', 'docs/tsconfig.json', '{"a": 2}'],
    ['one is written again as it was', 'tsconfig.json', '{"a": 1}'],
  ])(
    'leaves the rules it met as they were where %s: %s',
    async (_, file, after) => {
      // Arrange
      writeFixture(root, 'tsconfig.json', '{"a": 1}');
      writeFixture(root, 'docs/tsconfig.json', '{"a": 1}');

      // Act
      const met = await afterChange(() => {
        writeFixture(root, file, after);
      });

      // Assert
      expect(met).toEqual(NONE_OUTDATED);
    }
  );
});

describe('what a rule check rests on', () => {
  const outdatedNow = (engine: Engine): readonly unknown[] =>
    shown(engine)
      .rules.filter(rule => rule.state === 'met')
      .map(rule => [rule.id, rule.outdated]);

  it('is the source from before its commands ran, so one that changes a file leaves it out of date', async () => {
    // Arrange
    const engine = engineThat(null);
    writeFixture(
      root,
      'lint.mjs',
      "import {writeFileSync} from 'node:fs';\nwriteFileSync('src/orders.ts', 'export const orders = 2_000;');\n"
    );
    await engine.checkRules();

    // Act
    await engine.refreshCodeMap();

    // Assert
    expect(outdatedNow(engine)).toEqual([
      ['D1', true],
      ['D9', true],
    ]);
  });

  it('is every enforcer a rule names: one that a person also enforces is not met by its command', async () => {
    // Arrange
    writeFixture(
      root,
      'docs/ENGINEERING.md',
      STANDARDS.replace('**lint**', '**lint** and **review**')
    );
    const engine = engineThat(null);
    lintThat('No problems.', 0);

    // Act
    const check = await engine.checkRules();

    // Assert
    expect(check.met).toEqual(['D9']);
    expect(statesOf(shown(engine))).toEqual({
      D1: 'not-checked',
      D9: 'met',
      N2: 'not-checked',
    });
  });

  it('is a record that can be read: a damaged one is refused, naming the command that replaces it', async () => {
    // Arrange
    const engine = engineThat(null);
    await engine.refreshCodeMap();
    store.write(tx =>
      appendEvent(tx, {
        kind: 'rules.checked',
        actor: 'cli:ada',
        payload: {commands: 'none', broken: [], met: ['D1'], source: 'x'},
      })
    );

    // Act
    const error = thrownBy(() => engine.architectureOf());

    // Assert
    expect(isLilCaddieError(error, 'E_INVARIANT')).toBe(true);
    expect(isLilCaddieError(error) ? error.hint : '').toContain(
      '`lilcaddie map check`'
    );
  });
});

describe('a rule check of a project with no command that a rule names', () => {
  it('is told as one that ran no command, not as when the rules were last checked', async () => {
    // Arrange
    writeFixture(root, 'package.json', {name: 'shop'});
    vi.stubEnv(ENV.now, '2026-12-22T10:00:00.000Z');
    const engine = engineThat(null);

    // Act
    const check = await engine.checkRules();

    // Assert
    expect(check.commands).toEqual([]);
    const told = describeArchitecture(engine.architectureOf());
    expect(told).toContain(
      'The last check, at 2026-12-22T10:00:00.000Z, ran no command: the project has none that a rule names.'
    );
    expect(told).not.toContain('last checked at');
    expect(told).not.toContain('never been checked');
  });
});

describe('a rule that the output of a command names, but at no place that can be read', () => {
  const ruleIn = (engine: Engine, id: string): RuleView | undefined =>
    shown(engine).rules.find(rule => rule.id === id);

  it.each([
    [
      'ESLint, compact',
      'src/orders.ts: line 1, col 14, Warning - D1: Parse it.',
    ],
    ['GitHub', '::warning file=src/orders.ts,line=1::D1 Parse it.'],
    ['an id with no brackets', 'src/orders.ts:1:14: warning D1: Parse it.'],
    [
      'two ids in one bracket',
      'src/orders.ts:1:14: warning [D1, D2] Parse it.',
    ],
    ['no place at all', 'warning [D1] Parse it.'],
  ])('is not met, though the command passed: %s', async (_, output) => {
    // Arrange
    const engine = engineThat(null);
    lintThat(output, 0);

    // Act
    const check = await engine.checkRules();

    // Assert
    expect(check.broken).toEqual([]);
    expect(check.met).toEqual(['D9']);
    expect(ruleIn(engine, 'D1')).toMatchObject({
      state: 'not-checked',
      judgedBy: 'lint',
      named: true,
      places: [],
    });
  });

  it('is not broken either where the command passed', async () => {
    // Arrange
    const engine = engineThat(null);
    lintThat('Rule [D1] is fine.', 0);

    // Act
    const check = await engine.checkRules();

    // Assert
    expect(check.broken).toEqual([]);
  });

  it('is told as neither broken nor met', async () => {
    // Arrange
    const engine = engineThat(null);
    lintThat('src/orders.ts:1:14: warning D1: Parse it.', 0);
    await engine.checkRules();

    // Act
    const text = describeArchitecture(engine.architectureOf());

    // Assert
    expect(text).toContain(
      'Lint names it in its output, but where could not be read, so it counts as neither broken nor met.'
    );
  });

  it('is recorded with the check', async () => {
    // Arrange
    const engine = engineThat(null);
    lintThat('src/orders.ts:1:14: warning D1: Parse it.', 0);

    // Act
    await engine.checkRules();

    // Assert
    const [event] = queryEvents(store.db, {kind: 'rules.checked'}).events;
    expect(event?.payload).toMatchObject({named: ['D1'], met: ['D9']});
  });

  it('is named where the command failed too', async () => {
    // Arrange
    const engine = engineThat(null);
    lintThat('src/orders.ts:1:14: error D1: Parse it.', 1);

    // Act
    await engine.checkRules();

    // Assert
    expect(ruleIn(engine, 'D1')).toMatchObject({
      state: 'not-checked',
      judgedBy: 'lint',
      named: true,
    });
  });

  it('is not met where a command that does not enforce it names it', async () => {
    // Arrange
    writeFixture(root, 'package.json', {
      name: 'shop',
      scripts: {lint: 'node lint.mjs', typecheck: 'node types.mjs'},
    });
    writeFixture(
      root,
      'docs/ENGINEERING.md',
      `${STANDARDS}\n\n### G1 — Type it\n\n_Enforced by: **typecheck**._\n`
    );
    writeFixture(
      root,
      'types.mjs',
      "console.log('src/orders.ts(1,14): warning D1: Parse it.');\n"
    );
    const engine = engineThat(null);
    lintThat('No problems.', 0);

    // Act
    const check = await engine.checkRules();

    // Assert
    expect(check.met).toEqual(['D9', 'G1']);
    expect(ruleIn(engine, 'D1')).toMatchObject({
      state: 'not-checked',
      judgedBy: 'typecheck',
      named: true,
    });
  });

  it.each(['D10', 'D1x', 'AD1'])(
    'is only one named as a whole word: not by %s',
    async word => {
      // Arrange
      const engine = engineThat(null);
      lintThat(`warning ${word}: Parse it.`, 0);

      // Act
      await engine.checkRules();

      // Assert
      const found = ruleIn(engine, 'D1');
      expect(found).toMatchObject({state: 'met', judgedBy: 'lint'});
      expect(found).not.toHaveProperty('named');
    }
  );

  it('is broken, and no more than that, where another message gives its place', async () => {
    // Arrange
    const engine = engineThat(null);
    lintThat('src/orders.ts:1:14: [D1] Parse it.\nSee D1.', 0);

    // Act
    await engine.checkRules();

    // Assert
    const found = ruleIn(engine, 'D1');
    expect(found).toMatchObject({
      state: 'broken',
      places: [{file: 'src/orders.ts', line: 1}],
    });
    expect(found).not.toHaveProperty('named');
  });
});

describe('a rule whose text names the tool that enforces it', () => {
  it.each([
    ['ESLint', 'clippy', 'lint'],
    ['oxlint', 'stylelint', 'lint'],
    ['ruff', 'pylint', 'lint'],
    ['Biome', 'RuboCop', 'lint'],
    ['stylelint', 'ESLint', 'lint'],
    ['tsc', 'mypy', 'typecheck'],
    ['pyright', 'tsc', 'typecheck'],
  ])(
    'is met only where the script that ran names that tool: %s, and not %s',
    async (seen, unseen, script) => {
      // Arrange
      writeFixture(root, 'package.json', {
        name: 'shop',
        scripts: {[script]: `node lint.mjs ${seen.toLowerCase()}`},
      });
      writeFixture(
        root,
        'docs/ENGINEERING.md',
        [
          `### D1 — Parse\n\n_Enforced by: **${seen}**._\n`,
          `### D9 — One clock\n\n_Enforced by: **${unseen}**._\n`,
          `### G1 — Type it\n\n_Enforced by: **${script}**._\n`,
        ].join('\n')
      );
      const engine = engineThat(null);
      lintThat('No problems.', 0);

      // Act
      const check = await engine.checkRules();

      // Assert
      expect(check.met).toEqual(['D1', 'G1']);
      const told = describeArchitecture(engine.architectureOf());
      const line = told.split('\n').find(one => one.startsWith('- D9 — '));
      expect(line?.toLowerCase()).toContain(
        `${unseen.toLowerCase()} was not seen among what the ${script} command runs`
      );
    }
  );
});

describe('a rule whose text names a check of its command', () => {
  it.each([
    ['no-explicit-any', 'no-explicit-any', 0],
    ['no-explicit-any', '@typescript-eslint/no-explicit-any', 0],
    ['no-explicit-any', 'typescript(no-explicit-any)', 0],
    ['typescript/no-explicit-any', 'typescript/no-explicit-any', 0],
    ['no-explicit-any', 'no-explicit-any', 1],
  ])(
    'is neither met nor broken where the output names that check: %s, as %s, with exit code %i',
    async (check, printed, exits) => {
      // Arrange
      writeFixture(
        root,
        'docs/ENGINEERING.md',
        `### D1 — Parse\n\n_Enforced by: **lint** (\`${check}\`)._\n`
      );
      const engine = engineThat(null);
      lintThat(`src/orders.ts:1:14: Unexpected any. ${printed}`, exits);

      // Act
      await engine.checkRules();

      // Assert
      expect(shown(engine).rules).toMatchObject([
        {
          id: 'D1',
          state: 'not-checked',
          judgedBy: 'lint',
          named: true,
          places: [],
        },
      ]);
    }
  );

  it('is met where the output names only a check whose name is longer', async () => {
    // Arrange
    writeFixture(
      root,
      'docs/ENGINEERING.md',
      [
        '### D1 — Parse\n\n_Enforced by: **lint** (`no-any`)._\n',
        '### D9 — One clock\n\n_Enforced by: **lint** (`no-date`)._\n',
      ].join('\n')
    );
    const engine = engineThat(null);
    lintThat('warning acme/no-any\nwarning no-date-now\nwarning my-no-date', 0);

    // Act
    const check = await engine.checkRules();

    // Assert
    expect(check.met).toEqual(['D9']);
  });
});

describe('a rule whose id the output writes in another letter case', () => {
  it('is named there, so it is not met', async () => {
    // Arrange
    const engine = engineThat(null);
    lintThat('src/orders.ts: warning d1: Parse it.', 0);

    // Act
    const check = await engine.checkRules();

    // Assert
    expect(check.met).toEqual(['D9']);
    expect(shown(engine).rules.find(rule => rule.id === 'D1')).toMatchObject({
      state: 'not-checked',
      named: true,
    });
  });
});

describe('the tool a rule names, where its command only hands on or is the tool itself', () => {
  /** The rules D1 and D9, each enforced by one tool. */
  function writeRules(first: string, second: string): void {
    writeFixture(
      root,
      'docs/ENGINEERING.md',
      [
        `### D1 — Parse\n\n_Enforced by: **${first}**._\n`,
        `### D9 — One clock\n\n_Enforced by: **${second}**._\n`,
      ].join('\n')
    );
  }

  beforeEach(everyCommandPasses);

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['turbo run typecheck', {typecheck: 'tsc --noEmit'}, ['D1']],
    ['turbo run typecheck', {typecheck: 'node types.mjs', build: 'tsc'}, []],
    ['nx run-many -t typecheck', {typecheck: 'tsc --noEmit'}, ['D1']],
    ['node types.mjs', {typecheck: 'tsc --noEmit'}, []],
  ])(
    'is seen where the scripts of that name in the packages name it: %s, with %j, meets %j',
    async (script, scripts, met) => {
      // Arrange
      writeFixture(root, 'package.json', {
        name: 'shop',
        workspaces: ['packages/*'],
        scripts: {typecheck: script},
      });
      writeFixture(root, 'packages/api/package.json', {name: 'api', scripts});
      writeRules('tsc', 'mypy');

      // Act
      const check = await engineThat(null).checkRules();

      // Assert
      expect(check.met).toEqual(met);
    }
  );

  it.each([
    ['pnpm -r lint', {lint: 'oxlint src'}, ['D1']],
    ['pnpm -r lint', {lint: 'node lint.mjs', fix: 'oxlint --fix'}, []],
    ['pnpm --recursive run lint', {lint: 'oxlint src'}, ['D1']],
    ['npm run lint --workspaces', {lint: 'oxlint src'}, ['D1']],
    ['lerna run lint', {lint: 'oxlint src'}, ['D1']],
  ])(
    'is seen so for a linter too: %s, with %j, meets %j',
    async (script, scripts, met) => {
      // Arrange
      writeFixture(root, 'package.json', {
        name: 'shop',
        workspaces: ['packages/*'],
        scripts: {lint: script},
      });
      writeFixture(root, 'packages/api/package.json', {name: 'api', scripts});
      writeRules('oxlint', 'pylint');

      // Act
      const check = await engineThat(null).checkRules();

      // Assert
      expect(check.met).toEqual(met);
    }
  );

  it.each([
    [
      'one of two names another program',
      'turbo run typecheck',
      {typecheck: 'tsc --noEmit'},
      {typecheck: 'node types.mjs'},
      [],
    ],
    [
      'both name it',
      'turbo run typecheck',
      {typecheck: 'tsc --noEmit'},
      {typecheck: 'tsc -b'},
      ['D1'],
    ],
    [
      'one has no such script',
      'turbo run typecheck',
      {typecheck: 'tsc --noEmit'},
      {build: 'node build.mjs'},
      ['D1'],
    ],
    [
      'one names it in a script that this script starts',
      'turbo run typecheck',
      {typecheck: 'pnpm run types', types: 'tsc --noEmit'},
      {typecheck: 'tsc -b'},
      ['D1'],
    ],
    [
      'one does not name it, but the script of the root does',
      'tsc -b && turbo run typecheck',
      {typecheck: 'tsc --noEmit'},
      {typecheck: 'node types.mjs'},
      ['D1'],
    ],
  ])(
    'is seen where every package that has the script names it, or the root: %s',
    async (_, script, api, web, met) => {
      // Arrange
      writeFixture(root, 'package.json', {
        name: 'shop',
        workspaces: ['packages/*'],
        scripts: {typecheck: script},
      });
      writeFixture(root, 'packages/api/package.json', {
        name: 'api',
        scripts: api,
      });
      writeFixture(root, 'packages/web/package.json', {
        name: 'web',
        scripts: web,
      });
      writeRules('tsc', 'mypy');

      // Act
      const check = await engineThat(null).checkRules();

      // Assert
      expect(check.met).toEqual(met);
    }
  );

  it('is told as not seen where only one of two packages names it', async () => {
    // Arrange
    writeFixture(root, 'package.json', {
      name: 'shop',
      workspaces: ['packages/*'],
      scripts: {lint: 'pnpm -r lint'},
    });
    writeFixture(root, 'packages/api/package.json', {
      name: 'api',
      scripts: {lint: 'oxlint src'},
    });
    writeFixture(root, 'packages/web/package.json', {
      name: 'web',
      scripts: {lint: 'node lint.mjs'},
    });
    writeRules('oxlint', 'lint');
    const engine = engineThat(null);
    await engine.checkRules();

    // Act
    const told = describeArchitecture(engine.architectureOf());

    // Assert
    expect(told.split('\n').find(one => one.startsWith('- D1 — '))).toContain(
      'oxlint was not seen among what the lint command runs'
    );
  });

  it('is looked for once in each script, though they start each other', async () => {
    // Arrange
    writeFixture(root, 'package.json', {
      name: 'shop',
      scripts: {lint: 'npm run code', code: 'npm run lint && eslint src'},
    });
    writeRules('eslint', 'oxlint');

    // Act
    const check = await engineThat(null).checkRules();

    // Assert
    expect(check.met).toEqual(['D1']);
  });

  it('is not seen in the name of its configuration', async () => {
    // Arrange
    writeFixture(root, 'package.json', {
      name: 'shop',
      scripts: {lint: 'node lint.mjs eslint.config.js && oxlint src'},
    });
    writeRules('eslint', 'oxlint');

    // Act
    const check = await engineThat(null).checkRules();

    // Assert
    expect(check.met).toEqual(['D9']);
  });

  it('is recorded as not seen only with the kind of command that could run it', async () => {
    // Arrange
    writeFixture(root, 'package.json', {
      name: 'shop',
      scripts: {lint: 'node lint.mjs', typecheck: 'node types.mjs'},
    });
    writeRules('eslint', 'tsc');

    // Act
    await engineThat(null).checkRules();

    // Assert
    const [event] = queryEvents(store.db, {kind: 'rules.checked'}).events;
    expect(event?.payload['commands']).toEqual([
      {kind: 'lint', run: 'npm run lint', code: 0, unseen: ['eslint']},
      {kind: 'typecheck', run: 'npm run typecheck', code: 0, unseen: ['tsc']},
    ]);
  });

  it('is seen where the command itself names it', async () => {
    // Arrange
    fs.rmSync(path.join(root, 'package.json'));
    writeFixture(root, 'Cargo.toml', '[package]\nname = "shop"\n');
    writeRules('clippy', 'ruff');

    // Act
    const check = await engineThat(null).checkRules();

    // Assert
    expect(check.commands).toEqual([
      {kind: 'lint', run: 'cargo clippy', code: 0},
    ]);
    expect(check.met).toEqual(['D1']);
  });

  it('is named with the rule where it was not seen', async () => {
    // Arrange
    writeRules('lint', 'clippy');
    const engine = engineThat(null);
    await engine.checkRules();

    // Act
    const told = describeArchitecture(engine.architectureOf());

    // Assert
    expect(told.split('\n').find(one => one.startsWith('- D9 — '))).toContain(
      'clippy was not seen among what the lint command runs'
    );
  });
});

const PACK = '.lilcaddie/standards/packs/orders.json';

function writePack(): void {
  writeFixture(root, PACK, {
    id: 'orders',
    title: 'Order rules',
    controls: [
      {
        id: 'orders.total-not-negative',
        title: 'An order total is never negative',
        domain: 'business',
        checks: [
          {type: 'grep', paths: ['src/**/*.ts'], pattern: 'assertTotal'},
        ],
      },
    ],
  });
}

describe('the map where the record of what a person approved cannot be read', () => {
  beforeEach(() => {
    store.db.run(sql`DROP TABLE standard_signoffs`);
  });

  it('is not shown as if nobody had approved a rule pack, but fails with the reason', async () => {
    // Arrange
    writePack();
    const engine = engineThat(null);
    await engine.refreshCodeMap();

    // Act
    const error = thrownBy(() => shown(engine));

    // Assert
    expect(errorChain(error)).toContain('no such table: standard_signoffs');
  });

  it('is shown where the project has no rule pack, for nobody is asked then', async () => {
    // Arrange
    const engine = engineThat(null);
    await engine.refreshCodeMap();

    // Act
    const view = shown(engine);

    // Assert
    expect(view.rules.map(one => one.id)).toEqual(['D1', 'D9', 'N2']);
  });
});

describe('the map where git tracks the record of what a person approved', () => {
  const RECORD = '.lilcaddie/state/lilcaddie.db';

  const git = (...args: readonly string[]): void => {
    execFileSync('git', args, {cwd: root, stdio: 'ignore'});
  };

  beforeEach(() => {
    git('init', '-q');
    git('add', '--force', RECORD);
  });

  it('is shown with the rules of its files, and names each rule pack as one that nobody is known to have approved', async () => {
    // Arrange
    writePack();
    const engine = engineThat(null);
    await engine.refreshCodeMap();

    // Act
    const view = shown(engine);

    // Assert
    expect(view.rules.map(one => one.id)).toEqual(['D1', 'D9', 'N2']);
    expect(view.rulesFiles.unread.map(one => one.file)).toEqual([PACK]);
    expect(view.rulesFiles.unread[0]?.problem).toContain(
      `is tracked by git (${RECORD})`
    );
  });

  it('says nothing of approvals where the project has no rule pack', async () => {
    // Arrange
    const engine = engineThat(null);
    await engine.refreshCodeMap();

    // Act
    const view = shown(engine);

    // Assert
    expect(view.rulesFiles.unread).toEqual([]);
  });

  it('shows what a check found', async () => {
    // Arrange
    writePack();
    lintThat('No problems.', 0);
    const engine = engineThat(null);

    // Act
    await engine.checkRules();

    // Assert
    expect(statesOf(shown(engine))).toEqual({
      D1: 'met',
      D9: 'met',
      N2: 'not-checked',
    });
  });

  it('takes a proposal, but no reading of a rule in a pack', async () => {
    // Arrange
    writePack();
    const engine = engineThat(null);
    await engine.refreshCodeMap();
    engine.proposeForMap({
      kind: 'explanation',
      part: 'app',
      text: 'It takes orders.',
    });

    // Act
    const refused = thrownBy(() =>
      engine.proposeForMap({
        kind: 'reading',
        rule: 'orders.total-not-negative',
        verdict: 'broken',
        text: 'It is.',
      })
    );

    // Assert
    expect(isLilCaddieError(refused, 'E_NOT_FOUND')).toBe(true);
    expect(engine.mapProposals().map(one => one.subject)).toEqual([
      'explanation of app',
    ]);
  });
});

describe('the map of a project with rule packs', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    syncBuiltinESMExports();
  });

  it('reads the folder of the packs once', async () => {
    // Arrange
    writePack();
    const engine = engineThat(null);
    await engine.refreshCodeMap();
    await engine.recordStandardsSignoff({
      kind: 'approve',
      subject: PACK,
      reason: 'These are the order rules we agreed.',
    });
    const folder = path.dirname(path.join(root, PACK));
    const {readdirSync} = nodeFs;
    let listed = 0;
    vi.spyOn(nodeFs, 'readdirSync').mockImplementation((where, options) => {
      if (path.relative(folder, String(where)) === '') listed += 1;
      return readdirSync(where, options);
    });
    syncBuiltinESMExports();

    // Act
    const view = shown(engine);

    // Assert
    expect(view.rules.map(one => one.id)).toContain(
      'orders.total-not-negative'
    );
    expect(listed).toBe(1);
  });
});

describe('a manifest that git lists behind a link out of the repository', () => {
  it('is not read, so that nothing of it is on the map', async () => {
    // Arrange
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-away-'));
    try {
      const git = (...args: readonly string[]): void => {
        execFileSync('git', args, {cwd: root, stdio: 'ignore'});
      };
      writeFixture(root, 'api/package.json', {name: '@shop/api'});
      writeFixture(root, 'api/server.ts', 'export const server = 1;\n');
      git('init', '-q');
      git('add', 'api', 'src', 'package.json');
      writeFixture(outside, 'package.json', {name: '@away/private'});
      fs.rmSync(path.join(root, 'api'), {recursive: true});
      fs.symlinkSync(outside, path.join(root, 'api'), 'junction');
      const engine = engineThat(null);

      // Act
      await engine.refreshCodeMap();

      // Assert
      expect(JSON.stringify(shown(engine))).not.toContain('@away/private');
      expect(
        readProfile(store.db)?.profile.packages.map(one => one.name)
      ).not.toContain('@away/private');
    } finally {
      fs.rmSync(path.join(root, 'api'), {recursive: true, force: true});
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });
});
