import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {openProject, type Engine, type OpenProject} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  printFile,
  writeFixture,
} from '@lilcaddie/testing';

import {findFlow, installFlow} from './flows.js';

allowLongTests();

let root: string;
const sessions: OpenProject[] = [];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-perf-'));
  clearLilCaddieEnv();
  fs.mkdirSync(path.join(root, '.lilcaddie'));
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
const remove = (relative: string): void => {
  fs.rmSync(path.join(root, relative), {recursive: true, force: true});
};

const FOLDER = 'docs/perf/sum';
const TARGET = 'src/sum.mjs';
const CANDIDATE = 'src/sum.candidate.mjs';
const LOOP = '.lilcaddie/loops/perf.json';
const VERIFY = `node ${FOLDER}/reference/verify.mjs {impl}`;
const BENCH = `node ${FOLDER}/reference/bench.mjs {impl}`;

const SLOW = '// sleep=2000\nexport const sum = values => values.length;\n';
const FAST = '// sleep=0\nexport const sum = values => values.length;\n';
const SLOWER = '// sleep=3500\nexport const sum = values => values.length;\n';
const WRONG = '// sleep=0 WRONG\nexport const sum = () => 4;\n';

const VERIFY_SCRIPT = `
import * as fs from 'node:fs';
const text = fs.readFileSync(process.argv[2], 'utf8');
if (text.includes('WRONG')) {
  console.log('input [1,2]: expected 3, got 4');
  process.exit(1);
}
console.log(fs.existsSync('COUNTED') ? fs.readFileSync('COUNTED', 'utf8') : 'CASES: 200');
`;
const BENCH_SCRIPT = `
import * as fs from 'node:fs';
const text = fs.readFileSync(process.argv[2], 'utf8');
setTimeout(() => {}, Number(/sleep=(\\d+)/.exec(text)?.[1] ?? 0));
`;

const perf = (changes: Record<string, unknown> = {}): string =>
  JSON.stringify({
    target: TARGET,
    candidate: CANDIDATE,
    verify: VERIFY,
    bench: BENCH,
    ...changes,
  });

const sections = (names: readonly string[]): string =>
  names.map(name => `## ${name}\nSomething true about ${name}.\n`).join('\n');

