import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {writeFixture} from '@lilcaddie/testing';

const GATE = fileURLToPath(
  new URL('../flows/shared/gates/criteria-verifiable.mjs', import.meta.url)
);
const SPEC = 'docs/features/csv-export/spec.md';
const OPTIONS = {
  kinds: ['test', 'command', 'hand'],
  taste: ['easy', 'fast', 'intuitive'],
  claims: ['secure', 'thread-safe', 'always'],
  empty: ['manual testing', 'n/a', 'as expected'],
  max: 200,
};

const outcomeSchema = z.object({pass: z.boolean(), message: z.string()});

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-criteria-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const spec = (...criteria: readonly string[]): string =>
  [
    '# CSV export — specification',
    '',
    '## Summary',
    'Users can export their orders.',
    '',
    '## Acceptance criteria',
    ...criteria,
    '',
    '## Non-goals',
    'No Excel files.',
    '',
  ].join('\n');

async function judge(
  text: string | null
): Promise<z.infer<typeof outcomeSchema>> {
  if (text !== null) writeFixture(root, SPEC, text);
  const loaded: unknown = await import(pathToFileURL(GATE).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error('criteria-verifiable.mjs has no default export to run.');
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
    name: 'criteria-verifiable',
    id: 'criteria-verifiable',
    options: {area: 'features', ...OPTIONS},
  });
  return outcomeSchema.parse(returned);
}

describe('criteria-verifiable passes a specification it can judge', () => {
  it('when every criterion has a verification of a known kind', async () => {
    // Arrange
    const text = spec(
      '- **AC-1** WHEN a signed-in user requests an export THE SYSTEM SHALL return a CSV file.',
      '  Verified by test: an export of two orders returns two rows.',
      '- **AC-2** IF the user is not signed in THEN THE SYSTEM SHALL refuse with status 401.',
      '  Verified by command: `pnpm test orders` exits 0.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome).toEqual({
      pass: true,
      message: `${SPEC}: 2 acceptance criteria, each one verifiable.`,
    });
  });

  it('when a verification by hand gives steps to carry out', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN the export has no rows THE SYSTEM SHALL return only the header row.',
      '- Verified by hand: export with no orders, open the file, count one line.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('when a verification says more than an empty phrase', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN the export has no rows THE SYSTEM SHALL return only the header row.',
      '  Verified by hand: manual testing of the export page with an account that has no orders.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('when a technical claim is verified by a test', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN two exports run at once THE SYSTEM SHALL be thread-safe.',
      '  Verified by test: two exports started together each return every row once.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('when a listed word stands inside quotation marks or code marks', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN the export is slow THE SYSTEM SHALL show the message "Not as fast as usual".',
      '  Verified by test: the page shows the message after two seconds.',
      '- AC-2 WHEN a user picks the `fast` mode THE SYSTEM SHALL show “easy export” as its title.',
      '  Verified by test: the title is read from the page.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('when a listed word is only part of a longer word', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN a user orders breakfast THE SYSTEM SHALL list it under uneasy-payments.',
      '  Verified by test: the order appears in the list.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('when it holds exactly 200 criteria', async () => {
    // Arrange
    const criteria = Array.from({length: 200}, (_, index) => [
      `- AC-${index + 1} WHEN a user asks for page ${index + 1} THE SYSTEM SHALL return it.`,
      `  Verified by test: page ${index + 1} is returned.`,
    ]).flat();

    // Act
    const outcome = await judge(spec(...criteria));

    // Assert
    expect(outcome).toEqual({
      pass: true,
      message: `${SPEC}: 200 acceptance criteria, each one verifiable.`,
    });
  });
});

describe('criteria-verifiable refuses a criterion nobody can judge', () => {
  it('a word of taste, naming the criterion and the word', async () => {
    // Arrange
    const text = spec(
      '- **AC-1** WHEN a user requests an export THE SYSTEM SHALL be fast.',
      '  Verified by test: an export returns.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 says "fast", a word of taste');
  });

  it('a word of taste in capitals', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN a user requests an export THE SYSTEM SHALL be EASY to read.',
      '  Verified by test: an export returns.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 says "easy", a word of taste');
  });

  it('a word of taste on the second line of a criterion', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN a user requests an export THE SYSTEM SHALL return a file',
      '  that is intuitive.',
      '  Verified by test: an export returns.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 says "intuitive", a word of taste');
  });

  it('a listed word outside the quotation marks beside one inside them', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN the export is fast THE SYSTEM SHALL show the message "fast".',
      '  Verified by test: the page shows the message.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 says "fast", a word of taste');
  });

  it('no verification, naming the criterion', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN a user requests an export THE SYSTEM SHALL return a CSV file.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 has no verification');
  });

  it('a verification of no known kind, naming the three kinds', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN a user requests an export THE SYSTEM SHALL return a CSV file.',
      '  Verified by magic: it will be seen to work.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'AC-1 is verified by "magic", which is not a kind'
    );
    expect(outcome.message).toContain(
      '"Verified by test:", "Verified by command:" or "Verified by hand:"'
    );
  });

  it('a verification that says nothing after its kind', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN a user requests an export THE SYSTEM SHALL return a CSV file.',
      '  Verified by test:'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'AC-1 has a verification nobody can carry out: nothing follows its kind'
    );
  });

  it('a verification that says only an empty phrase, naming the phrase', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN a user requests an export THE SYSTEM SHALL return a CSV file.',
      '  Verified by hand: Manual testing.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'AC-1 has a verification nobody can carry out: "manual testing" names nothing to run or do'
    );
  });

  it('a technical claim verified by hand, naming the criterion and the word', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN two exports run at once THE SYSTEM SHALL be thread-safe.',
      '  Verified by hand: run two exports and look at the files.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'AC-1 claims "thread-safe" and is verified by hand'
    );
  });

  it('every refused criterion in the one refusal, and not the sound one between them', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN a user requests an export THE SYSTEM SHALL be fast.',
      '  Verified by test: an export returns.',
      '- AC-2 WHEN the export has no rows THE SYSTEM SHALL return only the header row.',
      '  Verified by test: an empty export has one line.',
      '- AC-3 IF the user is not signed in THEN THE SYSTEM SHALL refuse with status 401.'
    );

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('AC-1 says "fast", a word of taste');
    expect(outcome.message).toContain('AC-3 has no verification');
    expect(outcome.message).not.toContain('AC-2');
  });

  it('201 criteria, naming the limit of 200', async () => {
    // Arrange
    const criteria = Array.from({length: 201}, (_, index) => [
      `- AC-${index + 1} WHEN a user asks for page ${index + 1} THE SYSTEM SHALL return it.`,
      `  Verified by test: page ${index + 1} is returned.`,
    ]).flat();

    // Act
    const outcome = await judge(spec(...criteria));

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'has 201 acceptance criteria, and at most 200 are judged'
    );
  });

  it('a specification that does not exist', async () => {
    // Arrange
    const text = null;

    // Act
    const outcome = await judge(text);

    // Assert
    expect(outcome).toEqual({
      pass: false,
      message: `${SPEC} does not exist. Write it.`,
    });
  });

  it('and leaves the specification as it was written', async () => {
    // Arrange
    const text = spec(
      '- AC-1 WHEN a user requests an export THE SYSTEM SHALL be fast.'
    );

    // Act
    await judge(text);

    // Assert
    expect(fs.readFileSync(path.join(root, SPEC), 'utf8')).toBe(text);
  });
});
