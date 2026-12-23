import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {writeFixture} from '@lilcaddie/testing';

const GATES = fileURLToPath(new URL('../flows/shared/gates/', import.meta.url));
const FOLDER = 'docs/features/csv-export';
const REASON = 'fetch failed';

const outcomeSchema = z.object({
  pass: z.boolean(),
  message: z.string(),
  evaluated: z.boolean().optional(),
});
type Outcome = z.infer<typeof outcomeSchema>;

interface Answer {
  readonly code: number;
  readonly timedOut: boolean;
  readonly output: string;
  readonly ran?: false;
}
type Exec = (command: string) => Answer;

/** What a command answers that the person's machine never ran. Its exit code is made up. */
const neverRan = (code: number): Answer => ({
  code,
  timedOut: false,
  ran: false,
  output: `[could not run on the host: ${REASON}]`,
});
const ran = (output = '', code = 0): Answer => ({
  code,
  timedOut: false,
  output,
});

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-never-ran-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

async function judge(
  name: string,
  options: Readonly<Record<string, unknown>>,
  exec: Exec
): Promise<Outcome> {
  const loaded: unknown = await import(
    pathToFileURL(path.join(GATES, `${name}.mjs`)).href
  );
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error(`${name}.mjs has no default export to run.`);
  }
  const context = {
    root,
    exec: (command: string) => Promise.resolve(exec(command)),
    outputs: () => ({slug: 'csv-export', has_ui: true}),
    changes: () => ['src/export.ts'],
    memories: () => [],
    artifact: () => null,
    wrote: () => undefined,
  };
  const returned: unknown = await (
    gate as (context: unknown, gate: unknown) => unknown
  )(context, {type: 'custom', name, id: name, options});
  return outcomeSchema.parse(returned);
}

const kept = (file: string): boolean =>
  fs.existsSync(path.join(root, FOLDER, file));

/** The made-up exit codes a gate could take for a result. */
const CODES = [0, 1];

const NOT_JUDGED = {pass: false, evaluated: false};

const TEACHER = {command: 'teacher {prompt}', judge: 'judge {prompt}'};
const STUDENT = {command: 'student {prompt}', judge: 'judge {prompt}'};
const answering: Exec = command =>
  ran(command.startsWith('judge') ? 'SCORE: 9' : 'an answer');

/** Three tasks, each scored by a command or by a judge. */
function writeBench(scored: 'check' | 'rubric'): void {
  writeFixture(root, 'prompt.md', 'Be good.');
  writeFixture(root, `${FOLDER}/bench.json`, {
    target: 'prompt.md',
    tasks: ['a', 'b', 'c'].map(id => ({
      id,
      prompt: `do ${id}`,
      ...(scored === 'check'
        ? {check: 'check {answer}'}
        : {rubric: 'It is right.'}),
    })),
  });
}

const TUNE = {lilcaddie: 'lilcaddie', agent: 'agent'};
const CASES = ['r_aaaaaaaa1', 'r_aaaaaaaa2', 'r_aaaaaaaa3'];
const replayed = (failedEvaluations: number): Answer =>
  ran(
    JSON.stringify({
      schema: 'lilcaddie.tune-replay/1',
      status: 'completed',
      completed: true,
      rounds: 1,
      evaluations: 1,
      failedEvaluations,
      score: 1 / (1 + failedEvaluations),
      tokens: null,
      gates: [],
      candidate: {
        digest: 'd',
        changes: [{path: 'loops/work.json', added: 1, removed: 1}],
      },
      definitions: 'defs',
      agentFailed: null,
    })
  );

function writeTune(): void {
  for (const id of CASES) {
    writeFixture(root, `.lilcaddie/cases/${id}.json`, {
      format: 'lilcaddie.case/1',
      loop: 'work',
      goal: 'Try it.',
      commit: 'a',
    });
  }
  writeFixture(root, `${FOLDER}/tune.json`, {
    cases: CASES.map((id, index) => ({case: id, holdout: index === 2})),
  });
}

