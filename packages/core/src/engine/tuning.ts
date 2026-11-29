/**
 * How attempts came out, set beside what the agent had been shown: for each
 * version of a phase's instructions, and for each memory. Read-only.
 *
 * It joins the exposures `exposure.ts` records, and the memories a prompt
 * briefing showed (`briefing.ts`), with the gate results. It
 * reports counts and decides nothing: a handful of runs is not evidence, so
 * every row carries the number of runs it rests on.
 */
import {desc, inArray, sql} from 'drizzle-orm';
import {z} from 'zod';

import type {RunId} from '@looprig/shared';

import {
  BRIEFING_ACTIVITY,
  EXPOSURE_ACTIVITY,
  briefingRecordSchema,
  exposureRecordSchema,
  readRecord,
  type ExposureRecord,
} from '../activity/session_records.js';
import {activity, gateResults, memories} from '../store/schema.js';
import type {Conn} from '../store/store.js';

/**
 * Exposures and briefings read, newest first; bounds a long history
 * (ENGINEERING.md D10).
 */
const MAX_EXPOSURES = 5_000;
/** Gate evaluations read, newest first. */
const MAX_EVALUATIONS = 50_000;
/** Memories reported, most shown first. */
const MAX_MEMORIES = 50;

/** What is counted for anything a phase of a run was shown. */
export interface Outcomes {
  /** Phases of runs it was shown in. */
  readonly shown: number;
  /** Of those, how many had their gates pass in the end. */
  readonly passed: number;
  /** Of those, how many passed without one failed evaluation first. */
  readonly firstTry: number;
  /** Evaluations that failed, over all of them. */
  readonly failedEvaluations: number;
}

/** One version of a phase's instructions, and how its phases came out. */
export interface SurfaceOutcome extends Outcomes {
  readonly loop: string;
  readonly phase: string;
  /** The SHA-256 of the instructions. */
  readonly instructions: string;
  readonly skill: string | null;
}

/** One memory, and how the phases it was shown in came out. */
export interface MemoryOutcome extends Outcomes {
  readonly id: string;
  /** Its text, or null for an id no memory has. */
  readonly content: string | null;
}

export interface TuneReport {
  readonly surfaces: readonly SurfaceOutcome[];
  readonly memories: readonly MemoryOutcome[];
  /** Exposure records read. */
  readonly exposures: number;
  /** Prompt briefing records read. */
  readonly briefings: number;
  /** Of both, records that could not be read and were left out. */
  readonly unread: number;
}

/** How one phase of one run came out. */
interface PhaseResult {
  readonly passed: boolean;
  readonly failedEvaluations: number;
}

const NEVER_EVALUATED: PhaseResult = {passed: false, failedEvaluations: 0};

/** A `sql<T>` annotation is only a claim, so the aggregate is parsed. */
const failuresSchema = z.object({failures: z.number()});

const phaseKey = (runId: RunId, phase: string): string => `${runId}\n${phase}`;

/**
 * How each phase of each run came out, from its gate evaluations. A gate in
 * observe mode never blocks, so its failures are not counted.
 */
function phaseResults(conn: Conn): Map<string, PhaseResult> {
  const rows = conn
    .select({
      runId: gateResults.runId,
      phase: gateResults.phase,
      failures: sql<unknown>`sum(case when ${gateResults.pass} = 0 and ${gateResults.enforced} = 1 then 1 else 0 end)`,
    })
    .from(gateResults)
    .groupBy(gateResults.runId, gateResults.phase, gateResults.eventSeq)
    .orderBy(desc(gateResults.eventSeq))
    .limit(MAX_EVALUATIONS)
    .all();
  const results = new Map<string, PhaseResult>();
  for (const row of rows) {
    const failed = failuresSchema.parse(row).failures > 0;
    const key = phaseKey(row.runId, row.phase);
    const known = results.get(key);
    results.set(key, {
      // Newest first: the first evaluation met is the one that stands.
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

/** `known`, with one more phase of a run counted. */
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

/** The first comparison that tells two things apart, or 0 if none does. */
const firstDifference = (...comparisons: readonly number[]): number =>
  comparisons.find(comparison => comparison !== 0) ?? 0;

/**
 * Sets how phases came out beside what they were shown.
 *
 * A phase of a run counts once for each version of the instructions it was
 * shown and once for each memory, however many statuses or prompt briefings
 * showed them. A phase whose gates were never evaluated counts as shown and
 * not passed. A briefing given outside an active run belongs to no phase and
 * is read but not counted.
 */
export function tuneReport(conn: Conn): TuneReport {
  const rows = conn
    .select({runId: activity.runId, name: activity.name, args: activity.args})
    .from(activity)
    .where(inArray(activity.name, [EXPOSURE_ACTIVITY, BRIEFING_ACTIVITY]))
    .orderBy(desc(activity.id))
    .limit(MAX_EXPOSURES)
    .all();
  const results = phaseResults(conn);

  let unread = 0;
  let briefings = 0;
  // Each maps a key to the phases of runs that were shown it.
  const surfaceShown = new Map<string, Set<string>>();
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
    note(surfaceShown, surface, phase);
    for (const id of exposure.memories) note(memoryShown, id, phase);
  }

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
    .map(([id, phases]) => ({id, ...outcomesOf(phases)}))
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

  return {
    surfaces,
    memories: ranked.map(memory => ({
      ...memory,
      content: contents.get(memory.id) ?? null,
    })),
    exposures: rows.length - briefings,
    briefings,
    unread,
  };
}
