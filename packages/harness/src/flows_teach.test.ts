/**
 * The teach flow, installed into a real project and driven from a benchmark
 * to human approval.
 *
 * No model is started. A "model" here is a shell command that prints its
 * prompt back, so its answer holds exactly what the instructions and the task
 * said. The teacher's command prints the file KNOWLEDGE as well: it knows
 * something the instructions leave out. Teaching the student is therefore
 * what it is in real use: writing into the instruction file what the teacher
 * knew without being told.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {openProject, type Engine, type OpenProject} from '@looprig/core';
import {
  allowLongTests,
  clearLooprigEnv,
  exitWith,
  fileContains,
  printFile,
  writeFixture,
} from '@looprig/testing';

import {findFlow, installFlow} from './flows.js';

// One measurement starts a shell command per task for the model and another
// to score it, and a run is measured four times: about forty commands a test.
allowLongTests();

let root: string;
const sessions: OpenProject[] = [];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-teach-'));
  clearLooprigEnv();
  fs.mkdirSync(path.join(root, '.looprig'));
});

afterEach(() => {
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');
const exists = (relative: string): boolean =>
  fs.existsSync(path.join(root, relative));

/** Stops a test whose run has gone missing. */
const never = (): never => {
  throw new Error('no run');
};

/** The student answers with its prompt: the instructions, then the task. */
const STUDENT = printFile('{prompt}');
/** The teacher answers with its prompt, and with what it knows besides. */
const TEACHER = `${printFile('{prompt}')}&& ${printFile('KNOWLEDGE')}`;
/** The judge answers with the file JUDGE, whatever it is asked. */
const JUDGE = `${printFile('JUDGE')}&& echo {input}`;

const FOLDER = 'docs/teach/replies';
const TARGET = 'prompts/reply.md';
/** Right when the answer names the refund window. */
const NAMES_WINDOW = fileContains('{answer}', 'thirty days');

interface Task {
  readonly id: string;
  readonly prompt?: string;
  readonly check?: string;
  readonly rubric?: string;
  readonly holdout?: boolean;
}

const bench = (tasks: readonly Task[], target = TARGET): string =>
  JSON.stringify({
    target,
    tasks: tasks.map(task => ({
      prompt: `A customer asks about ${task.id}. Write the reply.`,
      ...task,
    })),
  });

/** Five tasks scored by a command; the last is held out. */
const CHECKED: readonly Task[] = [
  {id: 'late-refund', check: NAMES_WINDOW},
  {id: 'early-refund', check: NAMES_WINDOW},
  {id: 'gift-refund', check: NAMES_WINDOW},
  {id: 'partial-refund', check: NAMES_WINDOW},
  {id: 'annual-refund', check: NAMES_WINDOW, holdout: true},
];

function install(variables: Record<string, string> = {}): void {
  installFlow(root, findFlow('teach', root), {
    variables: {
      teacher_command: TEACHER,
      student_command: STUDENT,
      judge_command: '',
      ...variables,
    },
  });
}

function engine(): Engine {
  const session = openProject(root);
  sessions.push(session);
  return session.engine;
}

interface Advanced {
  readonly outcome: string;
  /** The messages of the gates that did not pass. */
  readonly refused: string;
}

async function advance(run: Engine): Promise<Advanced> {
  const advanced = await run.advance();
  if (advanced.outcome === 'concurrent' || advanced.outcome === 'not-active') {
    return {outcome: advanced.outcome, refused: ''};
  }
  return {
    outcome: advanced.outcome,
    refused: advanced.results
      .filter(result => !result.pass)
      .map(result => `${result.gate}: ${result.message}`)
      .join('\n'),
  };
}

async function advanceTo(run: Engine, phase: string): Promise<void> {
  const advanced = await advance(run);
  expect(advanced.outcome, advanced.refused).toBe('advanced');
  expect(run.status().phase?.id).toBe(phase);
}

/** Starts a run with instructions that leave the refund window out. */
function started(tasks: readonly Task[]): Engine {
  write(TARGET, 'Answer the customer politely.\n');
  write('KNOWLEDGE', 'Refunds are given within thirty days.\n');
  const run = engine();
  run.startRun('teach', {goal: `Teach ${TARGET} to the student`});
  run.setOutput('slug', 'replies');
  write(`${FOLDER}/bench.json`, bench(tasks));
  return run;
}

