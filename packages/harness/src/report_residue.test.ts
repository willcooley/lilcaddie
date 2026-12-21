import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, expect, it} from 'vitest';

import {
  basisShown,
  compileTemplate,
  type RunExceptionLine,
  type RunExceptions,
} from '@lilcaddie/core';

const FLOWS = fileURLToPath(new URL('../flows/', import.meta.url));

/** The twelve shipped flows whose report prints the gates of each phase. */
const REPORTING_FLOWS = [
  'bug',
  'feature',
  'incident',
  'migration',
  'perf',
  'product-idea',
  'security',
  'spike',
  'teach',
  'tech-debt',
  'testing',
  'tune',
] as const;

const EXCEPTIONS_HEADING = '## Exceptions';
const REPORT_FOOTER = 'This report is rendered from';
const LISTED_AT_MOST = 200;

interface GateShown {
  readonly gate: string;
  readonly pass: boolean;
  readonly evaluated: boolean;
  readonly enforced: boolean;
  readonly basis: string;
  /** The basis as a report words it; the data a report is rendered from carries it, since a template cannot compare. */
  readonly basisShown: string;
  readonly message: string;
}

const NO_EXCEPTIONS: RunExceptions = {
  none: true,
  entries: [],
  more: 0,
  atLeast: false,
};

const ONE_OF_EACH: readonly RunExceptionLine[] = [
  {
    type: 'waiver',
    text: 'gate lint in phase build, because the formatter is being replaced; recorded by agent claude-1; not confirmed by a person',
  },
  {
    type: 'break-glass',
    text: 'a hotfix for the release; paths package.json, pnpm-lock.yaml; expires 2026-12-20T10:00:00.000Z',
  },
  {type: 'repin', text: 'by chris at 2026-12-18T09:30:00.000Z'},
  {type: 'accepted', text: 'package.json'},
];

function gateShown(
  gate: string,
  basis: string,
  message: string,
  judged: {readonly pass: boolean; readonly enforced: boolean} = {
    pass: true,
    enforced: true,
  }
): GateShown {
  return {
    gate,
    basis,
    // The wording comes from core, which words it for every report and answer.
    basisShown: basisShown(basis),
    message,
    evaluated: true,
    ...judged,
  };
}

function reportData(
  gates: readonly GateShown[],
  exceptions: RunExceptions
): Readonly<Record<string, unknown>> {
  return {
    ledger: {tip: 'a1b2c3'},
    run: {id: 'run-1', goal: 'Export orders as CSV', status: 'active'},
    loop: {name: 'feature', version: 1},
    outputs: {slug: 'csv-export', summary: 'Orders can be exported as CSV.'},
    phases: [{id: 'build', state: 'done', title: 'Build', gates}],
    decisions: [],
    evidence: [],
    findings: [],
    review: {},
    exceptions,
  };
}

/** The report of one flow, rendered from its shipped template, as trimmed lines with the blank ones left out. */
function reportLines(
  flow: string,
  data: Readonly<Record<string, unknown>>
): string[] {
  const file = path.join(FLOWS, flow, 'artifacts', `${flow}-report.md`);
  const render = compileTemplate(fs.readFileSync(file, 'utf8'), file);
  return render(data)
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line !== '');
}

/** The lines under the report's exceptions heading, up to the next heading or the closing note. */
function exceptionLines(lines: readonly string[]): string[] {
  const start = lines.indexOf(EXCEPTIONS_HEADING);
  if (start < 0) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(
    line => line.startsWith('## ') || line.startsWith(REPORT_FOOTER)
  );
  return end < 0 ? rest : rest.slice(0, end);
}

