import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {writeFixture} from '@lilcaddie/testing';

const GATE = fileURLToPath(
  new URL('../flows/shared/gates/criteria-verified.mjs', import.meta.url)
);
const FOLDER = 'docs/features/csv-export';
const SPEC = `${FOLDER}/spec.md`;
const VERIFICATION = `${FOLDER}/verification.md`;
const TEST_FILE = 'src/export.test.ts';
const SHOT = 'screenshots/export.png';
const RECORDED = 12;
const OPTIONS = {
  from: 'spec',
  ids: 'AC',
  section: 'Functional checks',
  answer: 'Result',
  passes: ['pass', 'passes', 'passed'],
  evidence: 'Evidence',
  kinds: ['verification', 'test-run'],
  max: 200,
};
const PARITY = {...OPTIONS, answer: 'Same?', passes: ['yes', 'same']};
const HEAD = [
  '| Criterion | What I did | What happened | Evidence | Result |',
  '| --------- | ---------- | ------------- | -------- | ------ |',
];

const outcomeSchema = z.object({pass: z.boolean(), message: z.string()});
type Outcome = z.infer<typeof outcomeSchema>;

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-verified-'));
  writeFixture(root, TEST_FILE, 'it("exports", () => {});\n');
  writeFixture(root, `${FOLDER}/${SHOT}`, 'pixels');
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const spec = (count: number): string =>
  [
    '## Acceptance criteria',
    ...Array.from(
      {length: count},
      (_, index) =>
        `- **AC-${index + 1}** WHEN a user exports THE SYSTEM SHALL write row ${index + 1}.`
    ),
    '',
  ].join('\n');

const checks = (lines: readonly string[]): string =>
  [
    '# CSV export — verification',
    '',
    '## Functional checks',
    ...lines,
    '',
    '## Integration tests',
    '`pnpm test` exited 0: AC-1 and AC-2 pass.',
    '',
  ].join('\n');

const row = (
  id: string,
  evidence = `\`${TEST_FILE}\``,
  result = 'pass'
): string =>
  `| ${id} | Requested /orders | Received orders.csv | ${evidence} | ${result} |`;

async function judge(
  specText: string | null,
  verification: string | null,
  options: Readonly<Record<string, unknown>> = OPTIONS
): Promise<Outcome> {
  if (specText !== null) writeFixture(root, SPEC, specText);
  if (verification !== null) writeFixture(root, VERIFICATION, verification);
  const loaded: unknown = await import(pathToFileURL(GATE).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error('criteria-verified.mjs has no default export to run.');
  }
  const context = {
    root,
    outputs: () => ({slug: 'csv-export'}),
    approvals: () => [],
    evidence: (kind: string, scope: string) =>
      kind === 'verification' && scope === 'phase' ? [{id: RECORDED}] : [],
  };
  const returned: unknown = await (
    gate as (context: unknown, gate: unknown) => unknown
  )(context, {
    type: 'custom',
    name: 'criteria-verified',
    id: 'criteria-verified',
    options: {area: 'features', ...options},
  });
  return outcomeSchema.parse(returned);
}

const judgeRows = (rows: readonly string[], count = 1): Promise<Outcome> =>
  judge(spec(count), checks([...HEAD, ...rows]));