/** Takes a run through the benchmark's approval, to the baseline phase. */
async function agreed(tasks: readonly Task[]): Promise<Engine> {
  const run = started(tasks);
  expect((await advance(run)).outcome).toBe('escalated');
  run.approveRun(undefined, {by: 'chris'});
  await advanceTo(run, 'baseline');
  return run;
}

/** Takes a run through the teacher's measurement, to the teach phase. */
async function measured(tasks: readonly Task[]): Promise<Engine> {
  const run = await agreed(tasks);
  await advanceTo(run, 'teach');
  return run;
}

describe('the teach flow, run', () => {
  it('takes instructions a student fails with to ones it matches the teacher with, measured twice, and a person approves', async () => {
    install();
    const run = await measured(CHECKED);

    // The teacher knew the refund window; the instructions never said it.
    expect(read(`${FOLDER}/proof/original.md`)).toBe(
      'Answer the customer politely.\n'
    );
    const lesson = await advance(run);
    expect(lesson.outcome).toBe('retry');
    expect(lesson.refused).toContain(
      "it scores 0.00 against the teacher's 1.00 over 5 task(s) and needs 0.95"
    );
    expect(lesson.refused).toContain(
      `- late-refund: student 0.00, teacher 1.00. Student: ${FOLDER}/runs/student/late-refund.answer.md. Teacher: ${FOLDER}/runs/teacher/late-refund.answer.md. Its check failed.`
    );

    // The lesson, written down, then written as a rule into the instructions.
    write(
      `${FOLDER}/lessons.md`,
      '## Round 1\n0.00 against 1.00. The teacher named the refund window.\n'
    );
    write(
      TARGET,
      'Answer the customer politely.\nRefunds are given within thirty days.\n'
    );
    await advanceTo(run, 'confirm');
    await advanceTo(run, 'ship');

    run.setOutput('summary', 'The instructions now state the refund window.');
    expect((await advance(run)).outcome).toBe('escalated');
    run.approveRun(undefined, {by: 'chris'});
    expect((await advance(run)).outcome).toBe('completed');
    expect(run.verifyLedger().ok).toBe(true);
    const report = read(`${FOLDER}/report.md`);
    expect(report).toContain('The teacher scores 1.00 over 5 task(s)');
    expect(report).toContain(
      "The student meets the teacher: 1.00 against the teacher's 1.00 over 5 task(s)"
    );
  });

  it('a student that already matches the teacher passes without a change', async () => {
    install({teacher_command: STUDENT});
    const run = started([
      {id: 'one', check: fileContains('{answer}', 'politely')},
      {id: 'two', check: fileContains('{answer}', 'politely')},
      {id: 'three', check: fileContains('{answer}', 'politely')},
      {id: 'four', check: fileContains('{answer}', 'politely')},
      {id: 'five', check: fileContains('{answer}', 'politely'), holdout: true},
    ]);
    expect((await advance(run)).outcome).toBe('escalated');
    run.approveRun(undefined, {by: 'chris'});
    await advanceTo(run, 'baseline');
    await advanceTo(run, 'teach');

    await advanceTo(run, 'confirm');
  });
});