describe('a visual check that never ran', () => {
  it.each(CODES)(
    'is not judged, whatever it is said to exit with: %i',
    async code => {
      // Arrange
      const options = {command: 'node look.mjs', min: 0};

      // Act
      const outcome = await judge('visual-check', options, () =>
        neverRan(code)
      );

      // Assert
      expect(outcome).toMatchObject(NOT_JUDGED);
      expect(outcome.message).toContain(REASON);
    }
  );

  it('passes where it ran and nothing more is asked of it', async () => {
    // Arrange
    const options = {command: 'node look.mjs', min: 0};

    // Act
    const outcome = await judge('visual-check', options, () => ran());

    // Assert
    expect(outcome.pass).toBe(true);
  });
});

describe('repeats of the tests that never ran', () => {
  it.each(CODES)(
    'are not judged steady, and no flaky test is recorded: %i',
    async code => {
      // Arrange
      const options = {command: 'node test.mjs'};

      // Act
      const outcome = await judge('tests-repeat', options, () =>
        neverRan(code)
      );

      // Assert
      expect(outcome).toMatchObject(NOT_JUDGED);
      expect(outcome.message).toContain(REASON);
      expect(kept('proof/flaky.json')).toBe(false);
    }
  );

  it('are not taken for the flaky test that is looked for, though the first of them ran', async () => {
    // Arrange
    const options = {command: 'node test.mjs', expect: 'find'};
    let asked = 0;

    // Act
    const outcome = await judge('tests-repeat', options, () => {
      asked += 1;
      return asked === 1 ? ran() : neverRan(1);
    });

    // Assert
    expect(outcome).toMatchObject(NOT_JUDGED);
    expect(kept('proof/flaky.json')).toBe(false);
  });
});

describe('a benchmark whose command never ran', () => {
  beforeEach(() => {
    writeBench('check');
  });

  it.each([
    ['the model', 'teacher', 0],
    ['the model', 'teacher', 1],
    ['the check of one task', 'check', 0],
    ['the check of one task', 'check', 1],
  ])('sets no bar: %s (%s, exit %i)', async (_what, program, code) => {
    // Arrange
    const exec: Exec = command =>
      command.startsWith(program) && command.includes('a.')
        ? neverRan(code)
        : answering(command);

    // Act
    const outcome = await judge('bench-baseline', TEACHER, exec);

    // Assert
    expect(outcome).toMatchObject(NOT_JUDGED);
    expect(outcome.message).toContain(REASON);
    expect(kept('proof/baseline.json')).toBe(false);
  });

  it.each([
    ['the model', 'student', 0],
    ['the model', 'student', 1],
    ['the check of one task', 'check', 0],
    ['the check of one task', 'check', 1],
  ])('meets none: %s (%s, exit %i)', async (_what, program, code) => {
    // Arrange
    const bar = await judge('bench-baseline', TEACHER, answering);
    const exec: Exec = command =>
      command.startsWith(program) && command.includes('a.')
        ? neverRan(code)
        : answering(command);

    // Act
    const outcome = await judge('bench-met', STUDENT, exec);

    // Assert
    expect(bar.pass).toBe(true);
    expect(outcome).toMatchObject(NOT_JUDGED);
    expect(outcome.message).toContain(REASON);
  });
});

describe('a tuning whose replay never ran', () => {
  beforeEach(() => {
    writeTune();
  });

  it.each(CODES)('has no baseline: exit %i', async code => {
    // Act
    const outcome = await judge('tune-baseline', TUNE, () => neverRan(code));

    // Assert
    expect(outcome).toMatchObject(NOT_JUDGED);
    expect(outcome.message).toContain(REASON);
    expect(kept('proof/baseline.json')).toBe(false);
  });

  it.each(CODES)('has not won: exit %i', async code => {
    // Arrange
    const baseline = await judge('tune-baseline', TUNE, () => replayed(1));
    writeFixture(root, `${FOLDER}/candidate/loops/work.json`, '{}');

    // Act
    const outcome = await judge('tune-won', TUNE, () => neverRan(code));

    // Assert
    expect(baseline.pass).toBe(true);
    expect(outcome).toMatchObject(NOT_JUDGED);
    expect(outcome.message).toContain(REASON);
  });
});