describe('criteria-verified passes a verification that shows every criterion', () => {
  it('when every criterion has a passing row that names its evidence', async () => {
    // Act
    const outcome = await judgeRows([row('AC-1'), row('AC-2')], 2);

    // Assert
    expect(outcome).toEqual({
      pass: true,
      message: `${VERIFICATION}: 2 criteria of ${SPEC}, each with a passing row that names evidence that is there.`,
    });
  });

  it.each([
    ['an evidence record of this phase', `evidence #${RECORDED}`],
    ['a bare record number', `#${RECORDED}`],
    ['a screenshot of the run', `\`${SHOT}\``],
    ['a screenshot as a Markdown link', `[the button](${SHOT})`],
    ['a screenshot by its whole path', `${FOLDER}/${SHOT}`],
    ['a test file with a line', `\`${TEST_FILE}:1\``],
    ['a test file with the name of its test', `${TEST_FILE}, "exports"`],
    ['a test file inside a command', `\`pnpm vitest run ${TEST_FILE}\``],
    ['a test file by a Windows path', '`src\\export.test.ts`'],
    ['two of them', `#${RECORDED}, \`${SHOT}\``],
  ])('when the evidence is %s', async (_, evidence) => {
    // Act
    const outcome = await judgeRows([row('AC-1', evidence)]);

    // Assert
    expect(outcome.message).toContain('1 criterion of');
    expect(outcome.pass).toBe(true);
  });

  it.each([
    'PASS',
    '**pass**',
    '✅ pass',
    'Passed',
    'pass, by its test only',
    'pass (tests)',
    'pass, after a first try failed on a typing mistake',
  ])('when the result is written "%s"', async result => {
    // Act
    const outcome = await judgeRows([row('AC-1', undefined, result)]);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('when one row answers several criteria, and a criterion has several rows', async () => {
    // Act
    const outcome = await judgeRows([row('AC-1, AC-2'), row('AC-2')], 2);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('when the columns stand in another order and the section has two tables', async () => {
    // Arrange
    const lines = [
      '| Criterion | Result | Evidence |',
      '|---|:-:|---|',
      `| AC-1 | pass | #${RECORDED} |`,
      '',
      'And the failure cases:',
      '',
      ...HEAD,
      row('AC-2'),
    ];

    // Act
    const outcome = await judge(spec(2), checks(lines));

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('when a cell holds an escaped pipe', async () => {
    // Act
    const outcome = await judgeRows([
      `| AC-1 | Ran \`export \\| wc -l\` | 3 | #${RECORDED} | pass |`,
    ]);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('when a parity table answers in its own words', async () => {
    // Arrange
    const lines = [
      '| Behaviour | What I did | Before | After | Evidence | Same? |',
      '| --------- | ---------- | ------ | ----- | -------- | ----- |',
      `| AC-1 | Requested /orders | 3 rows | 3 rows | #${RECORDED} | yes |`,
    ];

    // Act
    const outcome = await judge(spec(1), checks(lines), PARITY);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('when the source has no criteria', async () => {
    // Act
    const outcome = await judge('## Acceptance criteria\nNone.\n', null);

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toContain('nothing to verify');
  });
});

describe('criteria-verified refuses', () => {
  it('a criterion marked as failed, whatever the verdict output says', async () => {
    // Act
    const outcome = await judgeRows(
      [row('AC-1'), row('AC-2', undefined, 'fail')],
      2
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-2 did not pass: its row says "fail"');
    expect(outcome.message).not.toContain('AC-1');
  });

  it('a criterion with one passing row and one failing', async () => {
    // Act
    const outcome = await judgeRows([
      row('AC-1'),
      row('AC-1', undefined, '**not verified** end to end'),
    ]);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 did not pass');
  });

  it.each(['', 'pass / fail', 'pass or fail', 'passable', 'done', '3 rows'])(
    'a result that is no answer: "%s"',
    async result => {
      // Act
      const outcome = await judgeRows([row('AC-1', undefined, result)]);

      // Assert
      expect(outcome.pass).toBe(false);
      expect(outcome.message).toContain('AC-1');
    }
  );

  it('a criterion with no row, though the text elsewhere names it', async () => {
    // Act
    const outcome = await judgeRows([row('AC-1, as AC-1 says')], 2);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-2 has no row');
    expect(outcome.message).not.toContain('AC-1 has');
  });

  it('a criterion named only in another cell of a row', async () => {
    // Act
    const outcome = await judgeRows(
      [`| AC-1 | As for AC-2 | 3 rows | #${RECORDED} | pass |`],
      2
    );

    // Assert
    expect(outcome.message).toContain('AC-2 has no row');
  });

  it('a row that is only an example in a code block', async () => {
    // Act
    const outcome = await judge(
      spec(1),
      checks(['```md', ...HEAD, row('AC-1'), '```', 'To be done.'])
    );

    // Assert
    expect(outcome.pass).toBe(false);
  });

  it.each([
    ['nothing', ''],
    ['a dash', '—'],
    ['words alone', 'I saw it work'],
    ['a file that is not there', '`src/missing.test.ts`'],
    ['a file outside the repository', '`../outside.test.ts`'],
    ['a folder', '`src/`'],
    ['the verification itself', `\`${VERIFICATION}\``],
    ['a document of the run', '`spec.md`'],
  ])('a passing row whose evidence is %s', async (_, evidence) => {
    // Act
    const outcome = await judgeRows([row('AC-1', evidence)]);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 names no evidence that is there');
  });

  it('a record number this phase does not hold, even beside evidence that is there', async () => {
    // Act
    const outcome = await judgeRows([row('AC-1', `#99, \`${TEST_FILE}\``)]);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'AC-1 names evidence #99, which was not recorded in this phase'
    );
  });

  it('a screenshot that is not there, even beside evidence that is there', async () => {
    // Act
    const outcome = await judgeRows([
      row('AC-1', `\`${TEST_FILE}\`, \`screenshots/gone.png\``),
    ]);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('screenshots/gone.png, which is not');
  });

  it('a row a stray pipe has split, and says how to write the pipe', async () => {
    // Act
    const outcome = await judgeRows([
      `| AC-1 | Ran \`export | wc -l\` | 3 | #${RECORDED} | pass |`,
    ]);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 has a row with more cells');
    expect(outcome.message).toContain('as \\|');
  });

  it('a table without the evidence column, and says which columns to add', async () => {
    // Act
    const outcome = await judge(
      spec(1),
      checks(['| Criterion | Result |', '|---|---|', '| AC-1 | pass |'])
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('"Evidence"');
  });

  it('a document without the section, and a missing document', async () => {
    // Act
    const missing = await judge(spec(1), null);
    const bare = await judge(spec(1), '# Verification\n\nAll good.\n');

    // Assert
    expect(missing.message).toContain(`${VERIFICATION} does not exist`);
    expect(bare.pass).toBe(false);
    expect(bare.message).toContain('"Functional checks"');
  });

  it('more criteria than it judges', async () => {
    // Act
    const outcome = await judge(spec(3), checks([]), {...OPTIONS, max: 2});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('at most 2');
  });

  it('many at once, naming twenty and counting the rest', async () => {
    // Act
    const outcome = await judgeRows([], 25);

    // Assert
    expect(outcome.message).toContain('AC-20 has no row');
    expect(outcome.message).not.toContain('AC-21 has no row');
    expect(outcome.message).toContain('And 5 more.');
  });

  it('a loop file whose options cannot be read, and says a person must fix it', async () => {
    // Act
    const kind = await judge(spec(1), checks([]), {...OPTIONS, ids: '['});
    const words = await judge(spec(1), checks([]), {...OPTIONS, passes: []});

    // Assert
    expect(kind.pass).toBe(false);
    expect(kind.message).toContain('A person must fix it in the loop file');
    expect(words.pass).toBe(false);
    expect(words.message).toContain('A person must fix it in the loop file');
  });
});
