import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {execCommand, type ExecOptions} from '@lilcaddie/core';
import {allowLongTests, sleepFor, writeFixture} from '@lilcaddie/testing';

allowLongTests();

const GATE = fileURLToPath(
  new URL('../flows/shared/gates/detector.mjs', import.meta.url)
);
const REPORT = 'reports/ui.sarif';
const MARKER = 'ran.txt';
const TWENTY_MB = 20 * 1024 * 1024;

/** Stands in for a detector: says it ran, writes the report it was given (if any), and exits with the code asked. */
const DETECT = `import * as fs from 'node:fs';
import * as path from 'node:path';

const [code, target] = process.argv.slice(2);
fs.writeFileSync('${MARKER}', 'ran');
if (fs.existsSync('source.sarif')) {
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.copyFileSync('source.sarif', target);
}
process.exit(Number(code));
`;

const findingSchema = z.object({
  rule: z.string(),
  file: z.string(),
  line: z.number().optional(),
  text: z.string(),
});
const outcomeSchema = z.object({
  pass: z.boolean(),
  message: z.string(),
  evaluated: z.boolean().optional(),
  evidence: z.record(z.string(), z.unknown()).optional(),
  findings: z.array(findingSchema).optional(),
});
type Outcome = z.infer<typeof outcomeSchema>;

let root: string;
let wrote: string[];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-detector-'));
  wrote = [];
  writeFixture(root, 'detect.mjs', DETECT);
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

interface Result {
  readonly ruleId?: string;
  readonly ruleIndex?: number;
  readonly level?: string;
  readonly kind?: string;
  readonly message?: {readonly text: string};
  readonly locations?: readonly unknown[];
  readonly suppressions?: readonly unknown[];
}

function at(uri: string, startLine?: number): readonly unknown[] {
  return [
    {
      physicalLocation: {
        artifactLocation: {uri},
        ...(startLine === undefined ? {} : {region: {startLine}}),
      },
    },
  ];
}

function found(
  ruleId: string,
  uri: string,
  line: number,
  more: Partial<Result> = {}
): Result {
  return {
    ruleId,
    message: {text: `${ruleId} here`},
    locations: at(uri, line),
    ...more,
  };
}

function run(
  results: readonly Result[],
  more: Readonly<Record<string, unknown>> = {}
): Record<string, unknown> {
  return {tool: {driver: {name: 'ui-detector'}}, results, ...more};
}

function sarif(...runs: ReadonlyArray<Record<string, unknown>>): unknown {
  return {version: '2.1.0', runs};
}

/** What the stand-in detector will write as its report. */
function detectorWrites(report: unknown): void {
  writeFixture(
    root,
    'source.sarif',
    typeof report === 'string' ? report : JSON.stringify(report)
  );
}

const detect = (code: number): string => `node detect.mjs ${code} ${REPORT}`;

async function judge(
  options: Readonly<Record<string, unknown>>,
  outputs: Readonly<Record<string, unknown>> = {}
): Promise<Outcome> {
  const loaded: unknown = await import(pathToFileURL(GATE).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error('detector.mjs has no default export to run.');
  }
  const context = {
    root,
    phase: {id: 'verify', outputs: {}},
    exec: (command: string, execOptions?: ExecOptions) =>
      execCommand(root, command, execOptions),
    outputs: () => outputs,
    approvals: () => [],
    wrote: (file: string) => {
      wrote.push(file);
    },
  };
  const returned: unknown = await (
    gate as (context: unknown, gate: unknown) => unknown
  )(context, {type: 'custom', name: 'detector', id: 'detector', options});
  return outcomeSchema.parse(returned);
}

const judgeWith = (
  code: number,
  more: Readonly<Record<string, unknown>> = {}
): Promise<Outcome> => judge({command: detect(code), report: REPORT, ...more});

const ran = (): boolean => fs.existsSync(path.join(root, MARKER));

