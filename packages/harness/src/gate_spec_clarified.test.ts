import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {allowLongTests, writeFixture} from '@lilcaddie/testing';

allowLongTests();

const GATE = fileURLToPath(
  new URL('../flows/shared/gates/spec-clarified.mjs', import.meta.url)
);
const SPEC_FILE = 'docs/features/csv-export/spec.md';
const CATEGORIES = [
  'Behaviour in scope',
  'Terms and data',
  'What a person sees',
  'Limits of speed, size and load',
  'Failure cases',
  'Who may do it',
  'Other systems it meets',
  'How done is recognised',
];

const outcomeSchema = z.object({pass: z.boolean(), message: z.string()});
type Outcome = z.infer<typeof outcomeSchema>;

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-spec-clarified-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

async function judge(
  spec: string | null,
  options: Readonly<Record<string, unknown>> = {categories: CATEGORIES}
): Promise<Outcome> {
  if (spec !== null) writeFixture(root, SPEC_FILE, spec);
  const loaded: unknown = await import(pathToFileURL(GATE).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error('spec-clarified.mjs has no default export to run.');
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
    name: 'spec-clarified',
    id: 'spec-clarified',
    options,
  });
  return outcomeSchema.parse(returned);
}

const BODY = '## Summary\nUsers can export their orders.\n\n';

describe('spec-clarified: the clarification record of a specification', () => {
  it('refuses a specification with no clarification record, naming the record', async () => {
    // Arrange
    const spec = `${BODY}## Open questions\nNone.\n`;

    // Act
    const outcome = await judge(spec);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('add a "## Clarifications" section');
  });

  it('refuses when spec.md does not exist', async () => {
    // Arrange: nothing is written.

    // Act
    const outcome = await judge(null);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'docs/features/csv-export/spec.md does not exist'
    );
  });

  it('passes a record that names all eight categories and says nothing needed asking', async () => {
    // Arrange
    const spec = `${BODY}## Clarifications\n${CATEGORIES.map(name => `- ${name}: clear`).join('\n')}\n\nNothing needed asking.\n`;

    // Act
    const outcome = await judge(spec);

    // Assert
    expect(outcome).toEqual({
      pass: true,
      message:
        'docs/features/csv-export/spec.md has its clarification record: 8 categories, 0 question(s).',
    });
  });

  it('refuses a record that leaves out one of the eight categories, naming it', async () => {
    // Arrange
    const seven = CATEGORIES.filter(name => name !== 'Failure cases');
    const spec = `${BODY}## Clarifications\n${seven.map(name => `- ${name}: clear`).join('\n')}\n\nNothing needed asking.\n`;

    // Act
    const outcome = await judge(spec);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'say for "Failure cases" whether it is clear, asked or assumed'
    );
    expect(outcome.message).not.toContain('"Terms and data"');
  });

  it('refuses a category given a word other than clear, asked or assumed', async () => {
    // Arrange
    const lines = CATEGORIES.map(name =>
      name === 'Who may do it' ? `- ${name}: fine` : `- ${name}: assumed`
    );
    const spec = `${BODY}## Clarifications\n${lines.join('\n')}\n\nNothing needed asking.\n`;

    // Act
    const outcome = await judge(spec);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'say for "Who may do it" whether it is clear, asked or assumed'
    );
  });

  it('refuses a question that has no answer, quoting the question', async () => {
    // Arrange
    const spec = `${BODY}## Clarifications\n${CATEGORIES.map(name => `- ${name}: asked`).join('\n')}\n\n- Q (2026-12-05): Who may export another user's orders?\n`;

    // Act
    const outcome = await judge(spec);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'answer the question "Who may export another user\'s orders?"'
    );
  });

  it('passes a question that carries its answer', async () => {
    // Arrange
    const spec = `${BODY}## Clarifications\n${CATEGORIES.map(name => `- ${name}: asked`).join('\n')}\n\n- Q (2026-12-05): Who may export another user's orders? A: nobody. B: an administrator. → Answer: A, nobody. Criteria: AC-3.\n`;

    // Act
    const outcome = await judge(spec);

    // Assert
    expect(outcome).toEqual({
      pass: true,
      message:
        'docs/features/csv-export/spec.md has its clarification record: 8 categories, 1 question(s).',
    });
  });

  it('counts an answer marked as not confirmed by a person as an answer', async () => {
    // Arrange
    const spec = `${BODY}## Clarifications\n${CATEGORIES.map(name => `- ${name}: asked`).join('\n')}\n\n- Q (2026-12-05): Who may export another user's orders? → Answer: A, nobody (not confirmed by a person). Criteria: AC-3.\n`;

    // Act
    const outcome = await judge(spec);

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toContain('1 question(s)');
  });

  it('refuses a record with no question that does not say nothing needed asking', async () => {
    // Arrange
    const spec = `${BODY}## Clarifications\n${CATEGORIES.map(name => `- ${name}: clear`).join('\n')}\n`;

    // Act
    const outcome = await judge(spec);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('write "Nothing needed asking."');
  });

  it('refuses, for a person to fix, when the loop file gives it no list of categories', async () => {
    // Arrange
    const spec = `${BODY}## Clarifications\nNothing needed asking.\n`;

    // Act
    const outcome = await judge(spec, {categories: 'Failure cases'});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'A person must fix it in the loop file. Stop and tell the user.'
    );
  });
});