describe('a branch of which git was never asked', () => {
  const synced: Exec = command => {
    if (command.startsWith('gh')) {
      return ran(
        JSON.stringify({
          number: 7,
          url: 'https://github.com/acme/web/pull/7',
          state: 'OPEN',
          baseRefName: 'main',
          headRefOid: 'abc123',
        })
      );
    }
    return command.includes('MERGE_HEAD') ? ran('', 1) : ran();
  };

  it.each(
    ['git status', 'git rev-parse', 'git fetch', 'git merge-base'].flatMap(
      asked => CODES.map(code => [asked, code] as const)
    )
  )('is not judged: `%s` never ran, exit %i', async (asked, code) => {
    // Arrange
    const exec: Exec = command =>
      command.startsWith(asked) ? neverRan(code) : synced(command);

    // Act
    const outcome = await judge('pr-synced', {}, exec);

    // Assert
    expect(outcome).toMatchObject(NOT_JUDGED);
    expect(outcome.message).toContain(REASON);
  });

  it('passes where git was asked and holds the base', async () => {
    // Act
    const outcome = await judge('pr-synced', {}, synced);

    // Assert
    expect(outcome.pass).toBe(true);
  });
});

/** The original is `src/export.ts`; the faster text is written beside it. */
const FASTER = 'src/export.fast.ts';

function writePerf(): void {
  writeFixture(root, 'src/export.ts', 'export const rows = 1;\n');
  writeFixture(root, FASTER, 'export const rows = 2;\n');
  writeFixture(root, `${FOLDER}/perf.json`, {
    target: 'src/export.ts',
    candidate: FASTER,
    verify: 'verify {impl}',
    bench: 'bench {impl}',
  });
}

const RECORDING = {record: true, minBenchMs: 0};
const agreeing: Exec = () => ran('CASES: 500');

async function writePerfWithOriginal(): Promise<void> {
  writePerf();
  const recorded = await judge('perf-verified', RECORDING, agreeing);
  expect(recorded.message).toContain('agrees with the reference');
}

const PULL_REQUEST = JSON.stringify({
  number: 7,
  url: 'https://github.com/acme/web/pull/7',
  state: 'OPEN',
  baseRefName: 'main',
});
const hosted: Exec = command => {
  if (command.startsWith('gh pr view')) return ran(PULL_REQUEST);
  if (command.startsWith('gh pr checks')) {
    return ran(JSON.stringify([{name: 'build', bucket: 'pending'}]));
  }
  return command.includes('MERGE_HEAD') ? ran('', 1) : ran();
};

/** Sixteen files that are not here: one more than the gate names in one git command. */
const SIXTEEN_CITED = Array.from(
  {length: 16},
  (_, index) => `\`src/gone${index}.ts:2\``
).join(' ');

/** One place where a shipped gate runs a command. */
interface Site {
  readonly gate: string;
  /** Which of the gate's commands this is. */
  readonly what: string;
  readonly options: Readonly<Record<string, unknown>>;
  readonly write?: () => void | Promise<void>;
  /** What every other command of the gate answers. */
  readonly others?: Exec;
  /** Whether a command, the `nth` the gate gives, is the one meant. */
  readonly is: (command: string, nth: number) => boolean;
  /** What the gate says where the program of that command is really not there. */
  readonly missing?: string;
}

const first = (_command: string, nth: number): boolean => nth === 1;
const second = (_command: string, nth: number): boolean => nth === 2;
const starting = (start: string) => (command: string) =>
  command.startsWith(start);

const NO_GH = '`gh` is not installed, or not on the PATH';
const LOOP_FILE = 'A person must correct it in the loop file';
const NOT_STARTED = 'could not start (exit 127)';

const writeSource = (): void => {
  writeFixture(root, 'src/export.ts', 'export const rows = 1;\n');
};
const writeSurvey = (): void => {
  writeFixture(root, `${FOLDER}/survey.md`, '# Survey\n');
};
const writeReview = (text: string) => (): void => {
  writeFixture(root, `${FOLDER}/review.md`, text);
};

const TWO_SCANNERS = [
  {name: 'first', command: 'scan-one .'},
  {name: 'second', command: 'scan-two .'},
];
const TWO_TOOLS = [
  {name: 'jscpd', command: 'jscpd .'},
  {name: 'knip', command: 'knip .'},
];
const reporting: Exec = command =>
  ran(command.startsWith('jscpd') ? '{"duplicates": []}' : '');

