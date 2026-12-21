import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import * as zlib from 'node:zlib';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {GATE_BASES, NOT_JUDGED} from '@lilcaddie/core';
import {allowLongTests, writeFixture} from '@lilcaddie/testing';

allowLongTests();

const GATES = fileURLToPath(new URL('../flows/shared/gates/', import.meta.url));
const FOLDER = 'docs/features/csv-export';

/** The seventeen shipped gate scripts that ask `notApplicableOutcome` whether they apply. */
const SKIPPABLE_GATES = [
  'citations-resolve',
  'criteria-verifiable',
  'criteria-verified',
  'detector',
  'doc-complete',
  'findings-answered',
  'ids-traced',
  'output-equals',
  'pr-ready',
  'pr-synced',
  'pr-threads',
  'security-scan',
  'spec-clarified',
  'spec-compliance',
  'tasks-done',
  'tests-run',
  'units-isolated',
] as const;

const MUTATION_DOC = [
  '# Mutation testing',
  '',
  '## Tool and command',
  '',
  'Stryker, run with `pnpm stryker run`.',
  '',
  '## Score',
  '',
  '85% of the mutants were killed.',
  '',
  '## Surviving mutants',
  '',
  'Three, all in the date formatter.',
  '',
].join('\n');

const outcomeSchema = z.object({
  pass: z.boolean(),
  message: z.string(),
  evidence: z.record(z.string(), z.unknown()).optional(),
});
type Outcome = z.infer<typeof outcomeSchema>;

interface Ran {
  readonly code: number;
  readonly timedOut: boolean;
  readonly output: string;
}

interface Given {
  readonly outputs?: Readonly<Record<string, unknown>>;
  readonly approvals?: readonly unknown[];
  readonly ran?: Ran;
  /** Files the gate's command writes when it runs, by path from the root. */
  readonly writes?: Readonly<Record<string, Buffer>>;
}

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-gates-basis-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

function contextOf(given: Given): Readonly<Record<string, unknown>> {
  const ran = given.ran ?? {code: 0, timedOut: false, output: ''};
  return {
    root,
    phase: {id: 'case', outputs: {}},
    exec: () => {
      for (const [relative, bytes] of Object.entries(given.writes ?? {})) {
        writeBytes(relative, bytes);
      }
      return Promise.resolve(ran);
    },
    evidence: () => [],
    outputs: () => ({slug: 'csv-export', ...given.outputs}),
    approvals: () => given.approvals ?? [],
    approvalProblems: () => [],
    artifact: () => null,
    phaseSnapshot: () => ({}),
    fingerprint: () => null,
    changes: () => null,
    memories: () => [],
    instructions: () => null,
  };
}

