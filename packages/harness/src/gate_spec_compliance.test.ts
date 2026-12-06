import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {writeFixture} from '@lilcaddie/testing';

const GATE = fileURLToPath(
  new URL('../flows/shared/gates/spec-compliance.mjs', import.meta.url)
);
const SPEC = 'docs/features/csv-export/spec.md';
const REVIEW = 'docs/features/csv-export/review.md';
const OPTIONS = {
  from: 'spec',
  ids: 'AC',
  section: 'Spec compliance',
  quality: 'Code quality',
  skipped: 'Not reviewed',
  max: 200,
};

const outcomeSchema = z.object({pass: z.boolean(), message: z.string()});

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-compliance-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const spec = (count: number): string =>
  [
    '# CSV export — specification',
    '',
    '## Acceptance criteria',
    ...Array.from(
      {length: count},
      (_, index) =>
        `- **AC-${index + 1}** WHEN a user exports THE SYSTEM SHALL write row ${index + 1}.`
    ),
    '',
  ].join('\n');

const review = (
  compliance: readonly string[] | null,
  quality: string | null = 'Names follow the module; no finding.'
): string =>
  [
    '# CSV export — code review',
    '',
    '## Scope',
    'The diff of the export.',
    '',
    ...(compliance === null ? [] : ['## Spec compliance', ...compliance, '']),
    ...(quality === null ? [] : ['## Code quality', quality, '']),
    '## Findings',
    'No findings',
    '',
    '## Verdict',
    'approve',
    '',
  ].join('\n');

async function judge(
  specText: string | null,
  reviewText: string | null
): Promise<z.infer<typeof outcomeSchema>> {
  if (specText !== null) writeFixture(root, SPEC, specText);
  if (reviewText !== null) writeFixture(root, REVIEW, reviewText);
  const loaded: unknown = await import(pathToFileURL(GATE).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error('spec-compliance.mjs has no default export to run.');
  }
  const context = {
    root,
    outputs: () => ({slug: 'csv-export'}),
    approvals: () => [],
  };
  const returned: unknown = await (
    gate as (context: unknown, gate: unknown) => unknown
  )(context, {
    type: 'custom',
    name: 'spec-compliance',
    id: 'spec-compliance',
    options: {area: 'features', ...OPTIONS},
  });
  return outcomeSchema.parse(returned);
}