function benchSites(
  gate: 'bench-baseline' | 'bench-met',
  model: 'teacher' | 'student'
): Site[] {
  const site = (
    what: string,
    program: string,
    scored: 'check' | 'rubric',
    missing: string
  ): Site => ({
    gate,
    what,
    options: gate === 'bench-met' ? STUDENT : TEACHER,
    write: async () => {
      writeBench(scored);
      if (gate === 'bench-baseline') return;
      const bar = await judge('bench-baseline', TEACHER, answering);
      expect(bar.pass).toBe(true);
    },
    others: answering,
    is: command => command.startsWith(program) && command.includes('a.'),
    missing,
  });
  return [
    site('the model, for one task', model, 'check', LOOP_FILE),
    site('the check of one task', 'check', 'check', NOT_STARTED),
    site('the judge of one task', 'judge', 'rubric', LOOP_FILE),
  ];
}

const SITES: readonly Site[] = [
  {
    gate: 'accessibility-check',
    what: 'the tool',
    options: {command: 'axe .'},
    is: first,
    missing: 'The accessibility tool is not installed, or not on the PATH',
  },
  ...['mode ran', 'mode clean'].flatMap((mode): Site[] => [
    {
      gate: 'security-scan',
      what: `the first scanner, ${mode}`,
      options: {mode: mode.slice(5), tools: TWO_SCANNERS},
      is: first,
      missing: 'first is not installed, or not on the PATH',
    },
    {
      gate: 'security-scan',
      what: `the second scanner, ${mode}`,
      options: {mode: mode.slice(5), tools: TWO_SCANNERS},
      is: second,
      missing: 'second is not installed, or not on the PATH',
    },
  ]),
  {
    gate: 'detector',
    what: 'the detector',
    options: {command: 'detect .', report: 'reports/found.sarif'},
    is: first,
    missing: 'The detector is not installed, or not on the PATH',
  },
  {
    gate: 'citations-resolve',
    what: 'git, for the files there are',
    options: {doc: 'review'},
    write: writeReview('See `src/gone.ts:2`.\n'),
    is: command => command.includes(' ls-files '),
    missing: 'git could not be run',
  },
  {
    gate: 'citations-resolve',
    what: 'git, for the second fifteen files',
    options: {doc: 'review'},
    write: writeReview(`See ${SIXTEEN_CITED}.\n`),
    is: command => command.includes(' ls-files ') && command.includes('gone15'),
    missing: 'git could not be run',
  },
  {
    gate: 'citations-resolve',
    what: 'git, for the files there were',
    options: {doc: 'review'},
    write: writeReview('See `src/gone.ts:2`.\n'),
    is: command => command.includes(' log '),
    missing: 'git could not be run',
  },
  {
    gate: 'slop-score',
    what: 'git, for the new files',
    options: {},
    write: writeSource,
    is: starting('git ls-files'),
    missing: 'This gate needs git on the PATH',
  },
  {
    gate: 'slop-score',
    what: 'git, for the lines of one file',
    options: {},
    write: writeSource,
    is: starting('git diff'),
    missing: 'git could not say what changed in src/export.ts',
  },
  {
    gate: 'slop-score',
    what: 'its first tool',
    options: {tools: TWO_TOOLS.slice(0, 1)},
    write: writeSource,
    is: starting('jscpd'),
    missing: 'jscpd is not installed, or not on the PATH',
  },
  {
    gate: 'slop-score',
    what: 'its second tool',
    options: {tools: TWO_TOOLS},
    write: writeSource,
    others: reporting,
    is: starting('knip'),
    missing: 'knip is not installed, or not on the PATH',
  },
  ...['pr-ready', 'pr-synced', 'pr-threads'].map((gate): Site => ({
    gate,
    what: 'gh, for the pull request',
    options: {},
    write: writeSurvey,
    others: hosted,
    is: starting('gh pr view'),
    missing: NO_GH,
  })),
  {
    gate: 'pr-ready',
    what: 'gh, for the checks',
    options: {},
    others: hosted,
    is: starting('gh pr checks'),
    missing: NO_GH,
  },
  {
    gate: 'pr-ready',
    what: 'gh, for the checks once more',
    options: {waitMinutes: 1, intervalMs: 1},
    others: hosted,
    is: (command, nth) => command.startsWith('gh pr checks') && nth === 3,
    missing: NO_GH,
  },
  {
    gate: 'pr-threads',
    what: 'gh, for the threads',
    options: {},
    write: writeSurvey,
    others: hosted,
    is: starting('gh api graphql'),
    missing: NO_GH,
  },
  ...['status', 'rev-parse', 'fetch', 'merge-base'].map((asked): Site => ({
    gate: 'pr-synced',
    what: `git ${asked}`,
    options: {},
    others: hosted,
    is: starting(`git ${asked}`),
  })),
  {
    gate: 'perf-verified',
    what: 'the check of the original',
    options: RECORDING,
    write: writePerf,
    others: agreeing,
    is: starting('verify src/export.ts'),
    missing: NOT_STARTED,
  },
  {
    gate: 'perf-verified',
    what: 'the check of the candidate',
    options: {impl: ['target', 'candidate']},
    write: writePerfWithOriginal,
    others: agreeing,
    is: starting(`verify ${FASTER}`),
    missing: NOT_STARTED,
  },
  {
    gate: 'perf-verified',
    what: 'the timed run of the original',
    options: RECORDING,
    write: writePerf,
    others: agreeing,
    is: starting('bench '),
  },
  {
    gate: 'perf-won',
    what: 'the timed run of the original',
    options: {pairs: 2},
    write: writePerfWithOriginal,
    is: starting('bench src/export.ts'),
    missing: NOT_STARTED,
  },
  {
    gate: 'perf-won',
    what: 'the timed run of the candidate',
    options: {pairs: 2},
    write: writePerfWithOriginal,
    is: starting(`bench ${FASTER}`),
    missing: NOT_STARTED,
  },
  {
    gate: 'perf-won',
    what: 'a timed run of the second trial',
    options: {pairs: 2},
    write: writePerfWithOriginal,
    is: (_command, nth) => nth === 4,
    missing: NOT_STARTED,
  },
  ...benchSites('bench-baseline', 'teacher'),
  ...benchSites('bench-met', 'student'),
  {
    gate: 'tune-baseline',
    what: 'the replay of one case',
    options: TUNE,
    write: writeTune,
    others: () => replayed(1),
    is: command => command.includes('r_aaaaaaaa2'),
    missing: LOOP_FILE,
  },
  {
    gate: 'tune-won',
    what: 'the replay of one case',
    options: TUNE,
    write: async () => {
      writeTune();
      const baseline = await judge('tune-baseline', TUNE, () => replayed(1));
      expect(baseline.pass).toBe(true);
      writeFixture(root, `${FOLDER}/candidate/loops/work.json`, '{}');
    },
    others: () => replayed(0),
    is: command => command.includes('r_aaaaaaaa2'),
    missing: LOOP_FILE,
  },
  {
    gate: 'mutation-score',
    what: 'the mutation run',
    options: {command: 'mutate .'},
    write: () => {
      writeFixture(root, `${FOLDER}/mutation.md`, '# Mutation\n');
    },
    is: first,
  },
  {
    gate: 'tests-run',
    what: 'the suite',
    options: {command: 'suite .', expect: 'pass'},
    is: first,
  },
  {
    gate: 'tests-run',
    what: 'the suite on a return visit',
    options: {
      command: 'suite .',
      expect: 'fail',
      proof: 'record-red',
      report: 'reports/tests.json',
      unlessSet: 'slug',
    },
    is: first,
  },
  {
    gate: 'tests-repeat',
    what: 'the first run',
    options: {command: 'suite .'},
    is: first,
  },
  {
    gate: 'tests-repeat',
    what: 'the second run',
    options: {command: 'suite .'},
    is: second,
  },
  {
    gate: 'visual-check',
    what: 'the look',
    options: {command: 'look .', min: 0},
    is: first,
  },
];