/** A PNG of the given size whose pixels vary, so the visual-check gate counts it as a real screenshot. */
function png(width: number, height: number): Buffer {
  const chunk = (type: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    return Buffer.concat([head, body, Buffer.alloc(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width * 3; x++) {
      rows[y * (width * 3 + 1) + 1 + x] = (x + y) % 256;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function writeBytes(relative: string, bytes: Buffer): void {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, bytes);
}

async function exported(file: string, name: string): Promise<unknown> {
  const loaded: unknown = await import(
    pathToFileURL(path.join(GATES, file)).href
  );
  const found: unknown =
    typeof loaded === 'object' && loaded !== null && name in loaded
      ? (loaded as Readonly<Record<string, unknown>>)[name]
      : undefined;
  if (typeof found !== 'function') {
    throw new Error(`${file} does not export a function named ${name}.`);
  }
  return found;
}

async function exportedValue(file: string, name: string): Promise<unknown> {
  const loaded: unknown = await import(
    pathToFileURL(path.join(GATES, file)).href
  );
  if (typeof loaded !== 'object' || loaded === null || !(name in loaded)) {
    throw new Error(`${file} does not export ${name}.`);
  }
  return (loaded as Readonly<Record<string, unknown>>)[name];
}

/** A JUnit report of the given test cases, each passing unless it is named as failing. */
function junit(passing: readonly string[], failing: readonly string[]): Buffer {
  const cases = [
    ...passing.map(name => `  <testcase classname="export" name="${name}"/>`),
    ...failing.map(
      name =>
        `  <testcase classname="export" name="${name}"><failure>wrong</failure></testcase>`
    ),
  ];
  return Buffer.from(
    ['<testsuite name="export">', ...cases, '</testsuite>', ''].join('\n')
  );
}

const sha256 = (bytes: Buffer): string =>
  crypto.createHash('sha256').update(bytes).digest('hex');

async function judge(
  name: string,
  options: Readonly<Record<string, unknown>>,
  given: Given
): Promise<Outcome> {
  const gate = await exported(`${name}.mjs`, 'default');
  const returned: unknown = await (
    gate as (context: unknown, gate: unknown) => unknown
  )(contextOf(given), {type: 'custom', name, id: name, options});
  return outcomeSchema.parse(returned);
}

async function notApplicableOutcome(
  options: Readonly<Record<string, unknown>>,
  given: Given
): Promise<unknown> {
  const outcome = await exported('lib/work.mjs', 'notApplicableOutcome');
  return (outcome as (context: unknown, gate: unknown) => unknown)(
    contextOf(given),
    {type: 'custom', name: 'doc-complete', id: 'doc-complete', options}
  );
}

async function notApplicable(
  options: Readonly<Record<string, unknown>>,
  given: Given
): Promise<unknown> {
  const sentence = await exported('lib/work.mjs', 'notApplicable');
  return (sentence as (context: unknown, gate: unknown) => unknown)(
    contextOf(given),
    {type: 'custom', name: 'my-gate', id: 'my-gate', options}
  );
}

describe('the mutation-score gate says whose word the score is', () => {
  it('says in the pass message that the score is as the agent reported it, when no mutation command is set', async () => {
    // Arrange
    writeFixture(root, `${FOLDER}/mutation.md`, MUTATION_DOC);

    // Act
    const outcome = await judge(
      'mutation-score',
      {},
      {outputs: {mutation_score: 85}}
    );

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toContain('Mutation score 85%');
    expect(outcome.message).toContain('as the agent reported it');
  });

  it('says in the pass message that the command exited 0 while the score itself is as the agent reported it, when a mutation command is set', async () => {
    // Arrange
    writeFixture(root, `${FOLDER}/mutation.md`, MUTATION_DOC);

    // Act
    const outcome = await judge(
      'mutation-score',
      {command: 'pnpm stryker run'},
      {
        outputs: {mutation_score: 85},
        ran: {code: 0, timedOut: false, output: ''},
      }
    );

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toContain('`pnpm stryker run` exited 0');
    expect(outcome.message).toContain('as the agent reported it');
  });

  it('records the basis `reported` in the evidence of a pass with no mutation command', async () => {
    // Arrange
    writeFixture(root, `${FOLDER}/mutation.md`, MUTATION_DOC);

    // Act
    const outcome = await judge(
      'mutation-score',
      {},
      {outputs: {mutation_score: 85}}
    );

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.evidence).toEqual({basis: 'reported', score: 85, min: 80});
  });

  it('records the basis `reported` in the evidence of a pass with a mutation command that exited 0', async () => {
    // Arrange
    writeFixture(root, `${FOLDER}/mutation.md`, MUTATION_DOC);

    // Act
    const outcome = await judge(
      'mutation-score',
      {command: 'pnpm stryker run'},
      {
        outputs: {mutation_score: 85},
        ran: {code: 0, timedOut: false, output: ''},
      }
    );

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.evidence).toEqual({
      basis: 'reported',
      score: 85,
      min: 80,
      command: 'pnpm stryker run',
      code: 0,
      timedOut: false,
    });
  });

  it('records the basis `reported` in the evidence of a failure for a score below the minimum', async () => {
    // Arrange
    writeFixture(root, `${FOLDER}/mutation.md`, MUTATION_DOC);

    // Act
    const outcome = await judge(
      'mutation-score',
      {},
      {outputs: {mutation_score: 40}}
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evidence).toEqual({basis: 'reported', score: 40, min: 80});
  });

  it('records the basis `reported` in the evidence of a failure for a mutation command that exited 1', async () => {
    // Arrange
    writeFixture(root, `${FOLDER}/mutation.md`, MUTATION_DOC);

    // Act
    const outcome = await judge(
      'mutation-score',
      {command: 'pnpm stryker run'},
      {
        outputs: {mutation_score: 85},
        ran: {code: 1, timedOut: false, output: 'too many survivors'},
      }
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evidence).toEqual({
      basis: 'reported',
      score: 85,
      min: 80,
      command: 'pnpm stryker run',
      code: 1,
      timedOut: false,
    });
  });

  it('records the basis `reported` in the evidence of a failure for a mutation document that does not exist', async () => {
    // Arrange
    const outputs = {mutation_score: 85};

    // Act
    const outcome = await judge('mutation-score', {}, {outputs});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evidence?.['basis']).toBe('reported');
  });
});

describe('notApplicableOutcome gives the whole outcome of a gate that does not apply', () => {
  it('returns null when the output the agent set makes the gate apply', async () => {
    // Arrange
    const options = {onlyIf: {key: 'has_ui', equals: true}};

    // Act
    const outcome = await notApplicableOutcome(options, {
      outputs: {has_ui: true},
    });

    // Assert
    expect(outcome).toBeNull();
  });

  it('returns null when the gate has no condition on it', async () => {
    // Arrange
    const options = {};

    // Act
    const outcome = await notApplicableOutcome(options, {
      outputs: {has_ui: false},
    });

    // Assert
    expect(outcome).toBeNull();
  });

  it('passes with the basis `reported`, the output and its value in the evidence when an output the agent set makes the gate not apply', async () => {
    // Arrange
    const options = {onlyIf: {key: 'has_ui', equals: true}};

    // Act
    const outcome = await notApplicableOutcome(options, {
      outputs: {has_ui: false},
    });

    // Assert
    const parsed = outcomeSchema.parse(outcome);
    expect(parsed.pass).toBe(true);
    expect(parsed.evidence).toEqual({
      basis: 'reported',
      output: 'has_ui',
      value: false,
    });
  });

  it('names the output and its value in the pass message and says it is as the agent set it', async () => {
    // Arrange
    const options = {onlyIf: {key: 'risk', equals: 'high'}};

    // Act
    const outcome = await notApplicableOutcome(options, {
      outputs: {risk: 'low'},
    });

    // Assert
    const parsed = outcomeSchema.parse(outcome);
    expect(parsed.message).toContain('risk is "low"');
    expect(parsed.message).toContain('as the agent set it');
  });

  it('passes on a return visit with the basis `reported`, the output that was set and its value in the evidence', async () => {
    // Arrange
    const options = {unlessSet: ['review_verdict']};

    // Act
    const outcome = await notApplicableOutcome(options, {
      outputs: {review_verdict: 'approve'},
    });

    // Assert
    const parsed = outcomeSchema.parse(outcome);
    expect(parsed.pass).toBe(true);
    expect(parsed.message).toBe(
      'Does not apply on a return visit: review_verdict is "approve", as the agent set it (basis: reported).'
    );
    expect(parsed.evidence).toEqual({
      basis: 'reported',
      output: 'review_verdict',
      value: 'approve',
    });
  });

  it('names the first output of `unlessSet` that is set, and its value, on a return visit', async () => {
    // Arrange
    const options = {unlessSet: ['audit_verdict', 'review_verdict']};

    // Act
    const outcome = await notApplicableOutcome(options, {
      outputs: {review_verdict: 'changes'},
    });

    // Assert
    const parsed = outcomeSchema.parse(outcome);
    expect(parsed.pass).toBe(true);
    expect(parsed.message).toBe(
      'Does not apply on a return visit: review_verdict is "changes", as the agent set it (basis: reported).'
    );
    expect(parsed.evidence).toEqual({
      basis: 'reported',
      output: 'review_verdict',
      value: 'changes',
    });
  });

  it('shows a 60-character value cut at 40 characters of its JSON form and marked as cut, keeping the whole value in the evidence, on a return visit', async () => {
    // Arrange
    const value = '0123456789'.repeat(6);
    const options = {unlessSet: ['review_verdict']};

    // Act
    const outcome = await notApplicableOutcome(options, {
      outputs: {review_verdict: value},
    });

    // Assert
    const parsed = outcomeSchema.parse(outcome);
    expect(parsed.pass).toBe(true);
    expect(parsed.message).toBe(
      'Does not apply on a return visit: review_verdict is "012345678901234567890123456789012345678…, as the agent set it (basis: reported).'
    );
    expect(parsed.evidence).toEqual({
      basis: 'reported',
      output: 'review_verdict',
      value: '012345678901234567890123456789012345678901234567890123456789',
    });
  });

  it('passes before a person has approved the phase with the basis `not-judged` in the evidence', async () => {
    // Arrange
    const options = {afterApproval: true};

    // Act
    const outcome = await notApplicableOutcome(options, {approvals: []});

    // Assert
    const parsed = outcomeSchema.parse(outcome);
    expect(parsed.pass).toBe(true);
    expect(parsed.message).toBe(
      'Not judged yet: a person has not approved this phase, and what this gate looks at is only done after they have.'
    );
    expect(parsed.evidence).toEqual({basis: 'not-judged'});
  });
});

describe('notApplicable, kept for the gates people wrote, gives the sentence a gate that does not apply passes with', () => {
  it('gives the return-visit sentence naming the output that was set, its value and the basis', async () => {
    // Arrange
    const options = {unlessSet: ['review_verdict']};

    // Act
    const sentence = await notApplicable(options, {
      outputs: {review_verdict: 'approve'},
    });

    // Assert
    expect(sentence).toBe(
      'Does not apply on a return visit: review_verdict is "approve", as the agent set it (basis: reported).'
    );
  });

  it('names the first output of `unlessSet` that is set on a return visit', async () => {
    // Arrange
    const options = {unlessSet: ['audit_verdict', 'review_verdict']};

    // Act
    const sentence = await notApplicable(options, {
      outputs: {review_verdict: 'changes'},
    });

    // Assert
    expect(sentence).toBe(
      'Does not apply on a return visit: review_verdict is "changes", as the agent set it (basis: reported).'
    );
  });

  it('gives the not-judged-yet sentence before a person has approved the phase', async () => {
    // Arrange
    const options = {afterApproval: true};

    // Act
    const sentence = await notApplicable(options, {approvals: []});

    // Assert
    expect(sentence).toBe(
      'Not judged yet: a person has not approved this phase, and what this gate looks at is only done after they have.'
    );
  });

  it('gives the does-not-apply sentence naming a boolean output and its value when an output the agent set makes the gate not apply', async () => {
    // Arrange
    const options = {onlyIf: {key: 'has_ui', equals: true}};

    // Act
    const sentence = await notApplicable(options, {
      outputs: {has_ui: false},
    });

    // Assert
    expect(sentence).toBe(
      'Does not apply to this run: has_ui is false, as the agent set it (basis: reported).'
    );
  });

  it('gives the does-not-apply sentence naming a string output in quotes and its value when an output the agent set makes the gate not apply', async () => {
    // Arrange
    const options = {onlyIf: {key: 'risk', equals: 'high'}};

    // Act
    const sentence = await notApplicable(options, {outputs: {risk: 'low'}});

    // Assert
    expect(sentence).toBe(
      'Does not apply to this run: risk is "low", as the agent set it (basis: reported).'
    );
  });

  it('returns null when the output the agent set makes the gate apply', async () => {
    // Arrange
    const options = {onlyIf: {key: 'has_ui', equals: true}};

    // Act
    const sentence = await notApplicable(options, {
      outputs: {has_ui: true},
    });

    // Assert
    expect(sentence).toBeNull();
  });

  it('returns null when the output the gate depends on is not set', async () => {
    // Arrange
    const options = {onlyIf: {key: 'has_ui', equals: true}};

    // Act
    const sentence = await notApplicable(options, {outputs: {}});

    // Assert
    expect(sentence).toBeNull();
  });

  it('returns null when the gate has no condition on it', async () => {
    // Arrange
    const options = {};

    // Act
    const sentence = await notApplicable(options, {
      outputs: {has_ui: false},
    });

    // Assert
    expect(sentence).toBeNull();
  });

  it('returns null when none of the outputs of `unlessSet` is set', async () => {
    // Arrange
    const options = {unlessSet: ['review_verdict']};

    // Act
    const sentence = await notApplicable(options, {outputs: {}});

    // Assert
    expect(sentence).toBeNull();
  });

  it('returns null once a person has approved a phase whose gate waits for approval', async () => {
    // Arrange
    const options = {afterApproval: true};

    // Act
    const sentence = await notApplicable(options, {
      approvals: [{by: 'owner'}],
    });

    // Assert
    expect(sentence).toBeNull();
  });
});

describe('a shipped gate that an output the agent set makes not apply carries the basis `reported`', () => {
  it.each(SKIPPABLE_GATES)('%s', async name => {
    // Arrange
    const options = {onlyIf: {key: 'has_ui', equals: true}};

    // Act
    const outcome = await judge(name, options, {outputs: {has_ui: false}});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.evidence).toEqual({
      basis: 'reported',
      output: 'has_ui',
      value: false,
    });
  });
});

