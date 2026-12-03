import {and, asc, eq} from 'drizzle-orm';
import {z} from 'zod';

import {LilCaddieError, nowIso, parseId, type RunId} from '@lilcaddie/shared';

import {parsePayload} from '../store/ledger.js';
import {events, runs} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {gateHistory} from './history.js';

export const CASE_FORMAT = 'lilcaddie.case/1';

export const MAX_CASE_BYTES = 1_000_000;

const entrySchema = z.looseObject({
  tree: z.looseObject({head: z.string().nullable()}).nullable().optional(),
});

const startSchema = z.looseObject({head: z.string().nullable().optional()});

const MAX_PHASES_ENTERED = 1_000;

const caseGateSchema = z.strictObject({
  gate: z.string(),
  passes: z.number().int().min(0),
  failures: z.number().int().min(0),
});

const casePhaseSchema = z.strictObject({
  phase: z.string(),
  evaluations: z.number().int().min(0),
  gates: z.array(caseGateSchema).readonly(),
});

const frozenCaseSchema = z.strictObject({
  format: z.literal(CASE_FORMAT),
  run: z.string().transform(id => parseId('run', id)),
  loop: z.string(),
  loopHash: z.string(),
  goal: z.string().nullable(),
  commit: z.string().nullable(),
  attempts: z.number().int().min(0),
  phases: z.array(casePhaseSchema).readonly(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  frozenAt: z.string(),
});

export type CaseGate = Readonly<z.infer<typeof caseGateSchema>>;
export type CasePhase = Readonly<z.infer<typeof casePhaseSchema>>;
export type FrozenCase = Readonly<z.infer<typeof frozenCaseSchema>>;

export function parseCase(text: string): FrozenCase {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (cause) {
    throw new LilCaddieError('That file is not JSON, so it is not a case.', {
      code: 'E_INVALID_INPUT',
      hint: 'A case is written by `lilcaddie case freeze <run-id>`, into .lilcaddie/cases/.',
      cause,
    });
  }
  const parsed = frozenCaseSchema.safeParse(json);
  if (!parsed.success) {
    throw new LilCaddieError(
      `That file is not a case: ${parsed.error.issues[0]?.message ?? 'it has the wrong shape'}.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `A case is written by \`lilcaddie case freeze <run-id>\` and says "format": "${CASE_FORMAT}". It is not edited by hand.`,
      }
    );
  }
  return parsed.data;
}

export interface GateCounts {
  readonly attempts: number;
  readonly phases: readonly CasePhase[];
}

export function countGates(conn: Conn, runId: RunId): GateCounts {
  const phases = new Map<
    string,
    {
      evaluations: Set<number>;
      gates: Map<string, {passes: number; failures: number}>;
    }
  >();
  const evaluations = new Set<number>();
  for (const result of gateHistory(conn, runId)) {
    evaluations.add(result.eventSeq);
    const phase = phases.get(result.phase) ?? {
      evaluations: new Set<number>(),
      gates: new Map<string, {passes: number; failures: number}>(),
    };
    phase.evaluations.add(result.eventSeq);
    const gate = phase.gates.get(result.gate) ?? {passes: 0, failures: 0};
    if (result.pass) gate.passes++;
    else gate.failures++;
    phase.gates.set(result.gate, gate);
    phases.set(result.phase, phase);
  }
  return {
    attempts: evaluations.size,
    phases: [...phases].map(([phase, held]) => ({
      phase,
      evaluations: held.evaluations.size,
      gates: [...held.gates].map(([gate, counts]) => ({gate, ...counts})),
    })),
  };
}

function commitAtStart(conn: Conn, runId: RunId): string | null {
  const started = conn
    .select({payload: events.payload})
    .from(events)
    .where(and(eq(events.runId, runId), eq(events.kind, 'run.started')))
    .orderBy(asc(events.seq))
    .limit(1)
    .get();
  if (started === undefined) return null;
  const parsed = startSchema.safeParse(parsePayload(started.payload));
  return parsed.success ? (parsed.data.head ?? null) : null;
}

// A run started before the commit was recorded at every start has it only where a phase said what may change.
function commitAtFirstScope(conn: Conn, runId: RunId): string | null {
  for (const entered of conn
    .select({payload: events.payload})
    .from(events)
    .where(and(eq(events.runId, runId), eq(events.kind, 'phase.entered')))
    .orderBy(asc(events.seq))
    .limit(MAX_PHASES_ENTERED)
    .all()) {
    const parsed = entrySchema.safeParse(parsePayload(entered.payload));
    const head = parsed.success ? (parsed.data.tree?.head ?? null) : null;
    if (head !== null) return head;
  }
  return null;
}

export function freezeCase(conn: Conn, runId: RunId): FrozenCase {
  const run = conn.select().from(runs).where(eq(runs.id, runId)).get();
  if (run === undefined) {
    throw new LilCaddieError(`This record has no run ${runId}.`, {
      code: 'E_NOT_FOUND',
      hint: '`lilcaddie ledger query --kind run.completed` lists the runs that finished here.',
    });
  }
  if (run.status !== 'completed') {
    throw new LilCaddieError(
      `Run ${runId} is ${run.status}. Only a run that completed is kept as a case.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'A case is something to measure a later attempt against, and this run has no outcome yet.',
      }
    );
  }
  const commit = commitAtStart(conn, runId) ?? commitAtFirstScope(conn, runId);
  return {
    format: CASE_FORMAT,
    run: run.id,
    loop: run.loop,
    loopHash: run.loopHash,
    goal: run.goal,
    commit,
    ...countGates(conn, runId),
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    frozenAt: nowIso(),
  };
}
