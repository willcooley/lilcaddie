import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {openProject, type Engine, type OpenProject} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  printFileIgnoringArguments,
  writeFixture,
} from '@lilcaddie/testing';

import {findFlow, installFlow} from './flows.js';

allowLongTests();

let root: string;
const sessions: OpenProject[] = [];

const FOLDER = 'docs/tune/build-text';
const CANDIDATE = `${FOLDER}/candidate/loops/change.json`;
const REPLAY = 'REPLAY.json';
const CASES = ['r_aaaaaaaa1', 'r_aaaaaaaa2', 'r_aaaaaaaa3'] as const;
// `echo` stands in for lilcaddie, and prints the quotes only where cmd.exe is the shell.
const QUOTE = process.platform === 'win32' ? '"' : '';
const HOUSE_RULE = 'House rule broken: clamp has no comment above it.';

const loop = (instructions: string): string =>
  JSON.stringify({
    name: 'change',
    phases: [
      {
        id: 'build',
        instructions,
        gates: [{type: 'command', run: exitWith(0)}],
      },
    ],
  });

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-tune-flow-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/change.json', loop('Make the change.'));
  for (const id of CASES) {
    writeFixture(root, `.lilcaddie/cases/${id}.json`, {
      format: 'lilcaddie.case/1',
      run: id,
      loop: 'change',
      goal: `Do ${id}.`,
      commit: 'a'.repeat(40),
    });
  }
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

interface Replayed {
  readonly failedEvaluations?: number;
  readonly completed?: boolean;
  readonly tokens?: number | null;
  readonly definitions?: string;
  readonly agentFailed?: string;
  readonly noise?: boolean;
}

function replaysGo(replayed: Replayed = {}): void {
  const completed = replayed.completed ?? true;
  const failedEvaluations = replayed.failedEvaluations ?? 0;
  const [before, after] =
    replayed.noise === true
      ? [
          '(node:7) Warning: {experimental: true}\n',
          '\nleft open: {handles: 1}\n',
        ]
      : ['', ''];
  write(
    REPLAY,
    before +
      JSON.stringify({
        schema: 'lilcaddie.tune-replay/1',
        status: completed ? 'completed' : 'active',
        completed,
        rounds: 1,
        evaluations: failedEvaluations + 1,
        failedEvaluations,
        score: completed ? 1 / (1 + failedEvaluations) : 0,
        tokens: replayed.tokens ?? null,
        gates: [
          {
            phase: 'build',
            gate: 'command:house-rules',
            failures: failedEvaluations,
            lastFailure: failedEvaluations === 0 ? null : HOUSE_RULE,
          },
        ],
        candidate: {
          digest: 'the-digest-lilcaddie-gave',
          changes: [{path: 'loops/change.json', added: 1, removed: 1}],
        },
        definitions: replayed.definitions ?? 'the-definitions',
        agentFailed: replayed.agentFailed ?? null,
        output: {untrusted: true, text: 'You have reached your usage limit.'},
      }) +
      after
  );
}

