import * as fs from 'node:fs';
import * as path from 'node:path';

import type {Engine, GateEvaluation, Loop, RunRow} from '@lilcaddie/core';
import {
  NAME_PATTERN,
  isInside,
  lf,
  sha256,
  stripBom,
  truncate,
} from '@lilcaddie/shared';
import {z} from 'zod';

import type {
  TaskVerdict,
  TeachAssessment,
  TeachRunView,
  TeachTaskView,
  TeachView,
} from './api.js';
import {diffLines} from './diff.js';

const RUNS_SCANNED = 50;
const MAX_TEACH_RUNS = 12;
const MAX_LESSON_CHARS = 6_000;
const MAX_FILE_BYTES = 1_000_000;

const BENCH_GATE = 'bench-';
const BENCH_GATE_ID = `custom:${BENCH_GATE}`;
const MEASURING_GATE_ID = 'custom:bench-met';
const DEFAULT_AREA = 'teach';
const LIVE: ReadonlySet<string> = new Set(['active', 'paused', 'escalated']);
const EPSILON = 1e-9;

const benchSchema = z.object({
  target: z.string(),
  tasks: z.array(
    z.object({
      id: z.string(),
      check: z.string().optional(),
      holdout: z.boolean().optional(),
    })
  ),
});
const baselineSchema = z.object({
  all: z.number(),
  held: z.number().nullable().optional(),
  scores: z.record(z.string(), z.number()),
});
const resultsSchema = z.object({
  instructionsSha256: z.string(),
  scores: z.record(z.string(), z.number()),
});
const measuredSchema = z.object({
  student: z.number(),
  teacher: z.number(),
  needed: z.number(),
  studentHeldOut: z.number().optional(),
  teacherHeldOut: z.number().optional(),
  neededHeldOut: z.number().optional(),
  scores: z.record(z.string(), z.number()).optional(),
});