describe('spec-compliance passes a review that answers every criterion', () => {
  it('when every criterion is met and code quality was reviewed', async () => {
    // Arrange
    const lines = [
      '- AC-1 met — `src/export.ts:12` writes the first row.',
      '- AC-2 met — `src/export.ts:20` writes the second row.',
    ];

    // Act
    const outcome = await judge(spec(2), review(lines));

    // Assert
    expect(outcome).toEqual({
      pass: true,
      message: `${REVIEW}: 2 criteria of ${SPEC}, each one met.`,
    });
  });

  it('when the answers are table rows, in any case', async () => {
    // Arrange
    const lines = [
      '| Criterion | Answer | Where |',
      '| --------- | ------ | ----- |',
      '| AC-1 | Met | `src/export.ts:12` |',
      '| AC-2 | MET | `src/export.ts:20` |',
    ];

    // Act
    const outcome = await judge(spec(2), review(lines));

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('when a line answering one criterion also mentions another answered on its own line', async () => {
    // Arrange
    const lines = [
      '- AC-1 met — `src/export.ts:12`, as AC-2 needs too.',
      '- AC-2 met — `src/export.ts:20`.',
    ];

    // Act
    const outcome = await judge(spec(2), review(lines));

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('when it holds exactly 200 criteria', async () => {
    // Arrange
    const lines = Array.from(
      {length: 200},
      (_, index) => `- AC-${index + 1} met — \`src/export.ts:${index + 1}\`.`
    );

    // Act
    const outcome = await judge(spec(200), review(lines));

    // Assert
    expect(outcome).toEqual({
      pass: true,
      message: `${REVIEW}: 200 criteria of ${SPEC}, each one met.`,
    });
  });

  it('with one criterion, naming it in the singular', async () => {
    // Act
    const outcome = await judge(
      spec(1),
      review(['- AC-1 met — `src/export.ts:12`.'])
    );

    // Assert
    expect(outcome.message).toBe(`${REVIEW}: 1 criterion of ${SPEC}, met.`);
  });

  it('when the source holds no criteria, saying so', async () => {
    // Act
    const outcome = await judge(
      '# CSV export — specification\n\n## Summary\nNothing numbered.\n',
      review(['Nothing to answer.'])
    );

    // Assert
    expect(outcome).toEqual({
      pass: true,
      message: `${SPEC} has no AC criteria, so there is nothing to answer.`,
    });
  });
});

describe('spec-compliance refuses', () => {
  it('a review with no "Code quality" section, naming it', async () => {
    // Act
    const outcome = await judge(
      spec(1),
      review(['- AC-1 met — `src/export.ts:12`.'], null)
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      `${REVIEW} has no "Code quality" section.`
    );
  });

  it('a review with no "Spec compliance" section, naming it', async () => {
    // Act
    const outcome = await judge(spec(1), review(null));

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      `${REVIEW} has no "Spec compliance" section.`
    );
  });

  it('a criterion named on no line, naming it', async () => {
    // Act
    const outcome = await judge(
      spec(2),
      review(['- AC-1 met — `src/export.ts:12`.'])
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'AC-2 is not answered: add a line under "Spec compliance" that begins with AC-2, then "met" or "not met", then where in the code.'
    );
    expect(outcome.message).not.toContain('AC-1');
  });

  it('a criterion named with no answer, naming it and the two answers', async () => {
    // Act
    const outcome = await judge(
      spec(1),
      review(['- AC-1 — `src/export.ts:3`'])
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'AC-1 has no answer: write "met" or "not met" after it.'
    );
  });

  it('a criterion not met, naming it', async () => {
    // Act
    const outcome = await judge(
      spec(2),
      review(
        [
          '- AC-1 met — `src/export.ts:12`.',
          '- AC-2 not met — the empty case returns nothing.',
        ],
        'Not reviewed: AC-2 is not met.'
      )
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'AC-2 is not met: the work goes back to meet it.'
    );
    expect(outcome.message).not.toContain('code quality must be reviewed');
  });

  it('a criterion with a met line and a not met line, as not met', async () => {
    // Act
    const outcome = await judge(
      spec(1),
      review([
        '- AC-1 met — `src/export.ts:12` writes the row.',
        '- AC-1 Not Met — but only for an empty export.',
      ])
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 is not met');
  });

  it('a "not met" table row, as not met', async () => {
    // Act
    const outcome = await judge(
      spec(1),
      review(['| AC-1 | Not met | the empty case |'])
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 is not met');
  });

  it('a word that only holds "met" inside it, as no answer', async () => {
    // Act
    const outcome = await judge(
      spec(1),
      review(['- AC-1 unmet; the metadata is wrong.'])
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 has no answer');
  });

  it('an answer inside a code block, as no answer', async () => {
    // Act
    const outcome = await judge(spec(1), review(['```', '- AC-1 met', '```']));

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 is not answered');
  });

  it('an id the source does not hold, naming it', async () => {
    // Act
    const outcome = await judge(
      spec(2),
      review([
        '- AC-1 met — `src/export.ts:12`.',
        '- AC-2 met — `src/export.ts:20`.',
        '- AC-9 met — `src/export.ts:30`.',
      ])
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      `AC-9 is no criterion of this run: ${SPEC} has no AC-9.`
    );
  });

  it('code quality skipped when every criterion is met', async () => {
    // Act
    const outcome = await judge(
      spec(1),
      review(['- AC-1 met — `src/export.ts:12`.'], 'not reviewed.')
    );

    // Assert
    expect(outcome).toEqual({
      pass: false,
      message: `${REVIEW}: Every criterion is met, so code quality must be reviewed: "Code quality" begins with "Not reviewed". Review it, and write what you found.`,
    });
  });

  it('every refused criterion in the one refusal, and not the sound one between them', async () => {
    // Act
    const outcome = await judge(
      spec(3),
      review([
        '- AC-2 met — `src/export.ts:20`.',
        '- AC-3 not met — the third row is missing.',
      ])
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 is not answered');
    expect(outcome.message).toContain('AC-3 is not met');
    expect(outcome.message).not.toContain('AC-2');
  });

  it('201 criteria, naming the limit of 200', async () => {
    // Act
    const outcome = await judge(spec(201), review(['- AC-1 met']));

    // Assert
    expect(outcome).toEqual({
      pass: false,
      message: `${SPEC} has 201 criteria, and at most 200 are judged. Split the work into smaller runs.`,
    });
  });

  it('a source that does not exist, naming it', async () => {
    // Act
    const outcome = await judge(null, review(['- AC-1 met']));

    // Assert
    expect(outcome).toEqual({
      pass: false,
      message: `${SPEC} does not exist. Write it.`,
    });
  });

  it('a review that does not exist, naming it', async () => {
    // Act
    const outcome = await judge(spec(1), null);

    // Assert
    expect(outcome).toEqual({
      pass: false,
      message: `${REVIEW} does not exist. Write it.`,
    });
  });

  it('and leaves both documents as they were written', async () => {
    // Arrange
    const reviewText = review(['- AC-1 not met — nothing written.']);

    // Act
    await judge(spec(1), reviewText);

    // Assert
    expect(fs.readFileSync(path.join(root, REVIEW), 'utf8')).toBe(reviewText);
    expect(fs.readFileSync(path.join(root, SPEC), 'utf8')).toBe(spec(1));
  });
});