/** Judges with `answer` given for the command a site means; `given` holds each time it was. */
async function judgeAt(
  site: Site,
  answer: Answer
): Promise<{readonly outcome: Outcome; readonly given: readonly string[]}> {
  const others = site.others ?? (() => ran());
  const given: string[] = [];
  let nth = 0;
  const outcome = await judge(site.gate, site.options, command => {
    nth += 1;
    if (!site.is(command, nth)) return others(command);
    given.push(command);
    return answer;
  });
  return {outcome, given};
}

const NOT_INSTALLED = 'is not installed, or not on the PATH';

/** What a command answers on Windows whose program is not there: `ran` is false for it too, and the reason is the shell's own sentence. */
const NOT_FOUND_ON_WINDOWS: Answer = {
  code: 1,
  timedOut: false,
  ran: false,
  output:
    "'program' is not recognized as an internal or external command,\r\noperable program or batch file.\r\n",
};

/** 127 is what a shell answers for a program it does not find. */
const MADE_UP_CODES = [0, 1, 127];

describe('a shipped gate, for each command it runs', () => {
  it.each(
    SITES.flatMap(site =>
      MADE_UP_CODES.map(code => [site.gate, site.what, code, site] as const)
    )
  )(
    '%s judges nothing and gives the true reason where %s never ran, exit %i',
    async (_gate, _what, code, site) => {
      // Arrange
      await site.write?.();

      // Act
      const {outcome, given} = await judgeAt(site, neverRan(code));

      // Assert
      expect(outcome).toMatchObject(NOT_JUDGED);
      expect(outcome.message).toBe(
        `Nothing was judged. Stop and tell the user: \`${given[0]}\` was not run. The reason given:\n[could not run on the host: fetch failed]`
      );
    }
  );

  it.each(
    SITES.flatMap(site =>
      site.missing === undefined
        ? []
        : [[site.gate, site.what, site.missing, site] as const]
    )
  )(
    '%s still says so where the program of %s is not there: %s',
    async (_gate, _what, missing, site) => {
      // Arrange
      await site.write?.();

      // Act
      const {outcome, given} = await judgeAt(
        site,
        ran('sh: 1: program: command not found', 127)
      );

      // Assert
      expect(given).not.toEqual([]);
      expect(outcome).toMatchObject(NOT_JUDGED);
      expect(outcome.message).toContain(missing);
    }
  );

  it.each(
    SITES.flatMap(site =>
      site.missing?.endsWith(NOT_INSTALLED) === true
        ? [[site.gate, site.what, site.missing, site] as const]
        : []
    )
  )(
    '%s still says so where Windows does not find the program of %s: %s',
    async (_gate, _what, missing, site) => {
      // Arrange
      await site.write?.();

      // Act
      const {outcome} = await judgeAt(site, NOT_FOUND_ON_WINDOWS);

      // Assert
      expect(outcome).toMatchObject(NOT_JUDGED);
      expect(outcome.message).toContain(missing);
    }
  );

  it('is in the list above, whichever shipped gate waits for anything', () => {
    // Arrange
    const listed = [...new Set(SITES.map(site => site.gate))].sort();

    // Act
    const waiting = fs
      .readdirSync(GATES)
      .filter(name => name.endsWith('.mjs'))
      .filter(name =>
        fs.readFileSync(path.join(GATES, name), 'utf8').includes('await ')
      )
      .map(name => name.slice(0, -'.mjs'.length))
      .sort();

    // Assert
    expect(waiting).toEqual(listed);
  });
});

