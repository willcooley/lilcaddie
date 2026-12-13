import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {writeFixture} from '@lilcaddie/testing';

const GATE = fileURLToPath(
  new URL('../flows/shared/gates/findings-answered.mjs', import.meta.url)
);
const REVIEW = 'docs/features/csv-export/review.md';

const keptSchema = z.object({
  verdict: z.string(),
  approved: z.boolean(),
  findings: z.array(
    z.object({id: z.string(), severity: z.string(), problem: z.string()})
  ),
  answers: z.array(z.object({id: z.string(), status: z.string()})),
});
const outcomeSchema = z.object({
  pass: z.boolean(),
  message: z.string(),
  review: keptSchema.optional(),
});
type Outcome = z.infer<typeof outcomeSchema>;

interface Earlier {
  readonly id: string;
  readonly severity: string;
  readonly problem: string;
}

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-answered-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const HEADER = [
  '| ID  | Severity | Where | Problem | Recommendation |',
  '| --- | -------- | ----- | ------- | -------------- |',
];

const row = (id: string, severity: string, problem: string): string =>
  `| ${id} | ${severity} | \`src/export.ts:40\` | ${problem} | Fix it |`;

interface Written {
  /** The lines under "Findings". */
  readonly findings?: readonly string[] | null;
  /** The lines under "Earlier findings"; null leaves the section out. */
  readonly answers?: readonly string[] | null;
  readonly scope?: string;
}

function review(written: Written = {}): string {
  const findings =
    written.findings === undefined ? ['No findings'] : written.findings;
  const answers = written.answers ?? null;
  return [
    '# CSV export — code review',
    '',
    '## Scope',
    written.scope ?? 'The diff of the export.',
    '',
    ...(answers === null ? [] : ['## Earlier findings', '', ...answers, '']),
    ...(findings === null ? [] : ['## Findings', '', ...findings, '']),
    '## Verdict',
    'approve or changes, as recorded.',
    '',
  ].join('\n');
}

const earlier = (
  id: string,
  severity = 'Important',
  problem = `${id} was wrong.`
): Earlier => ({id, severity, problem});

interface Judged {
  readonly text?: string | null;
  readonly earlier?: readonly Earlier[] | null;
  readonly verdict?: string | null;
  readonly options?: Readonly<Record<string, unknown>>;
  /** Where the review is written, when not at REVIEW. */
  readonly file?: string;
  /** The run's outputs, in place of the slug and the verdict. */
  readonly outputs?: Readonly<Record<string, unknown>>;
}

async function judge(judged: Judged = {}): Promise<Outcome> {
  const text = judged.text === undefined ? review() : judged.text;
  if (text !== null) writeFixture(root, judged.file ?? REVIEW, text);
  const loaded: unknown = await import(pathToFileURL(GATE).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error('findings-answered.mjs has no default export to run.');
  }
  const verdict = judged.verdict === undefined ? 'approve' : judged.verdict;
  const given = judged.earlier === undefined ? [] : judged.earlier;
  const context = {
    root,
    outputs: () =>
      judged.outputs ?? {
        slug: 'csv-export',
        ...(verdict === null ? {} : {review_verdict: verdict}),
      },
    approvals: () => [],
    ...(given === null ? {} : {earlierFindings: () => given}),
  };
  const returned: unknown = await (
    gate as (context: unknown, gate: unknown) => unknown
  )(context, {
    type: 'custom',
    name: 'findings-answered',
    id: 'findings-answered',
    options: {area: 'features', doc: 'review', ...judged.options},
  });
  return outcomeSchema.parse(returned);
}

