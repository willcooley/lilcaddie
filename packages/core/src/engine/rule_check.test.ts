import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import type {ArchitectureView, RuleView} from '../architecture/view.js';
import {parseLoop} from '../loop/definition.js';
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
});