describe('detector: passing and failing on what the report lists', () => {
  it('passes when the detector exits 0 and its report lists nothing, naming the detector', async () => {
    // Arrange
    detectorWrites(sarif(run([])));

    // Act
    const outcome = await judgeWith(0);

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toContain('ui-detector');
    expect(outcome.findings).toBe(undefined);
  });

  it('fails on a finding, naming its rule, file and line', async () => {
    // Arrange
    detectorWrites(sarif(run([found('side-tab', 'src/a.css', 3)])));

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).not.toBe(false);
    expect(outcome.message).toContain('src/a.css:3: [side-tab] side-tab here');
  });

  it('fails on findings even when the detector exits 0', async () => {
    // Arrange
    detectorWrites(sarif(run([found('side-tab', 'src/a.css', 3)])));

    // Act
    const outcome = await judgeWith(0);

    // Assert
    expect(outcome.pass).toBe(false);
  });

  it('hands every finding over with its rule, file, line and text', async () => {
    // Arrange
    detectorWrites(
      sarif(
        run([
          found('side-tab', 'src/a.css', 3),
          found('gradient-text', 'src/b.css', 9),
        ])
      )
    );

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.findings).toEqual([
      {rule: 'side-tab', file: 'src/a.css', line: 3, text: 'side-tab here'},
      {
        rule: 'gradient-text',
        file: 'src/b.css',
        line: 9,
        text: 'gradient-text here',
      },
    ]);
  });

  it('names the first 50 of 120 findings and says there are 120', async () => {
    // Arrange
    const many = Array.from({length: 120}, (_, index) =>
      found('side-tab', `src/f${index}.css`, 1)
    );
    detectorWrites(sarif(run(many)));

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.message).toContain('120 finding(s)');
    expect(outcome.message).toContain('src/f49.css:1:');
    expect(outcome.message).not.toContain('src/f50.css:1:');
    expect(outcome.findings?.length).toBe(120);
  });

  it('hands over exactly 2,000 findings', async () => {
    // Arrange
    const many = Array.from({length: 2000}, (_, index) =>
      found('side-tab', `src/f${index}.css`, 1)
    );
    detectorWrites(sarif(run(many)));

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.findings?.length).toBe(2000);
  });

  it('fails on 2,001 findings and hands none over', async () => {
    // Arrange
    const many = Array.from({length: 2001}, (_, index) =>
      found('side-tab', `src/f${index}.css`, 1)
    );
    detectorWrites(sarif(run(many)));

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('2001 finding(s)');
    expect(outcome.findings).toBe(undefined);
  });

  it('counts the results of every run in the report', async () => {
    // Arrange
    detectorWrites(
      sarif(
        run([found('side-tab', 'src/a.css', 3)]),
        run([found('gradient-text', 'src/b.css', 9)])
      )
    );

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.findings?.map(finding => finding.rule)).toEqual([
      'side-tab',
      'gradient-text',
    ]);
  });
});