describe('a shipped gate skipped on a return visit carries the basis `reported`, the output that was set and its value', () => {
  it.each(SKIPPABLE_GATES)('%s', async name => {
    // Arrange
    const options = {unlessSet: ['review_verdict']};

    // Act
    const outcome = await judge(name, options, {
      outputs: {review_verdict: 'approve'},
    });

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toBe(
      'Does not apply on a return visit: review_verdict is "approve", as the agent set it (basis: reported).'
    );
    expect(outcome.evidence).toEqual({
      basis: 'reported',
      output: 'review_verdict',
      value: 'approve',
    });
  });
});

describe("the output-equals gate says its verdict is the agent's word", () => {
  it('records the basis `reported`, the output and its value in the evidence of a pass', async () => {
    // Arrange
    const options = {key: 'review_verdict', equals: 'approve'};

    // Act
    const outcome = await judge('output-equals', options, {
      outputs: {review_verdict: 'approve'},
    });

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.evidence).toEqual({
      basis: 'reported',
      output: 'review_verdict',
      value: 'approve',
    });
  });

  it('records the basis `reported`, the output and its value in the evidence of a failure for another value', async () => {
    // Arrange
    const options = {key: 'review_verdict', equals: 'approve'};

    // Act
    const outcome = await judge('output-equals', options, {
      outputs: {review_verdict: 'changes'},
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evidence).toEqual({
      basis: 'reported',
      output: 'review_verdict',
      value: 'changes',
    });
  });

  it('records the basis `reported` and the output in the evidence of a failure for an output that is not set', async () => {
    // Arrange
    const options = {key: 'review_verdict', equals: 'approve'};

    // Act
    const outcome = await judge('output-equals', options, {outputs: {}});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evidence).toEqual({
      basis: 'reported',
      output: 'review_verdict',
    });
  });
});