describe.each(REPORTING_FLOWS)('the %s report', flow => {
  it("shows the basis `reported` of a gate result as reported (the agent's word)", () => {
    // Arrange
    const data = reportData(
      [gateShown('tests', 'reported', '1 record of kind test.')],
      NO_EXCEPTIONS
    );

    // Act
    const lines = reportLines(flow, data);

    // Assert
    expect(lines).toContain(
      "- tests: PASS · basis: reported (the agent's word) — 1 record of kind test."
    );
  });

  it('shows the basis of each gate result that is not `reported` as its own word', () => {
    // Arrange
    const data = reportData(
      [
        gateShown('observed-tests', 'observed', '1 observed record.'),
        gateShown('build', 'exit-code', '`pnpm build` exited 0.'),
        gateShown('spec', 'files', 'docs/features/csv-export/spec.md exists.'),
        gateShown('ship', 'approval', 'Approved by chris.'),
      ],
      NO_EXCEPTIONS
    );

    // Act
    const lines = reportLines(flow, data);

    // Assert
    expect(lines).toEqual(
      expect.arrayContaining([
        '- observed-tests: PASS · basis: observed — 1 observed record.',
        '- build: PASS · basis: exit-code — `pnpm build` exited 0.',
        '- spec: PASS · basis: files — docs/features/csv-export/spec.md exists.',
        '- ship: PASS · basis: approval — Approved by chris.',
      ])
    );
  });

  it('shows the basis `not-judged` of a gate result as "not judged"', () => {
    // Arrange
    const data = reportData(
      [
        gateShown(
          'ship-check',
          'not-judged',
          'Not judged yet: a person has not approved this phase.'
        ),
      ],
      NO_EXCEPTIONS
    );

    // Act
    const lines = reportLines(flow, data);

    // Assert
    expect(lines).toContain(
      '- ship-check: PASS · basis: not judged — Not judged yet: a person has not approved this phase.'
    );
  });

  it('shows a basis outside the five that a gate stated as the gate stated it', () => {
    // Arrange
    const data = reportData(
      [
        gateShown(
          'accessibility-check',
          'report',
          'No accessibility command is set in the loop file.'
        ),
      ],
      NO_EXCEPTIONS
    );

    // Act
    const lines = reportLines(flow, data);

    // Assert
    expect(lines).toContain(
      '- accessibility-check: PASS · basis: report — No accessibility command is set in the loop file.'
    );
  });

  it('marks a gate result that was judged but not enforced as "not enforced", and no other', () => {
    // Arrange
    const data = reportData(
      [
        gateShown('lint', 'exit-code', '`pnpm lint` exited 1.', {
          pass: false,
          enforced: false,
        }),
        gateShown('build', 'exit-code', '`pnpm build` exited 0.'),
      ],
      NO_EXCEPTIONS
    );

    // Act
    const lines = reportLines(flow, data);

    // Assert
    expect(lines).toEqual(
      expect.arrayContaining([
        '- lint: FAIL · not enforced · basis: exit-code — `pnpm lint` exited 1.',
        '- build: PASS · basis: exit-code — `pnpm build` exited 0.',
      ])
    );
  });

  it('lists every waiver, break-glass, repin and accepted change under the exceptions heading, one line each', () => {
    // Arrange
    const data = reportData([], {
      none: false,
      entries: ONE_OF_EACH,
      more: 0,
      atLeast: false,
    });

    // Act
    const lines = reportLines(flow, data);

    // Assert
    expect(exceptionLines(lines)).toEqual([
      '- waiver: gate lint in phase build, because the formatter is being replaced; recorded by agent claude-1; not confirmed by a person',
      '- break-glass: a hotfix for the release; paths package.json, pnpm-lock.yaml; expires 2026-12-20T10:00:00.000Z',
      '- repin: by chris at 2026-12-18T09:30:00.000Z',
      '- accepted: package.json',
    ]);
  });

  it('writes "None" under the exceptions heading when the run has no exceptions', () => {
    // Arrange
    const data = reportData([], NO_EXCEPTIONS);

    // Act
    const lines = reportLines(flow, data);

    // Assert
    expect(exceptionLines(lines)).toEqual(['None']);
  });

  it('lists the first 200 entries, followed by one line stating how many more there are', () => {
    // Arrange
    const entries = Array.from(
      {length: LISTED_AT_MOST},
      (_, index): RunExceptionLine => ({
        type: 'accepted',
        text: `src/file_${index + 1}.ts`,
      })
    );
    const data = reportData([], {
      none: false,
      entries,
      more: 37,
      atLeast: false,
    });

    // Act
    const lines = reportLines(flow, data);

    // Assert
    expect(exceptionLines(lines)).toEqual([
      ...entries.map(entry => `- accepted: ${entry.text}`),
      'And 37 more, not listed here.',
    ]);
  });

  it('says "at least" in the line stating how many more there are, where the read stopped at its cap', () => {
    // Arrange
    const entries = Array.from(
      {length: LISTED_AT_MOST},
      (_, index): RunExceptionLine => ({
        type: 'accepted',
        text: `src/file_${index + 1}.ts`,
      })
    );
    const data = reportData([], {
      none: false,
      entries,
      more: 37,
      atLeast: true,
    });

    // Act
    const lines = reportLines(flow, data);

    // Assert
    expect(exceptionLines(lines)).toEqual([
      ...entries.map(entry => `- accepted: ${entry.text}`),
      'And at least 37 more, not listed here.',
    ]);
  });
});