function install(settings: Record<string, string> = {}): void {
  installFlow(root, findFlow('perf', root), {
    variables: {test_command: printFile('GREEN'), test_report: ''},
  });
  write('GREEN', 'all tests pass\n');
  let loop = read(LOOP).replaceAll('"pairs": 30', '"pairs": 3');
  for (const [from, to] of Object.entries(settings)) {
    expect(loop).toContain(from);
    loop = loop.replaceAll(from, to);
  }
  write(LOOP, loop);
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

async function specified(): Promise<Engine> {
  write(TARGET, SLOW);
  const run = engine();
  run.startRun('perf', {goal: `Make ${TARGET} faster`});
  run.setOutput('slug', 'sum');
  write(
    `${FOLDER}/problem.md`,
    sections(['Target', 'Constraints', 'Budget', 'Number range'])
  );
  await advanceTo(run, 'reference');
  write(`${FOLDER}/reference/verify.mjs`, VERIFY_SCRIPT);
  write(`${FOLDER}/reference/bench.mjs`, BENCH_SCRIPT);
  write(`${FOLDER}/perf.json`, perf());
  return run;
}

async function referenced(): Promise<Engine> {
  const run = await specified();
  await advanceTo(run, 'reduce');
  write(
    `${FOLDER}/reduction.md`,
    sections(['Exact condition', 'Why it holds', 'Candidates'])
  );
  return run;
}

async function attacked(candidate: string): Promise<Engine> {
  const run = await referenced();
  write(CANDIDATE, candidate);
  await advanceTo(run, 'worst-case');
  write(
    `${FOLDER}/worst-cases.md`,
    sections(['Hand-built', 'Searched', 'Slowest found'])
  );
  write(`${FOLDER}/cases/all-equal.json`, '[1, 1, 1]\n');
  await advanceTo(run, 'benchmark');
  return run;
}

async function won(): Promise<Engine> {
  const run = await attacked(FAST);
  await advanceTo(run, 'port');
  return run;
}

function ported(): void {
  fs.copyFileSync(path.join(root, CANDIDATE), path.join(root, TARGET));
  remove(CANDIDATE);
}

describe('the perf flow, run', () => {
  it('takes a slow algorithm to a faster one that was verified, timed against the original and approved', async () => {
    install();
    const run = await won();

    expect(read(`${FOLDER}/proof/original.mjs`)).toBe(SLOW);
    expect(read(`${FOLDER}/results.json`)).toContain('"pass": true');
    ported();
    await advanceTo(run, 'ship');

    write(
      `${FOLDER}/learnings.md`,
      sections(['What worked', 'What failed', 'Rules'])
    );
    run.setOutput('summary', 'The sum no longer waits.');
    expect((await advance(run)).outcome).toBe('escalated');
    run.approveRun(undefined, {by: 'chris'});
    expect((await advance(run)).outcome).toBe('completed');
    expect(run.verifyLedger().ok).toBe(true);
    const report = read(`${FOLDER}/report.md`);
    expect(report).toContain('The candidate wins');
    expect(report).toContain(
      `${TARGET} agrees with the reference on 200 distinct input(s)`
    );
  });
});

describe('the definition', () => {
  it('is refused with every problem named, before anything is run', async () => {
    install();
    const run = await specified();
    write(
      `${FOLDER}/perf.json`,
      JSON.stringify({
        target: 'src/missing.mjs',
        candidate: '../elsewhere.mjs',
        verify: 'node verify.mjs',
        bench: '',
        memory: true,
      })
    );

    const {refused} = await advance(run);

    expect(refused).toContain('it has "memory", which it does not take');
    expect(refused).toContain(
      '"target" (src/missing.mjs) is not a file that exists'
    );
    expect(refused).toContain(
      '"candidate" (../elsewhere.mjs) is outside the repository'
    );
    expect(refused).toContain('"verify" does not name {impl}');
    expect(refused).toContain('"bench" must be a command');
    expect(exists(`${FOLDER}/proof`)).toBe(false);
  });

  it('keeps the candidate apart from the original, and out of lilcaddie’s own files', async () => {
    install();
    const run = await specified();

    write(`${FOLDER}/perf.json`, perf({candidate: TARGET}));
    expect((await advance(run)).refused).toContain(
      '"candidate" is the same file as "target"'
    );

    write(`${FOLDER}/perf.json`, perf({target: LOOP}));
    expect((await advance(run)).refused).toContain(
      "is one of lilcaddie's own files or this run's"
    );
  });
});

describe('the reference', () => {
  it('must say how many distinct inputs it compared, and compare enough', async () => {
    install();
    const run = await specified();

    write('COUNTED', 'all good\n');
    expect((await advance(run)).refused).toContain(
      'printed no line "CASES: <number>"'
    );

    write('COUNTED', 'CASES: 12\n');
    expect((await advance(run)).refused).toContain(
      'compared 12 distinct input(s) and at least 100 must be compared'
    );
    expect(exists(`${FOLDER}/proof/baseline.json`)).toBe(false);
  });

  it('is not recorded with a workload too short to time', async () => {
    install({'"minBenchMs": 200': '"minBenchMs": 60000'});
    const run = await specified();

    const {refused} = await advance(run);

    expect(refused).toContain('lilcaddie times the whole process');
    expect(refused).toContain('Make the bench script do more work');
    expect(exists(`${FOLDER}/proof/baseline.json`)).toBe(false);
  });
});

describe('a candidate', () => {
  it('has to exist, and to agree with the reference', async () => {
    install();
    const run = await referenced();

    expect((await advance(run)).refused).toContain(
      `There is no candidate yet: ${CANDIDATE} does not exist`
    );

    write(CANDIDATE, WRONG);
    const {refused} = await advance(run);
    expect(refused).toContain(
      `${CANDIDATE} does not agree with the reference. Fix ${CANDIDATE}, not the reference.`
    );
    expect(refused).toContain('input [1,2]: expected 3, got 4');
    expect(run.status().phase?.id).toBe('reduce');
  });

  it('is not timed until a worst case is kept', async () => {
    install();
    const run = await referenced();
    write(CANDIDATE, FAST);
    await advanceTo(run, 'worst-case');
    write(
      `${FOLDER}/worst-cases.md`,
      sections(['Hand-built', 'Searched', 'Slowest found'])
    );

    expect((await advance(run)).refused).toContain(
      `${FOLDER}/cases/ holds 0 file(s) and at least 1 must be there`
    );
  });

  it('that is slower does not win, is not timed twice, and goes back to the reduction', async () => {
    install();
    const run = await attacked(SLOWER);

    const lost = await advance(run);
    expect(lost.outcome).toBe('retry');
    expect(lost.refused).toContain('The candidate does not win');
    expect(read(`${FOLDER}/results.json`)).toContain('"pass": false');

    const again = await advance(run);
    expect(again.outcome).toBe('goto');
    expect(again.refused).toContain(
      'This is the candidate that was timed and did not win'
    );
    expect(again.refused).toContain('Nothing was run.');
    expect(run.status().phase?.id).toBe('reduce');
  });

  it('is not timed against an original that was changed', async () => {
    install();
    const run = await attacked(FAST);
    write(TARGET, FAST);

    const {refused} = await advance(run);

    expect(refused).toContain(
      `${TARGET} was changed after it was recorded as the original`
    );
    expect(refused).toContain(`${FOLDER}/proof/original.mjs is a copy`);
    expect(exists(`${FOLDER}/results.json`)).toBe(false);
  });
});

describe('the text that ships', () => {
  it('is the text that was timed: the original left in place is refused', async () => {
    install();
    const run = await won();

    expect((await advance(run)).refused).toContain(
      `${TARGET} is still the original`
    );
  });

  it('is the text that was timed: a change made while moving it is refused', async () => {
    install();
    const run = await won();
    write(TARGET, `${FAST}// tidied\n`);
    remove(CANDIDATE);

    expect((await advance(run)).refused).toContain(
      `${TARGET} is not the text that was timed`
    );
  });

  it('leaves no second copy behind', async () => {
    install();
    const run = await won();
    fs.copyFileSync(path.join(root, CANDIDATE), path.join(root, TARGET));

    expect((await advance(run)).refused).toContain(`Remove ${CANDIDATE}`);

    remove(CANDIDATE);
    await advanceTo(run, 'ship');
  });
});