describe('findings-answered reads the findings of a review', () => {
  it('keeps each row of the findings table: its id, severity and problem', async () => {
    // Arrange
    const text = review({
      findings: [
        ...HEADER,
        row('R-1', 'Critical', 'A comma breaks the row'),
        row('R-2', 'Minor', 'A name is unclear'),
      ],
    });

    // Act
    const outcome = await judge({text, verdict: 'changes'});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.review).toEqual({
      verdict: 'changes',
      approved: false,
      findings: [
        {id: 'R-1', severity: 'Critical', problem: 'A comma breaks the row'},
        {id: 'R-2', severity: 'Minor', problem: 'A name is unclear'},
      ],
      answers: [],
    });
  });

  it('keeps no finding for a review that says there are none', async () => {
    // Arrange
    const text = review({findings: [...HEADER, '', 'No findings']});

    // Act
    const outcome = await judge({text});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.review).toEqual({
      verdict: 'approve',
      approved: true,
      findings: [],
      answers: [],
    });
  });

  it('reads the severity whatever its case or emphasis', async () => {
    // Arrange
    const text = review({
      findings: [...HEADER, row('**R-1**', '**important**', 'No test')],
    });

    // Act
    const outcome = await judge({text});

    // Assert
    expect(outcome.review?.findings).toEqual([
      {id: 'R-1', severity: 'Important', problem: 'No test'},
    ]);
  });

  it('takes the problem from the cells after the severity when no column is headed Problem', async () => {
    // Arrange
    const text = review({
      findings: [
        '| ID | Severity | What is wrong |',
        '| --- | --- | --- |',
        '| R-1 | Minor | A name is unclear |',
      ],
    });

    // Act
    const outcome = await judge({text});

    // Assert
    expect(outcome.review?.findings).toEqual([
      {id: 'R-1', severity: 'Minor', problem: 'A name is unclear'},
    ]);
  });

  it('reads a cell that holds an escaped bar as one cell', async () => {
    // Arrange
    const text = review({
      findings: [
        ...HEADER,
        row('R-1', 'Minor', 'The type `a \\| b` is too wide'),
      ],
    });

    // Act
    const outcome = await judge({text});

    // Assert
    expect(outcome.review?.findings).toEqual([
      {id: 'R-1', severity: 'Minor', problem: 'The type `a | b` is too wide'},
    ]);
  });

  it('reads a document with Windows line endings', async () => {
    // Arrange
    const text = review({
      answers: ['- R-7 closed — every field is quoted now.'],
      findings: [...HEADER, row('R-1', 'Minor', 'A name is unclear')],
    }).replaceAll('\n', '\r\n');

    // Act
    const outcome = await judge({text, earlier: [earlier('R-7')]});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.review).toMatchObject({
      findings: [{id: 'R-1', severity: 'Minor', problem: 'A name is unclear'}],
      answers: [{id: 'R-7', status: 'closed'}],
    });
  });

  it('keeps the first 300 characters of a problem', async () => {
    // Arrange
    const text = review({
      findings: [...HEADER, row('R-1', 'Minor', 'x'.repeat(400))],
    });

    // Act
    const outcome = await judge({text});

    // Assert
    expect(outcome.review?.findings[0]?.problem).toBe('x'.repeat(300));
  });

  it('takes the id a first cell starts with, whatever follows it there', async () => {
    // Arrange
    const text = review({
      findings: [
        ...HEADER,
        row('R-3 (new)', 'Minor', 'A name is unclear'),
        row('**R-4**, was R-2', 'Important', 'No test'),
        row('See R-9', 'Minor', 'Not a finding of its own'),
      ],
    });

    // Act
    const outcome = await judge({text});

    // Assert
    expect(outcome.review?.findings).toEqual([
      {id: 'R-3', severity: 'Minor', problem: 'A name is unclear'},
      {id: 'R-4', severity: 'Important', problem: 'No test'},
    ]);
  });

  it('does not take an id in a sentence for a finding', async () => {
    // Arrange
    const text = review({
      scope: 'The diff, and R-7 of the last review.',
      findings: [
        ...HEADER,
        row('R-1', 'Minor', 'A name is unclear, as R-9 said'),
        '',
        'R-8 was considered and is not a finding.',
      ],
    });

    // Act
    const outcome = await judge({text});

    // Assert
    expect(outcome.review?.findings.map(finding => finding.id)).toEqual([
      'R-1',
    ]);
  });

  it('does not take a table row inside a code block for a finding', async () => {
    // Arrange
    const text = review({
      findings: [
        ...HEADER,
        row('R-1', 'Minor', 'A name is unclear'),
        '',
        '```',
        row('R-2', 'Critical', 'An example row'),
        '```',
      ],
    });

    // Act
    const outcome = await judge({text});

    // Assert
    expect(outcome.review?.findings.map(finding => finding.id)).toEqual([
      'R-1',
    ]);
  });

  it('fails on an id two rows have, naming it, and keeps the first row of each id', async () => {
    // Arrange
    const text = review({
      findings: [
        ...HEADER,
        row('R-1', 'Minor', 'A name is unclear'),
        row('R-2', 'Minor', 'Another'),
        row('R-2', 'Critical', 'A comma breaks the row'),
      ],
    });

    // Act
    const outcome = await judge({text, verdict: 'changes'});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('R-2');
    expect(outcome.message).not.toContain('R-1');
    expect(outcome.review?.findings).toEqual([
      {id: 'R-1', severity: 'Minor', problem: 'A name is unclear'},
      {id: 'R-2', severity: 'Minor', problem: 'Another'},
    ]);
  });

  it('fails on a row whose severity is not one of the three, naming the row', async () => {
    // Arrange
    const text = review({
      findings: [...HEADER, row('R-3', 'Blocker', 'A comma breaks the row')],
    });

    // Act
    const outcome = await judge({text, verdict: 'changes'});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('R-3');
    expect(outcome.message).toContain('Critical');
    expect(outcome.review?.findings).toEqual([]);
  });

  it('still keeps the rows it can read when another row has a severity it cannot', async () => {
    // Arrange
    const text = review({
      findings: [
        ...HEADER,
        row('R-1', 'Important', 'No test'),
        row('R-2', 'High', 'A comma breaks the row'),
      ],
    });

    // Act
    const outcome = await judge({text, verdict: 'changes'});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.review).toEqual({
      verdict: 'changes',
      approved: false,
      findings: [{id: 'R-1', severity: 'Important', problem: 'No test'}],
      answers: [],
    });
  });

  it('fails on an id of more than 20 characters, naming it, and keeps the other rows', async () => {
    // Arrange
    const long = `R-${'1'.repeat(19)}`;
    const text = review({
      findings: [
        ...HEADER,
        row('R-1', 'Minor', 'A name is unclear'),
        row(long, 'Minor', 'Too long an id'),
      ],
    });

    // Act
    const outcome = await judge({text, verdict: 'changes'});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(long);
    expect(outcome.message).toContain('20 characters');
    expect(outcome.review?.findings.map(finding => finding.id)).toEqual([
      'R-1',
    ]);
  });

  it('passes a review of 200 findings', async () => {
    // Arrange
    const rows = Array.from({length: 200}, (_, index) =>
      row(`R-${index + 1}`, 'Minor', 'A name is unclear')
    );

    // Act
    const outcome = await judge({
      text: review({findings: [...HEADER, ...rows]}),
      verdict: 'changes',
    });

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.review?.findings).toHaveLength(200);
  });

  it('fails a review of more than 200 findings, saying 200 is the most', async () => {
    // Arrange
    const rows = Array.from({length: 201}, (_, index) =>
      row(`R-${index + 1}`, 'Minor', 'A name is unclear')
    );

    // Act
    const outcome = await judge({
      text: review({findings: [...HEADER, ...rows]}),
      verdict: 'changes',
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('200');
    expect(outcome.review?.findings.length).toBe(200);
    expect(outcome.review?.findings.at(-1)?.id).toBe('R-200');
  });

  it('takes no more than 200 findings whatever the loop file sets as the most', async () => {
    // Arrange
    const rows = Array.from({length: 201}, (_, index) =>
      row(`R-${index + 1}`, 'Minor', 'A name is unclear')
    );

    // Act
    const outcome = await judge({
      text: review({findings: [...HEADER, ...rows]}),
      verdict: 'changes',
      options: {max: 500},
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('200 is the most');
    expect(outcome.review?.findings.length).toBe(200);
  });

  it.each([
    ['a list', ['- R-1 (Important): no test pins the total.']],
    ['a sentence', ['No findings']],
    ['a table with no row', HEADER],
  ])(
    'fails a review that sends the work back with its findings written as %s, saying where a finding goes',
    async (_, findings) => {
      // Arrange
      const text = review({findings});

      // Act
      const outcome = await judge({text, verdict: 'changes'});

      // Assert
      expect(outcome.pass).toBe(false);
      expect(outcome.message).toContain('## Findings');
      expect(outcome.message).toContain('| R-1 | Important |');
      expect(outcome.review).toEqual({
        verdict: 'changes',
        approved: false,
        findings: [],
        answers: [],
      });
    }
  );

  it('asks for no finding of a review whose verdict is not set yet', async () => {
    // Arrange, Act
    const outcome = await judge({verdict: null});

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('fails when the review document is missing', async () => {
    // Arrange, Act
    const outcome = await judge({text: null});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(REVIEW);
    expect(outcome.review).toBe(undefined);
  });

  it('fails when the document has no findings section', async () => {
    // Arrange
    const text = review({findings: null});

    // Act
    const outcome = await judge({text});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('Findings');
    expect(outcome.review).toBe(undefined);
  });

  it('keeps the verdict the run has recorded, and whether it approves', async () => {
    // Arrange, Act
    const approved = await judge({verdict: 'approve'});
    const sentBack = await judge({verdict: 'changes'});
    const unset = await judge({verdict: null});

    // Assert
    expect(approved.review).toMatchObject({verdict: 'approve', approved: true});
    expect(sentBack.review).toMatchObject({
      verdict: 'changes',
      approved: false,
    });
    expect(unset.review).toMatchObject({verdict: '', approved: false});
  });

  it('reads the ids, sections, output and approving word its options name', async () => {
    // Arrange
    const text = [
      '## Problems',
      '',
      '| ID | Severity | Problem |',
      '| --- | --- | --- |',
      '| SEC-1 | Critical | A secret is logged |',
      '| R-1 | Minor | Not one of ours |',
      '',
      '## Answers',
      '',
      '- SEC-4 closed — the log line is gone.',
      '',
    ].join('\n');

    // Act
    const outcome = await judge({
      text,
      file: 'docs/security/csv-export/code-review.md',
      outputs: {slug: 'csv-export', verdict: 'sound'},
      earlier: [earlier('SEC-4', 'Critical')],
      options: {
        area: 'security',
        doc: 'code-review',
        ids: 'SEC',
        section: 'Problems',
        answers: 'Answers',
        key: 'verdict',
        approve: 'sound',
      },
    });

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.review).toEqual({
      verdict: 'sound',
      approved: true,
      findings: [
        {id: 'SEC-1', severity: 'Critical', problem: 'A secret is logged'},
      ],
      answers: [{id: 'SEC-4', status: 'closed'}],
    });
  });
});

describe('findings-answered asks for an answer to each earlier finding', () => {
  it('asks for none when there is no earlier finding', async () => {
    // Arrange, Act
    const outcome = await judge({earlier: []});

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('asks for none when it is given no way to ask for earlier findings', async () => {
    // Arrange, Act
    const outcome = await judge({earlier: null});

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('passes when every earlier finding is answered, and keeps the answers', async () => {
    // Arrange
    const text = review({
      answers: [
        '- R-1 closed — every field is quoted now (`src/export.ts:40`).',
        '- R-2 open — the name is still unclear.',
      ],
    });

    // Act
    const outcome = await judge({
      text,
      earlier: [earlier('R-1', 'Critical'), earlier('R-2', 'Minor')],
    });

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.review?.answers).toEqual([
      {id: 'R-1', status: 'closed'},
      {id: 'R-2', status: 'open'},
    ]);
  });

  it.each([
    ['a table row', '| R-1 | closed | every field is quoted now |'],
    ['bold and a colon', '**R-1**: **Closed**: every field is quoted now.'],
    ['a numbered line', '1. R-1 CLOSED, every field is quoted now'],
  ])('reads an answer written as %s', async (_, line) => {
    // Arrange
    const text = review({answers: [line]});

    // Act
    const outcome = await judge({text, earlier: [earlier('R-1')]});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.review?.answers).toEqual([{id: 'R-1', status: 'closed'}]);
  });

  it('fails when an earlier finding has no answer, naming it and showing the line to write', async () => {
    // Arrange
    const text = review({answers: ['- R-1 closed — every field is quoted.']});

    // Act
    const outcome = await judge({
      text,
      earlier: [earlier('R-1'), earlier('R-2'), earlier('R-3')],
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('R-2, R-3');
    expect(outcome.message).not.toContain('R-1,');
    expect(outcome.message).toContain('Earlier findings');
    expect(outcome.message).toContain('R-2 closed');
    expect(outcome.message).toContain('open');
  });

  it('fails when the document has no section for the answers', async () => {
    // Arrange, Act
    const outcome = await judge({earlier: [earlier('R-1')]});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('R-1');
    expect(outcome.message).toContain('## Earlier findings');
  });

  it('names 20 of the missing ids and gives the total', async () => {
    // Arrange
    const twentyFive = Array.from({length: 25}, (_, index) =>
      earlier(`R-${index + 1}`)
    );

    // Act
    const outcome = await judge({
      text: review({answers: ['Nothing yet.']}),
      earlier: twentyFive,
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('R-20');
    expect(outcome.message).not.toContain('R-21');
    expect(outcome.message).toContain('25');
  });

  it.each([
    ['another status word', '- R-1 fixed — every field is quoted now.'],
    ['a word before the status', '- R-1 is closed — every field is quoted.'],
    ['a status inside a longer word', '- R-1 closedown of the export.'],
    ['no status', '- R-1 — every field is quoted now.'],
    ['no explanation', '- R-1 closed'],
    ['only punctuation for an explanation', '- R-1 closed — .'],
    ['the id after the status', '- closed: R-1, every field is quoted.'],
  ])('takes %s for no answer', async (_, line) => {
    // Arrange
    const text = review({answers: [line]});

    // Act
    const outcome = await judge({text, earlier: [earlier('R-1', 'Minor')]});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('R-1');
    expect(outcome.review?.answers).toEqual([]);
  });

  it('does not take an answer from outside the answers section', async () => {
    // Arrange
    const text = review({
      scope: 'R-1 closed — every field is quoted now.',
      answers: ['To follow.'],
    });

    // Act
    const outcome = await judge({text, earlier: [earlier('R-1')]});

    // Assert
    expect(outcome.pass).toBe(false);
  });

  it('counts a finding answered both ways as open', async () => {
    // Arrange
    const text = review({
      answers: [
        '- R-1 closed — every field is quoted now.',
        '- R-1 open — except the header row.',
      ],
    });

    // Act
    const outcome = await judge({
      text,
      earlier: [earlier('R-1', 'Minor')],
    });

    // Assert
    expect(outcome.review?.answers).toEqual([{id: 'R-1', status: 'open'}]);
  });

  it('still keeps the review when an answer is missing', async () => {
    // Arrange
    const text = review({
      findings: [...HEADER, row('R-5', 'Minor', 'A new one')],
    });

    // Act
    const outcome = await judge({
      text,
      earlier: [earlier('R-1')],
      verdict: 'changes',
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.review).toEqual({
      verdict: 'changes',
      approved: false,
      findings: [{id: 'R-5', severity: 'Minor', problem: 'A new one'}],
      answers: [],
    });
  });
});

describe('findings-answered holds an approval to the serious findings', () => {
  it.each(['Critical', 'Important'])(
    'fails an approving review that leaves a %s finding open, naming it',
    async severity => {
      // Arrange
      const text = review({
        answers: [
          '- R-1 closed — every field is quoted now.',
          '- R-2 open — no test was added.',
        ],
      });

      // Act
      const outcome = await judge({
        text,
        earlier: [earlier('R-1', 'Critical'), earlier('R-2', severity)],
        verdict: 'approve',
      });

      // Assert
      expect(outcome.pass).toBe(false);
      expect(outcome.message).toContain('R-2');
      expect(outcome.message).toContain(severity);
      expect(outcome.message).not.toContain('R-1');
      expect(outcome.review?.answers).toHaveLength(2);
    }
  );

  it('lets an approving review leave a Minor finding open', async () => {
    // Arrange
    const text = review({answers: ['- R-2 open — the name stays for now.']});

    // Act
    const outcome = await judge({
      text,
      earlier: [earlier('R-2', 'Minor')],
      verdict: 'approve',
    });

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('does not fail a review that sends the work back for leaving a finding open', async () => {
    // Arrange
    const text = review({
      answers: ['- R-1 open — the row still breaks.'],
      findings: [...HEADER, row('R-1', 'Critical', 'A comma breaks the row')],
    });

    // Act
    const outcome = await judge({
      text,
      earlier: [earlier('R-1', 'Critical')],
      verdict: 'changes',
    });

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('judges a finding by the severity it was kept with, not the one the document gives it now', async () => {
    // Arrange
    const text = review({
      answers: ['- R-1 open — judged less serious now.'],
      findings: [...HEADER, row('R-1', 'Minor', 'A comma breaks the row')],
    });

    // Act
    const outcome = await judge({
      text,
      earlier: [earlier('R-1', 'Important')],
      verdict: 'approve',
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('R-1');
    expect(outcome.message).toContain('Important');
  });
});

describe('findings-answered where it does not apply', () => {
  it('passes without reading anything when its condition is not met', async () => {
    // Arrange, Act
    const outcome = await judge({
      text: null,
      verdict: 'approve',
      options: {onlyIf: {key: 'review_verdict', equals: 'changes'}},
    });

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.review).toBe(undefined);
  });

  it('fails, telling a person, when its ids option cannot name a kind of id', async () => {
    // Arrange, Act
    const outcome = await judge({options: {ids: 'R-1 '}});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('ids');
    expect(outcome.message).toContain('A person must fix it');
  });
});
