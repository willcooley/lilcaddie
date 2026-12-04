import {and, desc, eq, inArray, isNull, like, sql} from 'drizzle-orm';
import {z} from 'zod';

import {canonicalJson, type RunId} from '@lilcaddie/shared';

import {
  BRIEFING_ACTIVITY,
  EXPOSURE_ACTIVITY,
  briefingRecordSchema,
  exposureRecordSchema,
  readRecord,
  type ExposureRecord,
} from '../activity/session_records.js';
import {
  activity,
  gateResults,
  memories,
  outputs,
  runs,
} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {
  LEARNING_AFTER_FAILURES,
  LEARNING_KEY_PREFIX,
  learningKey,
  proposedLearnings,
  type ProposedLearning,
} from './learning.js';

const MAX_EXPOSURES = 5_000;
const MAX_EVALUATIONS = 50_000;
const MAX_MEMORIES = 50;
const RANKING_EXPOSURES = 500;
const RANKING_EVALUATIONS = 5_000;
export const PROMOTE_AFTER_PHASES = 5;
export const PROMOTE_AFTER_RUNS = 3;
export const BROKEN_AFTER_PHASES = 2;
const MAX_CANDIDATES = 20;
const MAX_REPEATED_FAILURES = 5_000;

export interface Outcomes {
  readonly shown: number;
  readonly passed: number;
  readonly firstTry: number;
  readonly failedEvaluations: number;
}

export interface SurfaceOutcome extends Outcomes {
  readonly loop: string;
  readonly phase: string;
  readonly instructions: string;
  readonly skill: string | null;
}

export interface MemoryOutcome extends Outcomes {
  readonly id: string;
  readonly content: string | null;
}

export interface SkillCandidate extends MemoryOutcome {
  readonly runs: number;
}

export interface GateCandidate {
  readonly id: string;
  readonly content: string;
  readonly loop: string;
  readonly phase: string;
  readonly gate: string;
  readonly shown: number;
  readonly brokenAgain: number;
}

export interface TuneReport {
  readonly surfaces: readonly SurfaceOutcome[];
  readonly memories: readonly MemoryOutcome[];
  readonly proposed: readonly ProposedLearning[];
  readonly toSkill: readonly SkillCandidate[];
  readonly toGate: readonly GateCandidate[];
  readonly exposures: number;
  readonly briefings: number;
  readonly unread: number;
}

interface PhaseResult {
  readonly passed: boolean;
  readonly failedEvaluations: number;
}

const NEVER_EVALUATED: PhaseResult = {passed: false, failedEvaluations: 0};

const failuresSchema = z.object({failures: z.number()});

const phaseKey = (runId: RunId, phase: string): string => `${runId}\n${phase}`;

function phaseResults(
  conn: Conn,
  limit = MAX_EVALUATIONS
): Map<string, PhaseResult> {
  const rows = conn
    .select({
      runId: gateResults.runId,
      phase: gateResults.phase,
      failures: sql<unknown>`sum(case when ${gateResults.pass} = 0 and ${gateResults.enforced} = 1 then 1 else 0 end)`,
    })
    .from(gateResults)
    .groupBy(gateResults.runId, gateResults.phase, gateResults.eventSeq)
    .orderBy(desc(gateResults.eventSeq))
    .limit(limit)
    .all();
  const results = new Map<string, PhaseResult>();
  for (const row of rows) {
    const failed = failuresSchema.parse(row).failures > 0;
    const key = phaseKey(row.runId, row.phase);
    const known = results.get(key);
    results.set(key, {
      passed: known === undefined ? !failed : known.passed,
      failedEvaluations: (known?.failedEvaluations ?? 0) + (failed ? 1 : 0),
    });
  }
  return results;
}

const NOTHING_SHOWN: Outcomes = {
  shown: 0,
  passed: 0,
  firstTry: 0,
  failedEvaluations: 0,
};