describe('detector: which results count', () => {
  const MIXED = [
    found('an-error', 'src/a.css', 1, {level: 'error'}),
    found('a-warning', 'src/a.css', 2, {level: 'warning'}),
    found('a-note', 'src/a.css', 3, {level: 'note'}),
    found('a-none', 'src/a.css', 4, {level: 'none'}),
  ];

  it.each([
    [undefined, ['an-error', 'a-warning']],
    ['warning', ['an-error', 'a-warning']],
    ['error', ['an-error']],
    ['note', ['an-error', 'a-warning', 'a-note']],
  ])('with level %s counts %j', async (level, expected) => {
    // Arrange
    detectorWrites(sarif(run(MIXED)));

    // Act
    const outcome = await judgeWith(2, level === undefined ? {} : {level});

    // Assert
    expect(outcome.findings?.map(finding => finding.rule)).toEqual(expected);
  });

  it('refuses a level it does not know, for a person to fix, and runs nothing', async () => {
    // Arrange
    detectorWrites(sarif(run(MIXED)));

    // Act
    const outcome = await judgeWith(2, {level: 'loud'});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('Stop and tell the user');
    expect(ran()).toBe(false);
  });

  it('gives a result with no level its rule’s default, found by index or by id', async () => {
    // Arrange
    const rules = [
      {id: 'quiet', defaultConfiguration: {level: 'note'}},
      {id: 'loud', defaultConfiguration: {level: 'error'}},
    ];
    detectorWrites(
      sarif(
        run(
          [
            {
              ruleIndex: 0,
              message: {text: 'by index'},
              locations: at('a.css', 1),
            },
            {ruleId: 'loud', message: {text: 'by id'}, locations: at('b.css')},
          ],
          {tool: {driver: {name: 'ui-detector', rules}}}
        )
      )
    );

    // Act
    const outcome = await judgeWith(2, {level: 'error'});

    // Assert
    expect(outcome.findings).toEqual([
      {rule: 'loud', file: 'b.css', text: 'by id'},
    ]);
  });

  it('gives a result with no level and no rule default the level warning', async () => {
    // Arrange
    detectorWrites(sarif(run([found('plain', 'src/a.css', 1)])));

    // Act
    const asWarning = await judgeWith(2, {level: 'warning'});
    const asError = await judgeWith(2, {level: 'error'});

    // Assert
    expect(asWarning.findings?.length).toBe(1);
    expect(asError.findings).toBe(undefined);
  });

  it('does not count a suppressed result', async () => {
    // Arrange
    detectorWrites(
      sarif(
        run([
          found('accepted', 'a.css', 1, {suppressions: [{kind: 'inSource'}]}),
          found('accepted-too', 'a.css', 2, {
            suppressions: [{kind: 'external', status: 'accepted'}],
          }),
        ])
      )
    );

    // Act
    const outcome = await judgeWith(0);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('counts a result whose suppression is under review, rejected or empty', async () => {
    // Arrange
    detectorWrites(
      sarif(
        run([
          found('reviewing', 'a.css', 1, {
            suppressions: [{kind: 'external', status: 'underReview'}],
          }),
          found('rejected', 'a.css', 2, {
            suppressions: [{kind: 'external', status: 'rejected'}],
          }),
          found('empty', 'a.css', 3, {suppressions: []}),
        ])
      )
    );

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.findings?.map(finding => finding.rule)).toEqual([
      'reviewing',
      'rejected',
      'empty',
    ]);
  });

  it.each(['pass', 'open', 'informational', 'notApplicable', 'review'])(
    'does not count a result of kind %s',
    async kind => {
      // Arrange
      detectorWrites(sarif(run([found('checked', 'a.css', 1, {kind})])));

      // Act
      const outcome = await judgeWith(0);

      // Assert
      expect(outcome.pass).toBe(true);
    }
  );

  it('counts a result of kind fail', async () => {
    // Arrange
    detectorWrites(sarif(run([found('checked', 'a.css', 1, {kind: 'fail'})])));

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.findings?.length).toBe(1);
  });
});

describe('detector: what a finding says', () => {
  it('reports a file: address inside the repository as a path from its root', async () => {
    // Arrange
    const absolute = pathToFileURL(path.join(root, 'src', 'deep', 'a.css'));
    detectorWrites(sarif(run([found('side-tab', absolute.href, 3)])));

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.findings?.[0]?.file).toBe('src/deep/a.css');
  });

  it('reports a relative path with forward slashes, without a leading ./', async () => {
    // Arrange
    detectorWrites(
      sarif(
        run([
          found('side-tab', './src/a.css', 3),
          found('side-tab', 'src\\b.css', 4),
        ])
      )
    );

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.findings?.map(finding => finding.file)).toEqual([
      'src/a.css',
      'src/b.css',
    ]);
  });

  it('reports the detector’s name as the file of a result that names none', async () => {
    // Arrange
    detectorWrites(
      sarif(run([{ruleId: 'whole-site', message: {text: 'no landmark'}}]))
    );

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.findings).toEqual([
      {rule: 'whole-site', file: 'ui-detector', text: 'no landmark'},
    ]);
  });

  it('leaves out a start line that is not a positive whole number', async () => {
    // Arrange
    detectorWrites(
      sarif(
        run([
          found('zero', 'a.css', 0),
          found('fraction', 'a.css', 1.5),
          found('negative', 'a.css', -2),
        ])
      )
    );

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.findings?.map(finding => finding.line)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('cuts a rule id, a file and a message to 500 characters, and puts the message on one line', async () => {
    // Arrange
    const long = 'x'.repeat(600);
    detectorWrites(
      sarif(
        run([
          {
            ruleId: long,
            message: {text: `first\n  second ${long}`},
            locations: at(`src/${long}.css`, 1),
          },
        ])
      )
    );

    // Act
    const outcome = await judgeWith(2);

    // Assert
    const finding = outcome.findings?.[0];
    expect(finding?.rule.length).toBe(500);
    expect(finding?.file.length).toBe(500);
    expect(finding?.text.length).toBe(500);
    expect(finding?.text.startsWith('first second x')).toBe(true);
  });
});