describe('a gate that the agent setting `has_ui` to false makes not apply carries the basis `reported`', () => {
  it.each(['accessibility-check', 'visual-check'] as const)(
    '%s records the basis `reported`, the output and its value in the evidence',
    async name => {
      // Arrange
      const outputs = {has_ui: false};

      // Act
      const outcome = await judge(name, {}, {outputs});

      // Assert
      expect(outcome.pass).toBe(true);
      expect(outcome.evidence).toEqual({
        basis: 'reported',
        output: 'has_ui',
        value: false,
      });
    }
  );

  it.each(['accessibility-check', 'visual-check'] as const)(
    '%s names the output and its value in the pass message and says it is as the agent set it',
    async name => {
      // Arrange
      const outputs = {has_ui: false};

      // Act
      const outcome = await judge(name, {}, {outputs});

      // Assert
      expect(outcome.message).toContain(
        'has_ui is false, as the agent set it (basis: reported).'
      );
    }
  );
});

describe('the accessibility-check gate states one of the known bases', () => {
  it('records the basis `reported` in the evidence of a pass with no accessibility command', async () => {
    // Arrange
    const outputs = {has_ui: true};

    // Act
    const outcome = await judge('accessibility-check', {}, {outputs});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.evidence).toEqual({basis: 'reported'});
  });

  it('records the basis `exit-code` in the evidence of a pass with an accessibility command that exited 0', async () => {
    // Arrange
    const options = {command: 'pnpm axe'};

    // Act
    const outcome = await judge('accessibility-check', options, {
      outputs: {has_ui: true},
      ran: {code: 0, timedOut: false, output: ''},
    });

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.evidence).toEqual({
      basis: 'exit-code',
      command: 'pnpm axe',
      code: 0,
    });
  });

  it('records the basis `exit-code` in the evidence of a failure for an accessibility command that exited 1', async () => {
    // Arrange
    const options = {command: 'pnpm axe'};

    // Act
    const outcome = await judge('accessibility-check', options, {
      outputs: {has_ui: true},
      ran: {code: 1, timedOut: false, output: '2 violations'},
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evidence).toEqual({
      basis: 'exit-code',
      command: 'pnpm axe',
      code: 1,
    });
  });
});