describe('the benchmark', () => {
  it('is refused with every problem named, before anything in it is run', async () => {
    install();
    const run = started(CHECKED);
    write(
      `${FOLDER}/bench.json`,
      JSON.stringify({
        target: 'prompts/missing.md',
        tasks: [
          {id: 'Refund', prompt: 'x', check: NAMES_WINDOW},
          {id: 'both', prompt: 'x', check: NAMES_WINDOW, rubric: 'Good.'},
          {id: 'blind', prompt: 'x', check: exitWith(0)},
          {id: 'typo', prompt: 'x', rubrik: 'Names the window.'},
        ],
      })
    );

    const {refused} = await advance(run);

    expect(refused).toContain(
      '"target" (prompts/missing.md) is not a file that exists'
    );
    expect(refused).toContain('it has 4 task(s) and needs at least 5');
    expect(refused).toContain('tasks[0] needs an "id" in lower case');
    expect(refused).toContain(
      'tasks[1] needs exactly one of "check" (a command that exits 0 when the answer is right) and "rubric"'
    );
    expect(refused).toContain('tasks[2]: its "check" does not name {answer}');
    expect(refused).toContain(
      'tasks[3] has "rubrik", which a task does not have'
    );
    expect(exists(`${FOLDER}/runs`)).toBe(false);
  });

  it('needs a held-out task, and a task that is not', async () => {
    install();
    const run = started(CHECKED.map(task => ({...task, holdout: false})));

    expect((await advance(run)).refused).toContain(
      '0 task(s) are marked "holdout": true and at least 1 must be'
    );

    write(
      `${FOLDER}/bench.json`,
      bench(CHECKED.map(task => ({...task, holdout: true})))
    );
    expect((await advance(run)).refused).toContain('every task is held out');
  });

  it('may not name a file outside the repository, or one of looprig’s own', async () => {
    install();
    const run = started(CHECKED);

    write(`${FOLDER}/bench.json`, bench(CHECKED, '../elsewhere.md'));
    expect((await advance(run)).refused).toContain(
      '"target" (../elsewhere.md) is outside the repository'
    );

    write(`${FOLDER}/bench.json`, bench(CHECKED, '.looprig/loops/teach.json'));
    expect((await advance(run)).refused).toContain(
      "is one of looprig's own files or this run's"
    );
  });

  it('cannot be changed once a person has approved it', async () => {
    install();
    const run = await measured(CHECKED);
    write(
      `${FOLDER}/bench.json`,
      bench(CHECKED.map(task => ({...task, check: exitWith(0) + ' {answer}'})))
    );

    const {refused} = await advance(run);

    expect(refused).toContain(
      `${FOLDER}/bench.json is not the benchmark the teacher was measured on`
    );
    expect(refused).toContain(`${FOLDER}/bench.json`);
    expect(run.status().phase?.id).toBe('teach');
  });
});

describe('the teacher’s baseline', () => {
  it('is not judged when the teacher cannot do the benchmark: that sets no bar', async () => {
    install({teacher_command: STUDENT});
    const run = await agreed(CHECKED);

    const baseline = await advance(run);

    // Nothing the agent can retry its way out of: it goes to a person.
    expect(baseline.outcome).toBe('escalated');
    expect(baseline.refused).toContain(
      'The teacher itself scores 0.00 over 5 task(s)'
    );
    expect(baseline.refused).toContain('sets no bar for a student');
    expect(exists(`${FOLDER}/proof/baseline.json`)).toBe(false);
  });

  it('is not judged when the teacher’s command fails', async () => {
    install({teacher_command: `${printFile('{prompt}')}&& ${exitWith(3)}`});
    const run = await agreed(CHECKED);

    const baseline = await advance(run);

    expect(baseline.outcome).toBe('escalated');
    expect(baseline.refused).toContain(
      'The teacher did not answer 5 of 5 task(s)'
    );
    expect(baseline.refused).toContain('the model command exited 3');
  });

  it('is not judged with a command that never shows the model the task', async () => {
    install({teacher_command: printFile('KNOWLEDGE')});
    const run = await agreed(CHECKED);

    const baseline = await advance(run);

    expect(baseline.outcome).toBe('escalated');
    expect(baseline.refused).toContain(
      'names neither {prompt} nor {input}, so the model would never be shown the task'
    );
  });
});

describe('tasks scored by a judge', () => {
  const GRADED: readonly Task[] = [
    {id: 'tone', rubric: 'Is polite. Names the refund window.'},
    {id: 'length', rubric: 'Is under 120 words.'},
    {id: 'apology', rubric: 'Apologises once.'},
    {id: 'offer', rubric: 'Offers to cancel the renewal.'},
    {id: 'closing', rubric: 'Ends with a next step.', holdout: true},
  ];

  it('are compared as scores out of ten, and the judge is shown the teacher’s answer', async () => {
    install({judge_command: JUDGE});
    write('JUDGE', 'Polite, and names the window.\nSCORE: 9\n');
    const run = await measured(GRADED);

    write('JUDGE', 'Polite, but never names the window.\n**SCORE: 4/10**\n');
    const lesson = await advance(run);

    expect(lesson.refused).toContain(
      "it scores 0.40 against the teacher's 0.90 over 5 task(s) and needs 0.85"
    );
    expect(lesson.refused).toContain(
      `The judge's reasons: ${FOLDER}/runs/student/tone.judge.md.`
    );
    const asked = read(`${FOLDER}/runs/student/tone.judge.input.md`);
    expect(asked).toContain('## Rubric\n\nIs polite. Names the refund window.');
    expect(asked).toContain('## Reference answer');
    expect(asked).toContain('Refunds are given within thirty days.');
    // The teacher was graded on the rubric alone.
    expect(read(`${FOLDER}/runs/teacher/tone.judge.input.md`)).not.toContain(
      '## Reference answer'
    );

    write(`${FOLDER}/lessons.md`, '## Round 1\n0.40 against 0.90.\n');
    write('JUDGE', 'Polite, and names the window.\nSCORE: 9\n');
    await advanceTo(run, 'confirm');
  });

  it('are not judged when the judge gives no score', async () => {
    install({judge_command: JUDGE});
    write('JUDGE', 'It seems fine to me.\n');
    const run = await agreed(GRADED);

    const baseline = await advance(run);

    expect(baseline.outcome).toBe('escalated');
    expect(baseline.refused).toContain(
      'tone: the judge gave no line "SCORE: <0-10>" in 2 attempts'
    );
  });
});

