/**
 * What the Teach page is given, built from a real store and real files.
 *
 * The measuring gate here is a stand-in that reports whatever the file
 * MEASURED holds, so a test decides what each "measurement" found without
 * any model being run.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {openProject} from '@looprig/core';
import {sha256} from '@looprig/shared';
import {writeFixture} from '@looprig/testing';

import {API, teachSchema, type TeachRunView, type TeachView} from './api.js';
import {startViewer, type Viewer} from './server.js';
import {teachView} from './teach.js';

let root: string;
let viewer: Viewer | undefined;

const FOLDER = 'docs/teach/replies';
const TARGET = 'prompts/reply.md';
const ORIGINAL = 'Answer the customer politely.\n';
const TAUGHT = `${ORIGINAL}Refunds are given within thirty days.\n`;

const MEASURING_GATE = `
import * as fs from 'node:fs';
import * as path from 'node:path';

export default context => {
  const measured = JSON.parse(
    fs.readFileSync(path.join(context.root, 'MEASURED'), 'utf8')
  );
  return measured === null
    ? {pass: false, message: 'Nothing was run.'}
    : {
        pass: measured.student >= measured.needed,
        message: 'Measured.',
        evidence: measured,
      };
};
`;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-teach-view-'));
  writeFixture(root, 'page/index.html', '<!doctype html><title>page</title>');
  writeFixture(root, '.looprig/gates/bench-met.mjs', MEASURING_GATE);
  writeFixture(root, '.looprig/loops/teach.json', {
    name: 'teach',
    phases: [
      {id: 'benchmark', outputs: {slug: {pattern: '^[a-z][a-z0-9-]*$'}}},
      {
        id: 'teach',
        gates: [{type: 'custom', name: 'bench-met', options: {area: 'teach'}}],
        onFail: {retry: 5, then: 'escalate'},
      },
    ],
  });
  writeFixture(root, '.looprig/loops/other.json', {
    name: 'other',
    phases: [{id: 'only', gates: [{type: 'file', path: 'DONE'}]}],
  });
});

afterEach(async () => {
  await viewer?.close();
  viewer = undefined;
  // Fails on Windows if the store was left open.
  fs.rmSync(root, {recursive: true, force: true});
});

/** What the benchmark gates leave in a run's folder once it has been taught. */
function writeRecords(): void {
  writeFixture(root, TARGET, TAUGHT);
  writeFixture(root, `${FOLDER}/bench.json`, {
    target: TARGET,
    tasks: [
      {id: 'tone', prompt: 'Reply to a complaint.', rubric: 'Is polite.'},
      {id: 'window', prompt: 'Refund?', check: 'grep -q thirty {answer}'},
      {id: 'renewal', prompt: 'When?', check: 'x {answer}', holdout: true},
    ],
  });
  writeFixture(root, `${FOLDER}/proof/baseline.json`, {
    all: 0.9,
    held: 1,
    scores: {tone: 0.9, window: 1, renewal: 1},
  });
  writeFixture(root, `${FOLDER}/proof/original.md`, ORIGINAL);
  writeFixture(root, `${FOLDER}/results.json`, {
    instructionsSha256: sha256(TAUGHT),
    scores: {tone: 0.9, window: 0},
  });
}

const measure = (found: unknown): void => {
  writeFixture(root, 'MEASURED', JSON.stringify(found));
};

/**
 * A teach run measured twice: behind at 0.40, then, after one request that
 * ran nothing, level with the teacher at 0.90.
 */
async function taught(): Promise<TeachView> {
  const session = openProject(root, {actor: 'test'});
  try {
    session.engine.startRun('teach', {goal: `Teach ${TARGET}`});
    session.engine.setOutput('slug', 'replies');
    await session.engine.advance();
    const scores = {teacher: 0.9, needed: 0.85, teacherHeldOut: 1};
    measure({
      ...scores,
      student: 0.4,
      studentHeldOut: 0,
      scores: {tone: 0.8, window: 0},
    });
    await session.engine.advance();
    measure(null);
    await session.engine.advance();
    measure({
      ...scores,
      student: 0.9,
      studentHeldOut: 1,
      scores: {tone: 0.9, window: 0},
    });
    await session.engine.advance();
    return teachView(session.engine, root);
  } finally {
    session.close();
  }
}

const only = (view: TeachView): TeachRunView => {
  const [run] = view.runs;
  if (run === undefined) throw new Error('no teach run');
  return run;
};

