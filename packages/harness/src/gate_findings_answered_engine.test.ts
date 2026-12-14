import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
  describeStatus,
  Engine,
  openStore,
  parseLoop,
  type AdvanceResult,
  type GateRegistry,
  type Loop,
  type Store,
} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

allowLongTests();

const SHIPPED = ['findings-answered', 'output-equals'] as const;
const REVIEW = 'docs/features/csv-export/review.md';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-answered-engine-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
});

afterEach(() => {
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

async function shipped(name: string): Promise<GateRegistry[string]> {
  const file = fileURLToPath(
    new URL(`../flows/shared/gates/${name}.mjs`, import.meta.url)
  );
  const loaded: unknown = await import(pathToFileURL(file).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error(`${name}.mjs has no default export to run.`);
  }
  return (context, entry) =>
    (gate as (context: unknown, gate: unknown) => unknown)(context, entry);
}

/** A loop shaped like a shipped one: a review that sends the work back to be built again. */
const LOOP = {
  name: 'work',
  phases: [
    {id: 'build', outputs: {slug: {pattern: '^[a-z][a-z0-9-]*$'}}},
    {
      id: 'review',
      outputs: {review_verdict: {enum: ['approve', 'changes']}},
      gates: [
        {
          type: 'custom',
          name: 'output-equals',
          id: 'verdict',
          options: {key: 'review_verdict', equals: 'approve'},
        },
        {
          type: 'custom',
          name: 'findings-answered',
          id: 'answered',
          options: {area: 'features', doc: 'review'},
        },
      ],
      onFail: {retry: 0, then: {goto: 'build'}},
    },
    {id: 'ship'},
  ],
};

async function engineInReview(): Promise<Engine> {
  const loop = parseLoop(LOOP, 'test');
  const gates: Record<string, GateRegistry[string]> = {};
  for (const name of SHIPPED) gates[name] = await shipped(name);
  const engine = new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[loop.name, loop]]),
    gates,
    actor: 'test',
  });
  engine.startRun('work', {goal: 'Export the orders'});
  engine.setOutput('slug', 'csv-export');
  expect((await engine.advance()).outcome).toBe('advanced');
  return engine;
}

const ROWS = [
  '| R-1 | Critical | `src/export.ts:40` | A comma breaks the row | Quote every field |',
  '| R-2 | Minor | `src/export.ts:7` | A name is unclear | Rename it |',
];

function reviewWith(
  findings: readonly string[],
  answers: readonly string[] | null = null
): void {
  writeFixture(
    root,
    REVIEW,
    [
      '# CSV export — code review',
      '',
      ...(answers === null ? [] : ['## Earlier findings', '', ...answers, '']),
      '## Findings',
      '',
      '| ID  | Severity | Where | Problem | Recommendation |',
      '| --- | -------- | ----- | ------- | -------------- |',
      ...findings,
      '',
      '## Verdict',
      '',
      'As recorded.',
      '',
    ].join('\n')
  );
}

/** A first review that finds R-1 and R-2 and sends the work back; the run stands in review again. */
async function sentBackOnce(): Promise<Engine> {
  const engine = await engineInReview();
  reviewWith(ROWS);
  engine.setOutput('review_verdict', 'changes');
  expect((await engine.advance()).outcome).toBe('goto');
  expect((await engine.advance()).outcome).toBe('advanced');
  return engine;
}

function answered(advanced: AdvanceResult): {pass: boolean; message: string} {
  const result =
    'results' in advanced
      ? advanced.results.find(each => each.gate === 'answered')
      : undefined;
  if (result === undefined) throw new Error('the gate was not judged');
  return {pass: result.pass, message: result.message};
}

describe('a review that comes after one that sent the work back', () => {
  it('does not pass with a document rewritten without the earlier findings', async () => {
    // Arrange
    const engine = await sentBackOnce();
    reviewWith([]);
    engine.setOutput('review_verdict', 'approve');

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(advanced.outcome).toBe('goto');
    expect(answered(advanced).pass).toBe(false);
    expect(answered(advanced).message).toContain('R-1, R-2');
  });

  it('does not pass by giving an earlier id to another finding', async () => {
    // Arrange
    const engine = await sentBackOnce();
    reviewWith([
      '| R-1 | Minor | `src/a.ts:1` | A comment is stale | Drop it |',
    ]);
    engine.setOutput('review_verdict', 'approve');

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(answered(advanced).pass).toBe(false);
    expect(answered(advanced).message).toContain('R-1, R-2');
  });

  it('passes when each earlier finding is answered', async () => {
    // Arrange
    const engine = await sentBackOnce();
    reviewWith(
      [],
      [
        '- R-1 closed — every field is quoted (`src/export.ts:40`).',
        '- R-2 open — the name is unchanged; it is Minor.',
      ]
    );
    engine.setOutput('review_verdict', 'approve');

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(answered(advanced).pass).toBe(true);
    expect(advanced.outcome).toBe('advanced');
  });

  it('does not approve over a Critical finding answered open', async () => {
    // Arrange
    const engine = await sentBackOnce();
    reviewWith(
      [],
      [
        '- R-1 open — the row still breaks on a quote.',
        '- R-2 closed — renamed.',
      ]
    );
    engine.setOutput('review_verdict', 'approve');

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(advanced.outcome).toBe('goto');
    expect(answered(advanced).message).toContain('R-1');
    expect(answered(advanced).message).toContain('Critical');
  });

  it('asks again on a third visit for what the second closed', async () => {
    // Arrange
    const engine = await sentBackOnce();
    reviewWith(
      [
        '| R-3 | Important | `src/export.ts:9` | No test for an empty export | Add one |',
      ],
      ['- R-1 closed — quoted.', '- R-2 closed — renamed.']
    );
    engine.setOutput('review_verdict', 'changes');
    expect((await engine.advance()).outcome).toBe('goto');
    expect((await engine.advance()).outcome).toBe('advanced');
    reviewWith([], ['- R-3 closed — a test was added.']);
    engine.setOutput('review_verdict', 'approve');

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(answered(advanced).pass).toBe(false);
    expect(answered(advanced).message).toContain('R-1, R-2');
    expect(answered(advanced).message).not.toContain('R-3');
  });

  it('is told in the status which findings to answer', async () => {
    // Arrange
    const engine = await sentBackOnce();

    // Act
    const text = describeStatus(engine.status(), [], [], [], 0);

    // Assert
    expect(text).toContain('- R-1 (Critical): A comma breaks the row');
    expect(text).toContain('- R-2 (Minor): A name is unclear');
  });
});

describe('a first review', () => {
  it('is asked for no answer', async () => {
    // Arrange
    const engine = await engineInReview();
    reviewWith([]);
    engine.setOutput('review_verdict', 'approve');

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(answered(advanced).pass).toBe(true);
    expect(advanced.outcome).toBe('advanced');
  });
});