describe('the visual-check gate states one of the known bases', () => {
  it('records the basis `reported` in the evidence of a pass with no screenshot command, since the screenshots rest on the agent', async () => {
    // Arrange
    const picture = png(320, 240);
    writeBytes(`${FOLDER}/screenshots/export.png`, picture);

    // Act
    const outcome = await judge('visual-check', {}, {outputs: {has_ui: true}});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toBe(
      "1 real screenshot(s) in docs/features/csv-export/screenshots/. No command is set to take them, so that they show this work rests on the agent's word."
    );
    expect(outcome.evidence).toEqual({
      basis: 'reported',
      dir: 'docs/features/csv-export/screenshots',
      images: [
        {
          name: 'export.png',
          type: 'png',
          width: 320,
          height: 240,
          sha256: crypto.createHash('sha256').update(picture).digest('hex'),
        },
      ],
      rejected: [],
    });
  });

  it('records the basis `reported` in the evidence of a failure with no screenshot command and no screenshot', async () => {
    // Arrange
    const outputs = {has_ui: true};

    // Act
    const outcome = await judge('visual-check', {}, {outputs});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evidence).toEqual({
      basis: 'reported',
      dir: 'docs/features/csv-export/screenshots',
      images: [],
      rejected: [],
    });
  });

  it('records the basis `exit-code` in the evidence of a failure for a screenshot command that exited 1', async () => {
    // Arrange
    const options = {command: 'pnpm shots'};

    // Act
    const outcome = await judge('visual-check', options, {
      outputs: {has_ui: true},
      ran: {code: 1, timedOut: false, output: '1 difference'},
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evidence).toEqual({
      basis: 'exit-code',
      dir: 'docs/features/csv-export/screenshots',
      command: 'pnpm shots',
      code: 1,
    });
  });

  it('records the basis `exit-code` in the evidence of a failure for a screenshot command that exited 0 and wrote no screenshot', async () => {
    // Arrange
    const options = {command: 'pnpm shots'};

    // Act
    const outcome = await judge('visual-check', options, {
      outputs: {has_ui: true},
      ran: {code: 0, timedOut: false, output: ''},
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evidence).toEqual({
      basis: 'exit-code',
      dir: 'docs/features/csv-export/screenshots',
      command: 'pnpm shots',
      code: 0,
      images: [],
      rejected: [],
    });
  });

  it('records the basis `report` in the evidence of a pass where the screenshot command wrote a test report that was read', async () => {
    // Arrange
    const options = {command: 'pnpm shots', report: 'out/visual.xml'};
    const picture = png(320, 240);
    const report = junit(['shows the export button', 'downloads a file'], []);

    // Act
    const outcome = await judge('visual-check', options, {
      outputs: {has_ui: true},
      ran: {code: 0, timedOut: false, output: ''},
      writes: {
        'out/visual.xml': report,
        [`${FOLDER}/screenshots/export.png`]: picture,
      },
    });

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toBe(
      '`pnpm shots` passed and wrote 1 screenshot(s) into docs/features/csv-export/screenshots/.'
    );
    expect(outcome.evidence).toEqual({
      basis: 'report',
      dir: 'docs/features/csv-export/screenshots',
      command: 'pnpm shots',
      code: 0,
      report: 'out/visual.xml',
      reportSha256: sha256(report),
      passed: 2,
      failed: 0,
      skipped: 0,
      images: [
        {
          name: 'export.png',
          type: 'png',
          width: 320,
          height: 240,
          sha256: sha256(picture),
        },
      ],
      rejected: [],
    });
  });

  it('records the basis `report` in the evidence of a failure where the test report that was read names a failed check', async () => {
    // Arrange
    const options = {command: 'pnpm shots', report: 'out/visual.xml'};
    const report = junit(['shows the export button'], ['downloads a file']);

    // Act
    const outcome = await judge('visual-check', options, {
      outputs: {has_ui: true},
      ran: {code: 0, timedOut: false, output: ''},
      writes: {'out/visual.xml': report},
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evidence).toEqual({
      basis: 'report',
      dir: 'docs/features/csv-export/screenshots',
      command: 'pnpm shots',
      code: 0,
      report: 'out/visual.xml',
      reportSha256: sha256(report),
      passed: 1,
      failed: 1,
      skipped: 0,
    });
  });
});

describe('the tests-run gate on a return visit that runs the suite does not state a basis its evidence contradicts', () => {
  it('leaves the basis clause out of the message while the evidence states `report`', async () => {
    // Arrange
    const options = {
      command: 'pnpm test',
      report: 'reports/tests.xml',
      proof: 'record-red',
      unlessSet: ['review_verdict'],
    };
    const report = junit(['writes a header'], ['quotes a comma']);

    // Act
    const outcome = await judge('tests-run', options, {
      outputs: {review_verdict: 'changes'},
      ran: {code: 1, timedOut: false, output: '1 failed'},
      writes: {'reports/tests.xml': report},
    });

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toBe(
      'Does not apply on a return visit: review_verdict is "changes", as the agent set it. The suite now holds 2 test(s) that run (1 failing). Each is recorded in docs/features/csv-export/proof/tests.json and must pass, unchanged in name, before this run can finish.'
    );
    expect(outcome.message).not.toContain('(basis: reported)');
    expect(outcome.evidence).toEqual({
      command: 'pnpm test',
      code: 1,
      timedOut: false,
      basis: 'report',
      report: 'reports/tests.xml',
      format: 'junit',
      sha256: sha256(report),
      passed: 1,
      failed: 1,
      skipped: 0,
      recordedAdded: 2,
    });
  });
});

describe('the security-scan gate states a basis when it runs no tool', () => {
  it('records the basis `reported` in the evidence of a pass where every tool the loop file names is set not to run', async () => {
    // Arrange
    const options = {tools: [{name: 'semgrep', command: ''}, {name: 'trivy'}]};

    // Act
    const outcome = await judge('security-scan', options, {});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toBe(
      "No security tool is set to run in this phase. Not run, by the loop file's choice: semgrep, trivy. The review in the phase's document is the only check."
    );
    expect(outcome.evidence).toEqual({
      basis: 'reported',
      notRun: ['semgrep', 'trivy'],
    });
  });
});

describe('the security-scan gate states the basis `exit-code` when a tool ran', () => {
  it('records the basis `exit-code` in the evidence of a pass where the tool exited 0', async () => {
    // Arrange
    const options = {tools: [{name: 'semgrep', command: 'semgrep scan'}]};

    // Act
    const outcome = await judge('security-scan', options, {
      ran: {code: 0, timedOut: false, output: ''},
    });

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toBe('semgrep found nothing that blocks.');
    expect(outcome.evidence).toEqual({
      basis: 'exit-code',
      results: [
        {name: 'semgrep', command: 'semgrep scan', code: 0, timedOut: false},
      ],
      notRun: [],
    });
  });

  it('records the basis `exit-code` in the evidence of a pass in `ran` mode where the tool exited 1', async () => {
    // Arrange
    const options = {
      mode: 'ran',
      tools: [{name: 'semgrep', command: 'semgrep scan'}],
    };

    // Act
    const outcome = await judge('security-scan', options, {
      ran: {code: 1, timedOut: false, output: '3 findings'},
    });

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toBe('semgrep ran.');
    expect(outcome.evidence).toEqual({
      basis: 'exit-code',
      results: [
        {name: 'semgrep', command: 'semgrep scan', code: 1, timedOut: false},
      ],
      notRun: [],
    });
  });

  it('records the basis `exit-code` in the evidence of a failure where the tool exited 1 in `clean` mode', async () => {
    // Arrange
    const options = {tools: [{name: 'semgrep', command: 'semgrep scan'}]};

    // Act
    const outcome = await judge('security-scan', options, {
      ran: {code: 1, timedOut: false, output: '3 findings'},
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evidence).toEqual({
      basis: 'exit-code',
      results: [
        {name: 'semgrep', command: 'semgrep scan', code: 1, timedOut: false},
      ],
      notRun: [],
      missing: [],
    });
  });
});

describe("the gate library's basis words are the ones core knows", () => {
  it.each(['BASIS_REPORTED', 'BASIS_EXIT_CODE', 'BASIS_NOT_JUDGED'] as const)(
    "%s is one of core's GATE_BASES or its NOT_JUDGED",
    async name => {
      // Arrange
      const known: readonly string[] = [...GATE_BASES, NOT_JUDGED];

      // Act
      const word = await exportedValue('lib/work.mjs', name);

      // Assert
      expect(known).toContain(word);
    }
  );

  it('names each basis word as core spells it', async () => {
    // Arrange
    const names = ['BASIS_REPORTED', 'BASIS_EXIT_CODE', 'BASIS_NOT_JUDGED'];

    // Act
    const words = await Promise.all(
      names.map(name => exportedValue('lib/work.mjs', name))
    );

    // Assert
    expect(words).toEqual(['reported', 'exit-code', NOT_JUDGED]);
    expect(GATE_BASES).toContain('reported');
    expect(GATE_BASES).toContain('exit-code');
  });
});