describe('held-out tasks', () => {
  /** Only the held-out task needs the renewal date, which the teacher knows. */
  const NARROW: readonly Task[] = [
    {id: 'late-refund', check: NAMES_WINDOW},
    {id: 'early-refund', check: NAMES_WINDOW},
    {id: 'gift-refund', check: NAMES_WINDOW},
    {id: 'partial-refund', check: NAMES_WINDOW},
    {
      id: 'renewal',
      check: fileContains('{answer}', 'first of March'),
      holdout: true,
    },
  ];

  it('keep instructions written to the other tasks from passing, and their answers are withheld', async () => {
    install();
    write(TARGET, 'Answer the customer politely.\n');
    write(
      'KNOWLEDGE',
      'Refunds are given within thirty days. Renewal is on the first of March.\n'
    );
    const run = engine();
    run.startRun('teach', {goal: `Teach ${TARGET} to the student`});
    run.setOutput('slug', 'replies');
    write(`${FOLDER}/bench.json`, bench(NARROW));
    expect((await advance(run)).outcome).toBe('escalated');
    run.approveRun(undefined, {by: 'chris'});
    await advanceTo(run, 'baseline');
    await advanceTo(run, 'teach');

    // A rule that fits the four tasks the agent can see, and nothing else.
    write(TARGET, 'Answer politely. Refunds are given within thirty days.\n');
    const lesson = await advance(run);

    expect(lesson.outcome).toBe('retry');
    expect(lesson.refused).toContain(
      'over the 1 held-out task(s) it scores 0.00 against 1.00 and needs 0.90'
    );
    expect(lesson.refused).toContain('Their answers are withheld');
    expect(lesson.refused).toContain('No task that is not held out is behind.');
    expect(lesson.refused).not.toContain('renewal.answer.md');
    // Each task's score is kept with the measurement, the held-out one's not.
    const measurement = run
      .gateHistory(run.status().run?.id ?? never(), 'custom:bench-met')
      .at(-1);
    expect(measurement?.evidence).toContain(
      '"scores":{"early-refund":1,"gift-refund":1,"late-refund":1,"partial-refund":1}'
    );
    expect(measurement?.evidence).not.toContain('renewal');
    expect(exists(`${FOLDER}/runs/student/late-refund.answer.md`)).toBe(true);
    expect(exists(`${FOLDER}/runs/student/renewal.answer.md`)).toBe(false);
    expect(exists(`${FOLDER}/runs/student/renewal.prompt.md`)).toBe(false);
    expect(read(`${FOLDER}/results.json`)).not.toContain('renewal');
  });
});