function count(known: Outcomes, result: PhaseResult): Outcomes {
  return {
    shown: known.shown + 1,
    passed: known.passed + (result.passed ? 1 : 0),
    firstTry:
      known.firstTry +
      (result.passed && result.failedEvaluations === 0 ? 1 : 0),
    failedEvaluations: known.failedEvaluations + result.failedEvaluations,
  };
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const firstDifference = (...comparisons: readonly number[]): number =>
  comparisons.find(comparison => comparison !== 0) ?? 0;

interface Shown {
  readonly surfaces: ReadonlyMap<string, ReadonlySet<string>>;
  readonly surfaceOf: ReadonlyMap<string, ExposureRecord>;
  readonly memories: ReadonlyMap<string, ReadonlySet<string>>;
  readonly records: number;
  readonly briefings: number;
  readonly unread: number;
}

function readShown(conn: Conn, limit: number): Shown {
  const rows = conn
    .select({runId: activity.runId, name: activity.name, args: activity.args})
    .from(activity)
    .where(inArray(activity.name, [EXPOSURE_ACTIVITY, BRIEFING_ACTIVITY]))
    .orderBy(desc(activity.id))
    .limit(limit)
    .all();
  let unread = 0;
  let briefings = 0;
  const surfaces = new Map<string, Set<string>>();
  const memoryShown = new Map<string, Set<string>>();
  const surfaceOf = new Map<string, ExposureRecord>();
  const note = (
    shown: Map<string, Set<string>>,
    key: string,
    phase: string
  ): void => {
    const phases = shown.get(key) ?? new Set<string>();
    phases.add(phase);
    shown.set(key, phases);
  };
  for (const row of rows) {
    if (row.name === BRIEFING_ACTIVITY) {
      briefings += 1;
      const briefing = readRecord(briefingRecordSchema, row.args);
      if (briefing === null) {
        unread += 1;
      } else if (row.runId !== null && briefing.phase !== null) {
        const phase = phaseKey(row.runId, briefing.phase);
        for (const id of briefing.memories) note(memoryShown, id, phase);
      }
      continue;
    }
    const exposure = readRecord(exposureRecordSchema, row.args);
    if (exposure === null || row.runId === null) {
      unread += 1;
      continue;
    }
    const phase = phaseKey(row.runId, exposure.phase);
    const surface = [
      exposure.loop,
      exposure.phase,
      exposure.instructions,
      exposure.skill ?? '',
    ].join('\n');
    surfaceOf.set(surface, exposure);
    note(surfaces, surface, phase);
    for (const id of exposure.memories) note(memoryShown, id, phase);
  }
  return {
    surfaces,
    surfaceOf,
    memories: memoryShown,
    records: rows.length,
    briefings,
    unread,
  };
}

export interface TrackRecord {
  readonly baseline: number;
  readonly memories: ReadonlyMap<string, Outcomes>;
}

export const NO_TRACK_RECORD: TrackRecord = {baseline: 0, memories: new Map()};

export function trackRecord(conn: Conn, except?: RunId): TrackRecord {
  const shown = readShown(conn, RANKING_EXPOSURES);
  if (shown.memories.size === 0) return NO_TRACK_RECORD;
  const results = phaseResults(conn, RANKING_EVALUATIONS);
  const left = except === undefined ? null : `${except}\n`;
  const counted = (phase: string): PhaseResult | undefined =>
    left !== null && phase.startsWith(left) ? undefined : results.get(phase);

  const everyPhase = new Map<string, PhaseResult>();
  const byMemory = new Map<string, Outcomes>();
  for (const [id, phases] of shown.memories) {
    let outcomes = NOTHING_SHOWN;
    for (const phase of phases) {
      const result = counted(phase);
      if (result === undefined) continue;
      everyPhase.set(phase, result);
      outcomes = count(outcomes, result);
    }
    if (outcomes.shown > 0) byMemory.set(id, outcomes);
  }
  let all = NOTHING_SHOWN;
  for (const result of everyPhase.values()) all = count(all, result);
  return {
    baseline: all.shown === 0 ? 0 : all.firstTry / all.shown,
    memories: byMemory,
  };
}

const runOf = (phase: string): string => phase.slice(0, phase.indexOf('\n'));

function brokenLessons(
  conn: Conn,
  shown: ReadonlyMap<string, ReadonlySet<string>>
): GateCandidate[] {
  const lessons = conn
    .select({id: memories.id, key: memories.key, content: memories.content})
    .from(memories)
    .where(
      and(
        isNull(memories.supersededBy),
        isNull(memories.retiredAt),
        like(memories.key, `${LEARNING_KEY_PREFIX}%`)
      )
    )
    .limit(MAX_MEMORIES)
    .all();
  if (lessons.length === 0) return [];
  const byKey = new Map(lessons.map(lesson => [lesson.key, lesson]));
  const repeated = conn
    .select({
      runId: gateResults.runId,
      loop: runs.loop,
      phase: gateResults.phase,
      gate: gateResults.gate,
    })
    .from(gateResults)
    .innerJoin(runs, eq(runs.id, gateResults.runId))
    .where(
      and(
        eq(gateResults.pass, false),
        eq(gateResults.enforced, true),
        eq(gateResults.evaluated, true)
      )
    )
    .groupBy(gateResults.runId, gateResults.phase, gateResults.gate)
    .having(sql`count(*) >= ${LEARNING_AFTER_FAILURES}`)
    .orderBy(desc(sql`max(${gateResults.eventSeq})`))
    .limit(MAX_REPEATED_FAILURES)
    .all();
  const candidates = new Map<string, GateCandidate>();
  for (const row of repeated) {
    const lesson = byKey.get(learningKey(row.loop, row.phase, row.gate));
    const phases = lesson === undefined ? undefined : shown.get(lesson.id);
    if (lesson === undefined || phases === undefined) continue;
    if (!phases.has(phaseKey(row.runId, row.phase))) continue;
    const known = candidates.get(lesson.id);
    candidates.set(lesson.id, {
      id: lesson.id,
      content: lesson.content,
      loop: row.loop,
      phase: row.phase,
      gate: row.gate,
      shown: phases.size,
      brokenAgain: (known?.brokenAgain ?? 0) + 1,
    });
  }
  return [...candidates.values()]
    .filter(candidate => candidate.brokenAgain >= BROKEN_AFTER_PHASES)
    .sort((a, b) =>
      firstDifference(b.brokenAgain - a.brokenAgain, byText(a.id, b.id))
    )
    .slice(0, MAX_CANDIDATES);
}

export function tuneReport(conn: Conn): TuneReport {
  const shown = readShown(conn, MAX_EXPOSURES);
  const results = phaseResults(conn);
  const {surfaceOf, briefings, unread} = shown;
  const surfaceShown = shown.surfaces;
  const memoryShown = shown.memories;

  const outcomesOf = (phases: ReadonlySet<string>): Outcomes => {
    let outcomes = NOTHING_SHOWN;
    for (const phase of phases) {
      outcomes = count(outcomes, results.get(phase) ?? NEVER_EVALUATED);
    }
    return outcomes;
  };

  const surfaces = [...surfaceShown.entries()]
    .flatMap(([key, phases]): SurfaceOutcome[] => {
      const exposure = surfaceOf.get(key);
      if (exposure === undefined) return [];
      return [
        {
          loop: exposure.loop,
          phase: exposure.phase,
          instructions: exposure.instructions,
          skill: exposure.skill,
          ...outcomesOf(phases),
        },
      ];
    })
    .sort((a, b) =>
      firstDifference(
        byText(a.loop, b.loop),
        byText(a.phase, b.phase),
        b.shown - a.shown,
        byText(a.instructions, b.instructions)
      )
    );

  const ranked = [...memoryShown.entries()]
    .map(([id, phases]) => ({
      id,
      runs: new Set([...phases].map(runOf)).size,
      ...outcomesOf(phases),
    }))
    .sort((a, b) => firstDifference(b.shown - a.shown, byText(a.id, b.id)))
    .slice(0, MAX_MEMORIES);
  const contents = new Map<string, string>(
    ranked.length === 0
      ? []
      : conn
          .select({id: memories.id, content: memories.content})
          .from(memories)
          .where(
            inArray(
              sql<string>`${memories.id}`,
              ranked.map(memory => memory.id)
            )
          )
          .all()
          .map(row => [row.id, row.content])
  );

  const reported = ranked.map(({runs: from, ...memory}) => ({
    memory: {...memory, content: contents.get(memory.id) ?? null},
    runs: from,
  }));
  return {
    surfaces,
    memories: reported.map(({memory}) => memory),
    proposed: proposedLearnings(conn),
    toSkill: reported
      .filter(
        ({memory, runs: from}) =>
          memory.content !== null &&
          memory.shown >= PROMOTE_AFTER_PHASES &&
          from >= PROMOTE_AFTER_RUNS
      )
      .map(({memory, runs: from}) => ({...memory, runs: from}))
      .slice(0, MAX_CANDIDATES),
    toGate: brokenLessons(conn, memoryShown),
    exposures: shown.records - briefings,
    briefings,
    unread,
  };
}

const TUNE_WON_GATE = 'custom:tune-won';
const SLUG_OUTPUT = 'slug';
const MAX_TUNINGS = 50;

const wonEvidenceSchema = z.looseObject({candidateDigest: z.string()});

export function tuningWon(conn: Conn, slug: string, digest: string): boolean {
  const named = conn
    .select({runId: outputs.runId})
    .from(outputs)
    .innerJoin(runs, eq(runs.id, outputs.runId))
    .where(
      and(
        eq(outputs.key, SLUG_OUTPUT),
        eq(outputs.value, canonicalJson(slug)),
        eq(runs.status, 'completed')
      )
    )
    .orderBy(desc(outputs.id))
    .limit(MAX_TUNINGS)
    .all();
  for (const {runId} of named) {
    const last = conn
      .select({pass: gateResults.pass, evidence: gateResults.evidence})
      .from(gateResults)
      .where(
        and(eq(gateResults.runId, runId), eq(gateResults.gate, TUNE_WON_GATE))
      )
      .orderBy(desc(gateResults.id))
      .limit(1)
      .get();
    if (last?.pass !== true) continue;
    let json: unknown;
    try {
      json = JSON.parse(last.evidence);
    } catch {
      // Evidence too long to have been kept whole: it names no candidate.
      continue;
    }
    const evidence = wonEvidenceSchema.safeParse(json);
    if (evidence.success && evidence.data.candidateDigest === digest) {
      return true;
    }
  }
  return false;
}