describe('the reason a command never ran', () => {
  it.each([
    ['pr-ready', 'gh pr checks', 'no checks reported'],
    ['pr-ready', 'gh pr view', 'no pull requests found'],
    ['pr-threads', 'gh pr view', 'no pull requests found'],
    ['pr-synced', 'gh pr view', 'no pull requests found'],
  ])(
    'is not read by %s as what `%s` answered: %s',
    async (gate, asked, reason) => {
      // Arrange
      writeSurvey();
      const refused: Answer = {
        code: 1,
        timedOut: false,
        ran: false,
        output: `[could not run on the host: ${reason}]`,
      };

      // Act
      const outcome = await judge(gate, {}, command =>
        command.startsWith(asked) ? refused : hosted(command)
      );

      // Assert
      expect(outcome).toMatchObject(NOT_JUDGED);
      expect(outcome.message).toContain('was not run. The reason given:');
    }
  );

  it('is given by the security scan beside what another scanner found, and no program is called missing', async () => {
    // Arrange
    const options = {mode: 'clean', tools: TWO_SCANNERS};

    // Act
    const outcome = await judge('security-scan', options, command =>
      command.startsWith('scan-one') ? ran('a finding', 1) : neverRan(1)
    );

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      '`scan-two .` was not run. The reason given:\n[could not run on the host: fetch failed]'
    );
    expect(outcome.message).not.toContain('not installed');
  });
});