describe('detector: could not scan', () => {
  it('is not judged when the command cannot be started, saying the detector is not installed', async () => {
    // Arrange: nothing to arrange; the program does not exist.

    // Act
    const outcome = await judge({
      command: 'lilcaddie-no-such-detector-program --sarif',
      report: REPORT,
    });

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('not installed, or not on the PATH');
    expect(outcome.findings).toBe(undefined);
  });

  it('fails when the detector does not finish within the time limit', async () => {
    // Arrange
    const options = {command: sleepFor(30), report: REPORT, timeoutMs: 500};

    // Act
    const outcome = await judge(options);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('did not finish in time');
    expect(outcome.findings).toBe(undefined);
  });

  it('is not judged when the detector writes no report, giving its exit code', async () => {
    // Arrange: no source report, so the stand-in writes none.

    // Act
    const outcome = await judgeWith(3);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('did not write reports/ui.sarif');
    expect(outcome.message).toContain('exit 3');
    expect(outcome.findings).toBe(undefined);
  });

  it('is not judged when the detector exits 0 and writes no report', async () => {
    // Arrange: no source report.

    // Act
    const outcome = await judgeWith(0);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(false);
  });

  it.each([
    ['text that is not JSON', 'not json at all'],
    ['a JSON array', '[]'],
    ['another version', JSON.stringify({version: '2.0.0', runs: []})],
    ['no runs', JSON.stringify({version: '2.1.0'})],
    ['runs that is not a list', JSON.stringify({version: '2.1.0', runs: {}})],
    [
      'a run that is not an object',
      JSON.stringify({version: '2.1.0', runs: [7]}),
    ],
    [
      'results that is not a list',
      JSON.stringify({version: '2.1.0', runs: [{results: 'none'}]}),
    ],
    [
      'a result that is not an object',
      JSON.stringify({version: '2.1.0', runs: [{results: [7]}]}),
    ],
  ])('is not judged when the report is %s', async (_what, text) => {
    // Arrange
    detectorWrites(text);

    // Act
    const outcome = await judgeWith(0);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('not a SARIF 2.1.0 report');
    expect(outcome.findings).toBe(undefined);
  });

  it('reads a report that starts with a byte-order mark', async () => {
    // Arrange
    detectorWrites(`﻿${JSON.stringify(sarif(run([])))}`);

    // Act
    const outcome = await judgeWith(0);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('reads a run that has no results', async () => {
    // Arrange
    detectorWrites(sarif({tool: {driver: {name: 'ui-detector'}}}));

    // Act
    const outcome = await judgeWith(0);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('is not judged when the report is larger than 20 MB', async () => {
    // Arrange
    const padded = `${JSON.stringify(sarif(run([])))}${' '.repeat(TWENTY_MB)}`;
    detectorWrites(padded);

    // Act
    const outcome = await judgeWith(0);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('too large');
  });

  it('is not judged when the detector exits non-zero and the report lists nothing that counts', async () => {
    // Arrange
    detectorWrites(sarif(run([found('a-note', 'a.css', 1, {level: 'note'})])));

    // Act
    const outcome = await judgeWith(1);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('exited 1');
    expect(outcome.findings).toBe(undefined);
  });

  it('says, when the detector exits non-zero with results only below the level, that the level can be lowered and failedExit is not the place', async () => {
    // Arrange
    detectorWrites(sarif(run([found('a-note', 'a.css', 1, {level: 'note'})])));

    // Act
    const outcome = await judgeWith(2, {level: 'error'});

    // Assert
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('1 result(s), all below level error');
    expect(outcome.message).toContain('lower the gate');
    expect(outcome.message).toContain('Do not list this code under failedExit');
  });

  it('says, when the detector exits non-zero and the report lists no result at all, that the code may be listed under failedExit', async () => {
    // Arrange
    detectorWrites(sarif(run([])));

    // Act
    const outcome = await judgeWith(3);

    // Assert
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('list it under failedExit');
  });

  it('is not judged on an exit code the loop file lists as could-not-scan, whatever the report lists', async () => {
    // Arrange
    detectorWrites(sarif(run([found('side-tab', 'src/a.css', 3)])));

    // Act
    const outcome = await judgeWith(1, {failedExit: [1]});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('could not scan');
    expect(outcome.findings).toBe(undefined);
  });

  it('judges findings on an exit code the loop file does not list', async () => {
    // Arrange
    detectorWrites(sarif(run([found('side-tab', 'src/a.css', 3)])));

    // Act
    const outcome = await judgeWith(2, {failedExit: [1]});

    // Assert
    expect(outcome.evaluated).not.toBe(false);
    expect(outcome.findings?.length).toBe(1);
  });

  it('is not judged when the report says a run did not succeed', async () => {
    // Arrange
    detectorWrites(
      sarif(
        run([found('side-tab', 'src/a.css', 3)], {
          invocations: [{executionSuccessful: false}],
        })
      )
    );

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('did not succeed');
    expect(outcome.findings).toBe(undefined);
  });

  it('removes a report left by an earlier run before starting the detector', async () => {
    // Arrange: an old report with a finding, and a detector that now writes none.
    writeFixture(
      root,
      REPORT,
      JSON.stringify(sarif(run([found('old', 'src/old.css', 1)])))
    );

    // Act
    const outcome = await judgeWith(0);

    // Assert
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('did not write reports/ui.sarif');
    expect(fs.existsSync(path.join(root, REPORT))).toBe(false);
    expect(wrote).toContain(REPORT);
  });

  it('removes an empty file at the report path', async () => {
    // Arrange
    writeFixture(root, REPORT, '');
    detectorWrites(sarif(run([])));

    // Act
    const outcome = await judgeWith(0);

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('refuses, without deleting or running, when the report path holds a file that is not a report', async () => {
    // Arrange
    writeFixture(root, REPORT, 'notes a person keeps\n');
    detectorWrites(sarif(run([])));

    // Act
    const outcome = await judgeWith(0);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('is not a SARIF report');
    expect(outcome.message).toContain('Stop and tell the user');
    expect(fs.readFileSync(path.join(root, REPORT), 'utf8')).toBe(
      'notes a person keeps\n'
    );
    expect(ran()).toBe(false);
  });
});

describe('detector: what the loop file says', () => {
  it.each([
    ['no command', {report: REPORT}, 'names no command'],
    ['an empty command', {command: '  ', report: REPORT}, 'names no command'],
    ['no report', {command: detect(0)}, 'names no report'],
    [
      'a report outside the repository',
      {command: detect(0), report: '../outside.sarif'},
      'not a file inside the repository',
    ],
    [
      'a time limit that is not a positive number',
      {command: detect(0), report: REPORT, timeoutMs: -5},
      'timeoutMs',
    ],
    [
      'could-not-scan codes that are not a list of whole numbers',
      {command: detect(0), report: REPORT, failedExit: ['one']},
      'failedExit',
    ],
  ])(
    'refuses %s for a person to fix, and runs nothing',
    async (_what, options, said) => {
      // Arrange
      detectorWrites(sarif(run([])));

      // Act
      const outcome = await judge(options);

      // Assert
      expect(outcome.pass).toBe(false);
      expect(outcome.message).toContain(said);
      expect(outcome.message).toContain('Stop and tell the user');
      expect(ran()).toBe(false);
    }
  );

  it('gives the detector 20 minutes when the loop file sets no time limit', async () => {
    // Arrange
    detectorWrites(sarif(run([])));

    // Act
    const outcome = await judgeWith(0);

    // Assert
    expect(outcome.evidence?.['timeoutMs']).toBe(20 * 60 * 1000);
  });

  it('records the command, the exit code, the findings counted and the results below the level', async () => {
    // Arrange
    detectorWrites(
      sarif(
        run([
          found('side-tab', 'src/a.css', 3),
          found('a-note', 'src/a.css', 4, {level: 'note'}),
          found('another-note', 'src/a.css', 5, {level: 'note'}),
        ])
      )
    );

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.evidence).toMatchObject({
      command: detect(2),
      code: 2,
      report: REPORT,
      level: 'warning',
      findings: 1,
      below: 2,
    });
  });

  it('does not apply, and runs nothing, when the loop file ties it to an output that says otherwise', async () => {
    // Arrange
    detectorWrites(sarif(run([found('side-tab', 'src/a.css', 3)])));
    const options = {
      command: detect(2),
      report: REPORT,
      onlyIf: {key: 'has_ui', equals: true},
    };

    // Act
    const outcome = await judge(options, {has_ui: false});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(ran()).toBe(false);
  });
});

describe('detector: text and rules that come from outside', () => {
  const ESCAPE = String.fromCharCode(27);
  const NUL = String.fromCharCode(0);

  it('takes control characters out of a rule id, a file and a message', async () => {
    // Arrange
    detectorWrites(
      sarif(
        run([
          {
            ruleId: `side${ESCAPE}[31m-tab`,
            message: {text: `bad${NUL}border${ESCAPE}[0m here`},
            locations: at(`src/a${ESCAPE}[2J.css`, 3),
          },
        ])
      )
    );

    // Act
    const outcome = await judgeWith(2);

    // Assert
    expect(outcome.findings).toEqual([
      {
        rule: 'side [31m-tab',
        file: 'src/a [2J.css',
        line: 3,
        text: 'bad border [0m here',
      },
    ]);
    expect(outcome.message.includes(ESCAPE)).toBe(false);
    expect(outcome.message.includes(NUL)).toBe(false);
  });

  it('finds a rule by its place in the report’s own list, past an entry that is not a rule', async () => {
    // Arrange
    const rules = [7, {id: 'loud', defaultConfiguration: {level: 'error'}}];
    detectorWrites(
      sarif(
        run(
          [{ruleIndex: 1, message: {text: 'second'}, locations: at('a.css')}],
          {tool: {driver: {name: 'ui-detector', rules}}}
        )
      )
    );

    // Act
    const outcome = await judgeWith(2, {level: 'error'});

    // Assert
    expect(outcome.findings).toEqual([
      {rule: 'loud', file: 'a.css', text: 'second'},
    ]);
  });

  it('takes the first of two rules with one id', async () => {
    // Arrange
    const rules = [
      {id: 'twice', defaultConfiguration: {level: 'error'}},
      {id: 'twice', defaultConfiguration: {level: 'note'}},
    ];
    detectorWrites(
      sarif(
        run(
          [{ruleId: 'twice', message: {text: 'named'}, locations: at('a.css')}],
          {tool: {driver: {name: 'ui-detector', rules}}}
        )
      )
    );

    // Act
    const outcome = await judgeWith(2, {level: 'error'});

    // Assert
    expect(outcome.findings?.length).toBe(1);
  });

  it('does not take a rule from an index outside the list', async () => {
    // Arrange
    const rules = [{id: 'loud', defaultConfiguration: {level: 'error'}}];
    detectorWrites(
      sarif(
        run(
          [
            {ruleIndex: -1, message: {text: 'before'}, locations: at('a.css')},
            {ruleIndex: 1, message: {text: 'after'}, locations: at('a.css')},
          ],
          {tool: {driver: {name: 'ui-detector', rules}}}
        )
      )
    );

    // Act
    const outcome = await judgeWith(2, {level: 'error'});

    // Assert: neither result has a rule, so each is a warning and none counts as an error.
    expect(outcome.findings).toBe(undefined);
    expect(outcome.evidence?.['below']).toBe(2);
  });

  it('is not judged when the report holds no run at all', async () => {
    // Arrange
    detectorWrites(sarif());

    // Act
    const outcome = await judgeWith(0);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('lists no run');
  });

  it('refuses a level that is not text, for a person to fix, and runs nothing', async () => {
    // Arrange
    detectorWrites(sarif(run([])));

    // Act
    const outcome = await judgeWith(0, {level: ['error']});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('Stop and tell the user');
    expect(ran()).toBe(false);
  });
});