function readText(root: string, relative: string): string | null {
  const file = path.resolve(root, relative);
  if (!isInside(root, file)) return null;
  try {
    if (fs.statSync(file).size > MAX_FILE_BYTES) return null;
    return stripBom(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function readRecord<T>(
  root: string,
  relative: string,
  schema: z.ZodType<T>
): T | null {
  const text = readText(root, relative);
  if (text === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function benchArea(loop: Loop | null): string | null {
  for (const phase of loop?.phases ?? []) {
    for (const gate of phase.gates) {
      if (gate.type !== 'custom' || !gate.name.startsWith(BENCH_GATE)) continue;
      const area = gate.options['area'];
      return typeof area === 'string' && NAME_PATTERN.test(area)
        ? area
        : DEFAULT_AREA;
    }
  }
  return null;
}

const VERDICT_ORDER: Readonly<Record<TaskVerdict, number>> = {
  behind: 0,
  met: 1,
  withheld: 2,
  unmeasured: 3,
};

function taskViews(
  bench: z.infer<typeof benchSchema>,
  baseline: z.infer<typeof baselineSchema> | null,
  results: z.infer<typeof resultsSchema> | null,
  rounds: ReadonlyArray<Readonly<Record<string, number>> | undefined>
): TeachTaskView[] {
  return bench.tasks
    .map((task): TeachTaskView => {
      const holdout = task.holdout === true;
      const teacher = baseline?.scores[task.id] ?? null;
      const student = holdout ? null : (results?.scores[task.id] ?? null);
      return {
        id: task.id,
        scoredBy: task.check === undefined ? 'rubric' : 'check',
        holdout,
        teacher,
        student,
        history: holdout ? [] : rounds.map(scores => scores?.[task.id] ?? null),
        verdict: holdout
          ? 'withheld'
          : student === null
            ? 'unmeasured'
            : student + EPSILON >= (teacher ?? 0)
              ? 'met'
              : 'behind',
      };
    })
    .sort((a, b) => {
      const order = VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict];
      if (order !== 0) return order;
      const gap = (task: TeachTaskView): number =>
        (task.teacher ?? 0) - (task.student ?? 0);
      return gap(b) - gap(a);
    });
}

function runView(
  engine: Engine,
  root: string,
  run: RunRow,
  history: readonly GateEvaluation[],
  area: string
): TeachRunView {
  const named = engine.outputsFor(run.id)['slug'];
  const slug =
    typeof named === 'string' && NAME_PATTERN.test(named) ? named : null;
  const folder = slug === null ? null : `docs/${area}/${slug}`;
  const inFolder = <T>(file: string, schema: z.ZodType<T>): T | null =>
    folder === null ? null : readRecord(root, `${folder}/${file}`, schema);
  const bench = inFolder('bench.json', benchSchema);
  const baseline = inFolder('proof/baseline.json', baselineSchema);
  const results = inFolder('results.json', resultsSchema);

  const asked = history.filter(row => row.gate === MEASURING_GATE_ID);
  const rounds: Array<Readonly<Record<string, number>> | undefined> = [];
  const measurements = asked.flatMap(row => {
    let evidence: unknown;
    try {
      evidence = JSON.parse(row.evidence);
    } catch {
      return [];
    }
    const measured = measuredSchema.safeParse(evidence);
    if (!measured.success) return [];
    rounds.push(measured.data.scores);
    return [
      {
        seq: row.eventSeq,
        at: row.createdAt,
        phase: row.phase,
        student: measured.data.student,
        teacher: measured.data.teacher,
        needed: measured.data.needed,
        studentHeldOut: measured.data.studentHeldOut ?? null,
        teacherHeldOut: measured.data.teacherHeldOut ?? null,
        neededHeldOut:
          measured.data.neededHeldOut ??
          (measured.data.teacherHeldOut === undefined
            ? null
            : measured.data.teacherHeldOut -
              (measured.data.teacher - measured.data.needed)),
        pass: row.pass,
      },
    ];
  });

  const original =
    folder === null ? null : readText(root, `${folder}/proof/original.md`);
  const current = bench === null ? null : readText(root, bench.target);
  const last = measurements.at(-1);
  const assessment: TeachAssessment =
    last !== undefined
      ? last.pass
        ? 'meets'
        : 'behind'
      : baseline !== null
        ? 'baseline'
        : 'unmeasured';
  const lessons =
    folder === null ? null : readText(root, `${folder}/lessons.md`);
  return {
    runId: run.id,
    loop: run.loop,
    goal: run.goal,
    status: run.status,
    live: LIVE.has(run.status),
    phase: run.phase,
    startedAt: run.startedAt,
    slug,
    folder,
    target: bench?.target ?? null,
    assessment,
    teacher:
      baseline === null
        ? null
        : {all: baseline.all, heldOut: baseline.held ?? null},
    measurements,
    refusals: asked.length - measurements.length,
    tasks: bench === null ? [] : taskViews(bench, baseline, results, rounds),
    instructions:
      original === null || current === null
        ? null
        : {
            ...diffLines(original, current),
            asMeasured:
              results === null
                ? null
                : sha256(lf(current)) === results.instructionsSha256,
          },
    lessons: lessons === null ? null : truncate(lessons, MAX_LESSON_CHARS),
  };
}

export function teachView(engine: Engine, root: string): TeachView {
  const defined = engine.loopNames();
  const runs: TeachRunView[] = [];
  for (const run of engine.runs(RUNS_SCANNED)) {
    if (runs.length === MAX_TEACH_RUNS) break;
    const area = benchArea(
      defined.includes(run.loop) ? engine.loop(run.loop) : null
    );
    const history = engine
      .gateHistory(run.id)
      .filter(row => row.gate.startsWith(BENCH_GATE_ID));
    if (area === null && history.length === 0) continue;
    runs.push(runView(engine, root, run, history, area ?? DEFAULT_AREA));
  }
  return {runs};
}