describe('the held-out tasks', () => {
  it('have a margin of their own, read from the loop file', async () => {
    install();
    // A person widens both margins in the loop file, as it is theirs to edit.
    write(
      '.looprig/loops/teach.json',
      read('.looprig/loops/teach.json')
        .replaceAll('"margin": 0.05', '"margin": 0.2')
        .replaceAll('"heldOutMargin": 0.1', '"heldOutMargin": 0.5')
    );
    write(TARGET, 'Answer politely. Refunds are given within thirty days.\n');
    write(
      'KNOWLEDGE',
      'Refunds are given within thirty days. Renewal is on the first of March.\n'
    );
    const run = engine();
    run.startRun('teach', {goal: `Teach ${TARGET} to the student`});
    run.setOutput('slug', 'replies');
    write(
      `${FOLDER}/bench.json`,
      bench([
        ...CHECKED,
        {
          id: 'renewal',
          check: fileContains('{answer}', 'first of March'),
          holdout: true,
        },
      ])
    );
    expect((await advance(run)).outcome).toBe('escalated');
    run.approveRun(undefined, {by: 'chris'});
    await advanceTo(run, 'baseline');
    await advanceTo(run, 'teach');

    // One of the two held-out tasks is lost: 0.50 against 1.00, which the
    // wider margin allows and the margin over every task would not.
    await advanceTo(run, 'confirm');

    const measurement = run
      .gateHistory(run.status().run?.id ?? never(), 'custom:bench-met')
      .at(-1);
    expect(measurement?.evidence).toContain('"neededHeldOut":0.5');
    expect(measurement?.evidence).toContain('"studentHeldOut":0.5');
    expect(measurement?.message).toContain(
      'Over the 2 held-out task(s): 0.50 against 1.00, needing 0.50.'
    );
  });
});

describe('a round of teaching', () => {
  it('is not measured until the one before it is written down, and nothing is run', async () => {
    install();
    const run = await measured(CHECKED);
    expect((await advance(run)).outcome).toBe('retry');
    write(TARGET, 'Answer politely. Refunds are given within thirty days.\n');
    fs.rmSync(path.join(root, FOLDER, 'runs', 'student'), {recursive: true});

    const unrecorded = await advance(run);

    expect(unrecorded.outcome).toBe('retry');
    expect(unrecorded.refused).toContain(
      `The student has been measured and found behind 1 time(s), and ${FOLDER}/lessons.md records 0 round(s)`
    );
    expect(unrecorded.refused).toContain('add a "## Round 1" heading');
    expect(exists(`${FOLDER}/runs/student`)).toBe(false);

    write(
      `${FOLDER}/lessons.md`,
      '## Round 1\nThe teacher named the window.\n'
    );
    await advanceTo(run, 'confirm');
  });
});

describe('a score that does not hold', () => {
  it('sends the run back from confirm to teach', async () => {
    install();
    const run = await measured(CHECKED);
    write(TARGET, 'Answer politely. Refunds are given within thirty days.\n');
    await advanceTo(run, 'confirm');

    // Changed between the two measurements: the second is of other
    // instructions, and they do not pass.
    write(TARGET, 'Answer the customer politely.\n');
    const confirmed = await advance(run);

    expect(confirmed.outcome).toBe('goto');
    expect(run.status().phase?.id).toBe('teach');
    expect(confirmed.refused).toContain('does not meet the teacher yet');
  });

  it('instructions changed after the last measurement are not approved as measured', async () => {
    install();
    const run = await measured(CHECKED);
    const taught = 'Answer politely. Refunds are given within thirty days.\n';
    write(TARGET, taught);
    await advanceTo(run, 'confirm');
    await advanceTo(run, 'ship');
    run.setOutput('summary', 'The instructions now state the refund window.');

    write(TARGET, `${taught}Always offer a discount.\n`);
    const changed = await advance(run);

    expect(changed.outcome).toBe('retry');
    expect(changed.refused).toContain(
      `${TARGET} was changed after the student was last measured with it`
    );

    // Put back as measured, it waits for the person and nothing is run again.
    write(TARGET, taught);
    fs.rmSync(path.join(root, FOLDER, 'runs', 'student'), {recursive: true});
    expect((await advance(run)).outcome).toBe('escalated');
    expect(exists(`${FOLDER}/runs/student`)).toBe(false);
  });

  it('a result edited to say the student passed is caught', async () => {
    install();
    const run = await measured(CHECKED);
    const taught = 'Answer politely. Refunds are given within thirty days.\n';
    write(TARGET, taught);
    await advanceTo(run, 'confirm');
    await advanceTo(run, 'ship');
    run.setOutput('summary', 'The instructions now state the refund window.');

    write(
      `${FOLDER}/results.json`,
      read(`${FOLDER}/results.json`).replace('"all": 1', '"all": 1.0')
    );

    expect((await advance(run)).refused).toContain(`${FOLDER}/results.json`);
  });
});