describe('a teach run, as the page is given it', () => {
  it('has every measurement in order, with what the student needed, and counts the requests that ran nothing', async () => {
    writeRecords();
    const run = only(await taught());

    expect(run).toMatchObject({
      loop: 'teach',
      slug: 'replies',
      folder: FOLDER,
      target: TARGET,
      status: 'completed',
      assessment: 'meets',
      teacher: {all: 0.9, heldOut: 1},
      refusals: 1,
    });
    expect(
      run.measurements.map(found => [
        found.phase,
        found.student,
        found.needed,
        found.studentHeldOut,
        found.pass,
      ])
    ).toEqual([
      ['teach', 0.4, 0.85, 0, false],
      ['teach', 0.9, 0.85, 1, true],
    ]);
    // Recorded without a held-out bar of its own: the margin over every
    // task, 0.05 here, is what applied.
    expect(run.measurements[0]?.neededHeldOut).toBeCloseTo(0.95);
  });

  it('assesses each task against the teacher, the furthest behind first, and shows no score for a held-out one', async () => {
    writeRecords();
    const run = only(await taught());

    expect(
      run.tasks.map(task => [
        task.id,
        task.scoredBy,
        task.teacher,
        task.student,
        task.verdict,
      ])
    ).toEqual([
      ['window', 'check', 1, 0, 'behind'],
      ['tone', 'rubric', 0.9, 0.9, 'met'],
      ['renewal', 'check', 1, null, 'withheld'],
    ]);
    // How each task moved, measurement by measurement; nothing for the
    // held-out one.
    expect(run.tasks.map(task => task.history)).toEqual([
      [0, 0],
      [0.8, 0.9],
      [],
    ]);
  });

  it('compares the instruction file with how it was, and says whether it is the file that was measured', async () => {
    writeRecords();
    const run = only(await taught());

    expect(run.instructions).toMatchObject({
      added: 1,
      removed: 0,
      truncated: false,
      asMeasured: true,
    });
    expect(run.instructions?.lines).toEqual([
      {
        kind: 'same',
        text: 'Answer the customer politely.',
        before: 1,
        after: 1,
      },
      {
        kind: 'added',
        text: 'Refunds are given within thirty days.',
        before: null,
        after: 2,
      },
    ]);

    // Edited after the last measurement: the scores are for another file.
    writeFixture(root, TARGET, `${TAUGHT}Always offer a discount.\n`);
    const session = openProject(root, {actor: 'test'});
    try {
      expect(only(teachView(session.engine, root)).instructions).toMatchObject({
        added: 2,
        asMeasured: false,
      });
    } finally {
      session.close();
    }
  });

  it('is behind when its last measurement fell short, whatever came before', async () => {
    writeRecords();
    await taught();
    const session = openProject(root, {actor: 'test'});
    try {
      session.engine.startRun('teach', {goal: 'Again'});
      session.engine.setOutput('slug', 'replies');
      await session.engine.advance();
      measure({student: 0.5, teacher: 0.9, needed: 0.85});
      await session.engine.advance();

      const view = teachView(session.engine, root);

      // The newest run first; the earlier one is still there.
      expect(view.runs.map(run => run.assessment)).toEqual(['behind', 'meets']);
      expect(view.runs[0]?.measurements[0]).toMatchObject({
        studentHeldOut: null,
        teacherHeldOut: null,
        neededHeldOut: null,
      });
    } finally {
      session.close();
    }
  });

  it('shows a run that has measured nothing as not measured, with nothing invented', () => {
    const session = openProject(root, {actor: 'test'});
    try {
      session.engine.startRun('teach', {goal: `Teach ${TARGET}`});

      expect(only(teachView(session.engine, root))).toMatchObject({
        slug: null,
        folder: null,
        target: null,
        assessment: 'unmeasured',
        teacher: null,
        measurements: [],
        tasks: [],
        instructions: null,
        lessons: null,
      });
    } finally {
      session.close();
    }
  });

  it('leaves out runs of workflows that teach nothing', async () => {
    const session = openProject(root, {actor: 'test'});
    try {
      session.engine.startRun('other');
      await session.engine.advance();

      expect(teachView(session.engine, root).runs).toEqual([]);
    } finally {
      session.close();
    }
  });

  it('reads no file outside the repository, whatever the benchmark names', async () => {
    writeRecords();
    const outside = path.join(path.dirname(root), `${path.basename(root)}.md`);
    fs.writeFileSync(outside, 'Not part of this project.\n');
    try {
      writeFixture(root, `${FOLDER}/bench.json`, {
        target: `../${path.basename(outside)}`,
        tasks: [],
      });

      const run = only(await taught());

      expect(run.instructions).toBeNull();
      expect(JSON.stringify(run)).not.toContain('Not part of this project');
    } finally {
      fs.rmSync(outside, {force: true});
    }
  });

  it('shows a record that is not in the form expected as not there yet', async () => {
    writeRecords();
    writeFixture(root, `${FOLDER}/proof/baseline.json`, '{"all": "high"');
    writeFixture(
      root,
      `${FOLDER}/lessons.md`,
      '## Round 1\nNamed the window.\n'
    );

    const run = only(await taught());

    expect(run.teacher).toBeNull();
    expect(run.tasks.map(task => task.teacher)).toEqual([null, null, null]);
    // What the store holds is unaffected by a file that cannot be read.
    expect(run.measurements).toHaveLength(2);
    expect(run.lessons).toBe('## Round 1\nNamed the window.\n');
  });
});

describe('the viewer', () => {
  it('answers with the teach runs at /api/teach, in the form the page parses', async () => {
    writeRecords();
    await taught();
    viewer = await startViewer({
      cwd: root,
      port: 0,
      assetsDir: path.join(root, 'page'),
    });

    const response = await fetch(`${viewer.url}${API.teach.slice(1)}`, {
      headers: {authorization: `Bearer ${viewer.key}`},
    });

    expect(response.status).toBe(200);
    const view = teachSchema.parse(await response.json());
    expect(only(view)).toMatchObject({assessment: 'meets', slug: 'replies'});
  });
});