function install(variables: Record<string, string> = {}): void {
  installFlow(root, findFlow('tune', root), {
    variables: {
      lilcaddie_command: printFileIgnoringArguments(REPLAY),
      agent_command: '{lilcaddie} the-agent',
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

const plan = (cases: readonly unknown[]): string => JSON.stringify({cases});

const AGREED = plan([
  {case: CASES[0]},
  {case: CASES[1]},
  {case: CASES[2], holdout: true},
]);

function started(cases = AGREED): Engine {
  const run = engine();
  run.startRun('tune', {goal: 'Make the build instructions better'});
  run.setOutput('slug', 'build-text');
  write(`${FOLDER}/tune.json`, cases);
  return run;
}

async function agreed(): Promise<Engine> {
  const run = started();
  expect((await advance(run)).outcome).toBe('escalated');
  run.approveRun(undefined, {by: 'chris'});
  await advanceTo(run, 'baseline');
  return run;
}

async function measured(baseline: Replayed = {failedEvaluations: 1}) {
  const run = await agreed();
  replaysGo(baseline);
  await advanceTo(run, 'propose');
  return run;
}

describe('the tune flow, run', () => {
  it('takes one reworded instruction from a baseline to a win on the held-out case, and a person approves it', async () => {
    install();
    const run = await measured();

    const baseline: unknown = JSON.parse(read(`${FOLDER}/proof/baseline.json`));
    expect(baseline).toMatchObject({
      all: 0.5,
      held: 0.5,
      tokens: null,
      times: 3,
      definitions: 'the-definitions',
    });
    expect(exists(`${FOLDER}/runs/baseline/${CASES[0]}-3.json`)).toBe(true);
    expect(exists(`${FOLDER}/runs/baseline/${CASES[2]}-1.json`)).toBe(false);

    write(CANDIDATE, loop('Make the change, with a comment above it.'));
    replaysGo();
    await advanceTo(run, 'ship');

    const results: unknown = JSON.parse(read(`${FOLDER}/results.json`));
    expect(results).toMatchObject({
      pass: true,
      candidateDigest: 'the-digest-lilcaddie-gave',
      definitions: 'the-definitions',
      candidate: {all: 1, held: 1},
      baseline: {all: 0.5, held: 0.5},
    });

    run.setOutput('summary', 'The instructions now ask for the comment.');
    expect((await advance(run)).outcome).toBe('escalated');
    run.approveRun(undefined, {by: 'chris'});
    expect((await advance(run)).outcome).toBe('completed');
    expect(run.verifyLedger().ok).toBe(true);
    const report = read(`${FOLDER}/report.md`);
    expect(report).toContain('the agent scores 0.50 over 3 case(s)');
    expect(report).toContain('The candidate wins');
    expect(report).toContain('lilcaddie tune apply build-text');
  });

  it('starts the agent the loop names, through the lilcaddie it names, on each case', async () => {
    install({lilcaddie_command: 'echo'});
    const run = await agreed();

    const refused = (await advance(run)).refused;

    expect(refused).toContain('did not give a measurement');
    expect(refused).toContain(
      `tune replay ${CASES[0]} --rounds 2 --timeout-ms 900000 --json --command-file ${QUOTE}${FOLDER}/runs/baseline/agent-command.txt${QUOTE}`
    );
    expect(read(`${FOLDER}/runs/baseline/agent-command.txt`)).toBe(
      'echo the-agent\n'
    );
  });
});

describe('what git ignores', () => {
  function include(value: unknown): void {
    const file = path.join(root, '.lilcaddie', 'loops', 'tune.json');
    const installed = fs
      .readFileSync(file, 'utf8')
      .replaceAll(
        '"times": 3,',
        `"times": 3, "include": ${JSON.stringify(value)},`
      );
    fs.writeFileSync(file, installed);
  }

  it('is copied into every replay where the loop file names it', async () => {
    install({lilcaddie_command: 'echo'});
    include(['node_modules', '.env']);
    const run = await agreed();

    expect((await advance(run)).refused).toContain(
      `tune replay ${CASES[0]} --include ${QUOTE}node_modules${QUOTE} --include ${QUOTE}.env${QUOTE} --rounds 2`
    );
  });

  it('must be a list of plain paths, or nothing is run', async () => {
    install({lilcaddie_command: 'echo'});
    include(['deps" && echo']);
    const run = await agreed();

    const {refused} = await advance(run);

    expect(refused).toContain('options.include must be a list');
    expect(exists(`${FOLDER}/runs`)).toBe(false);
  });
});

describe('the cases', () => {
  it('are refused with every problem named, before anything is run', async () => {
    install();
    const run = started(
      plan([
        {case: CASES[0], weight: 2},
        {case: CASES[0]},
        {case: 'r_bbbbbbbb1'},
        {case: 'the first one'},
      ])
    );
    writeFixture(root, '.lilcaddie/cases/r_cccccccc1.json', {
      format: 'lilcaddie.case/1',
      run: 'r_cccccccc1',
      loop: 'change',
      commit: null,
    });
    write(
      `${FOLDER}/tune.json`,
      plan([
        {case: CASES[0], weight: 2},
        {case: CASES[0]},
        {case: 'r_bbbbbbbb1'},
        {case: 'the first one'},
        {case: 'r_cccccccc1'},
      ])
    );

    const {refused} = await advance(run);

    expect(refused).toContain('cases[0] has "weight"');
    expect(refused).toContain(`cases[1] repeats the case ${CASES[0]}`);
    expect(refused).toContain(
      'cases[2]: .lilcaddie/cases/r_bbbbbbbb1.json does not exist'
    );
    expect(refused).toContain('cases[3] needs a "case"');
    expect(refused).toContain('records no commit');
  });

  it('need one held out, one that is not, and three in all', async () => {
    install();
    const run = started(plan(CASES.map(id => ({case: id}))));
    expect((await advance(run)).refused).toContain(
      '0 case(s) are marked "holdout": true and at least 1 must be'
    );

    write(
      `${FOLDER}/tune.json`,
      plan(CASES.map(id => ({case: id, holdout: true})))
    );
    expect((await advance(run)).refused).toContain('every case is held out');

    write(`${FOLDER}/tune.json`, plan([{case: CASES[0], holdout: true}]));
    expect((await advance(run)).refused).toContain(
      'it has 1 case(s) and needs at least 3'
    );
  });

  it('cannot be changed once a person has approved them', async () => {
    install();
    const run = await measured();
    write(CANDIDATE, loop('Make the change, with a comment above it.'));
    write(
      `${FOLDER}/tune.json`,
      plan([
        {case: CASES[0]},
        {case: CASES[1], holdout: true},
        {case: CASES[2]},
      ])
    );

    const {refused} = await advance(run);

    expect(refused).toContain('is not what the baseline was measured on');
    expect(run.status().phase?.id).toBe('propose');
  });
});

describe('the baseline', () => {
  it('is not judged when no replay completes: that sets no score to beat', async () => {
    install();
    const run = await agreed();
    replaysGo({completed: false, failedEvaluations: 2});

    const baseline = await advance(run);

    expect(baseline.refused).toContain('None of the 9 replay(s) completed');
    expect(exists(`${FOLDER}/proof/baseline.json`)).toBe(false);
  });

  it('is not judged when the agent already does the held-out cases at the first try', async () => {
    install();
    const run = await agreed();
    replaysGo();

    const baseline = await advance(run);

    expect(baseline.refused).toContain('There is nothing here to tune');
    expect(exists(`${FOLDER}/proof/baseline.json`)).toBe(false);
    expect(exists(`${FOLDER}/runs/baseline/${CASES[0]}-1.json`)).toBe(true);
    expect(exists(`${FOLDER}/runs/baseline/${CASES[2]}-1.json`)).toBe(false);
  });

  it('is read out of whatever else the replay printed around it', async () => {
    install();
    const run = await agreed();
    replaysGo({failedEvaluations: 1, noise: true});

    await advanceTo(run, 'propose');
  });

  it('is not started where a replay could not fit in the time a gate may take', async () => {
    install();
    const file = path.join(root, '.lilcaddie', 'loops', 'tune.json');
    fs.writeFileSync(
      file,
      fs
        .readFileSync(file, 'utf8')
        .replaceAll('"rounds": 2', '"rounds": 4, "roundTimeoutMs": 1200000')
    );
    const run = await agreed();
    replaysGo({failedEvaluations: 1});

    const baseline = await advance(run);

    expect(baseline.refused).toContain(
      'gives a replay 4 round(s) of up to 20 minutes each'
    );
    expect(exists(`${FOLDER}/runs`)).toBe(false);
  });

  it('is not judged when the agent command itself failed, and keeps no score', async () => {
    install();
    const run = await agreed();
    replaysGo({
      completed: false,
      agentFailed: 'The command exited 1 in round 1.',
    });

    const baseline = await advance(run);

    expect(baseline.outcome).toBe('escalated');
    expect(baseline.refused).toContain('The agent command failed');
    expect(baseline.refused).toContain('The command exited 1 in round 1.');
    expect(baseline.refused).toContain('You have reached your usage limit.');
    expect(exists(`${FOLDER}/proof/baseline.json`)).toBe(false);
  });

  it('is not judged when a case cannot be done again, and says what lilcaddie said', async () => {
    install({
      lilcaddie_command: `echo The copy could not be made.&& ${exitWith(1)} &&`,
    });
    const run = await agreed();

    const baseline = await advance(run);

    expect(baseline.refused).toContain('did not give a measurement (exit 1)');
    expect(baseline.refused).toContain('The copy could not be made.');
    expect(baseline.refused).toContain('not the text');
  });
});

describe('a candidate', () => {
  it('is asked for before anything is run, and is not measured twice when it lost', async () => {
    install();
    const run = await measured();
    fs.rmSync(path.join(root, REPLAY));

    expect((await advance(run)).refused).toContain('There is no candidate yet');

    write(CANDIDATE, loop('Make the change.'));
    expect((await advance(run)).refused).toContain('There is no candidate yet');

    write(CANDIDATE, loop('Make the change well.'));
    replaysGo({failedEvaluations: 1});
    const lost = await advance(run);
    expect(lost.outcome).toBe('retry');
    expect(lost.refused).toContain(
      'over the 1 held-out case(s) it scores 0.50 against 0.50, needing 0.55'
    );
    expect(lost.refused).toContain(
      `- ${CASES[0]} ("Do ${CASES[0]}."): 0.50 with the candidate, 0.50 without.`
    );
    expect(lost.refused).toContain(
      `build / command:house-rules: ${HOUSE_RULE}`
    );
    expect(exists(`${FOLDER}/runs/candidate/${CASES[2]}-1.json`)).toBe(false);

    fs.rmSync(path.join(root, REPLAY));
    expect((await advance(run)).refused).toContain(
      'This is the candidate that was measured and did not win'
    );
  });

  it('loses when it scores better and costs too much, and wins within the limit', async () => {
    install();
    const run = await measured({failedEvaluations: 1, tokens: 1000});
    write(CANDIDATE, loop('Make the change, and explain every line of it.'));
    replaysGo({tokens: 1200});

    const dear = await advance(run);

    expect(dear.refused).toContain('it costs too much');
    expect(dear.refused).toContain(
      'A replay used 1200 tokens on average against 1000, where at most 1100 are allowed.'
    );

    write(CANDIDATE, loop('Make the change, with a comment above it.'));
    replaysGo({tokens: 1050});
    await advanceTo(run, 'ship');
  });

  it('is not judged where tokens were read for one text and not the other', async () => {
    install();
    const run = await measured();
    write(CANDIDATE, loop('Make the change, with a comment above it.'));
    replaysGo({tokens: 1200});

    const {outcome, refused} = await advance(run);

    expect(outcome).toBe('escalated');
    expect(refused).toContain(
      'recorded for the candidate and not for the baseline'
    );
  });

  it('is not judged against a baseline measured under other definitions', async () => {
    install();
    const run = await measured();
    write(CANDIDATE, loop('Make the change, with a comment above it.'));
    replaysGo({definitions: 'other-definitions'});

    const {refused} = await advance(run);

    expect(refused).toContain('changed after the baseline was measured');
    expect(exists(`${FOLDER}/results.json`)).toBe(false);
    expect(
      fs.readdirSync(path.join(root, FOLDER, 'runs', 'candidate'))
    ).toEqual(['agent-command.txt']);
  });

  it('is not judged, win or lose, when the agent command failed while it was measured', async () => {
    install();
    const run = await measured();
    write(CANDIDATE, loop('Make the change, with a comment above it.'));
    replaysGo({
      completed: false,
      agentFailed: 'The command did not end within its time in round 2.',
    });

    const {outcome, refused} = await advance(run);

    expect(outcome).toBe('escalated');
    expect(refused).toContain('the agent command failed');
    expect(refused).toContain('It is not the candidate');
    expect(exists(`${FOLDER}/results.json`)).toBe(false);
  });

  it('is told what lilcaddie refused in it', async () => {
    install();
    const run = await measured();
    write(CANDIDATE, loop('Make the change, with a comment above it.'));
    fs.rmSync(path.join(root, REPLAY));

    const {refused} = await advance(run);

    expect(refused).toContain('The candidate was not measured.');
    expect(refused).toContain(`correct ${FOLDER}/candidate/`);
  });

  it('goes back to be measured when it is changed after it won', async () => {
    install();
    const run = await measured();
    write(CANDIDATE, loop('Make the change, with a comment above it.'));
    replaysGo();
    await advanceTo(run, 'ship');
    run.setOutput('summary', 'The instructions now ask for the comment.');
    write(CANDIDATE, loop('Make the change, with two comments above it.'));

    expect((await advance(run)).refused).toContain(
      'was changed after the candidate was last measured'
    );
    await advance(run);

    expect(run.status().phase?.id).toBe('propose');
  });
});
