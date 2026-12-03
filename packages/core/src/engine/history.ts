import {and, asc, desc, eq, max} from 'drizzle-orm';

import {pageLimit, type RunId} from '@lilcaddie/shared';

import {
  decisions,
  events,
  gateResults,
  runs,
  type DecisionRow,
  type RunRow,
} from '../store/schema.js';
import type {Conn} from '../store/store.js';

const MAX_RUNS = 200;
const MAX_GATE_RESULTS = 5_000;
const MAX_DECISIONS = 500;

export function listRuns(conn: Conn, limit?: number): RunRow[] {
  return conn
    .select()
    .from(runs)
    .orderBy(desc(runs.startedAt), desc(runs.id))
    .limit(pageLimit(limit, 50, MAX_RUNS))
    .all();
}

export function listDecisions(conn: Conn, runId: RunId): DecisionRow[] {
  return conn
    .select()
    .from(decisions)
    .where(eq(decisions.runId, runId))
    .orderBy(asc(decisions.eventSeq))
    .limit(MAX_DECISIONS)
    .all();
}

export interface LatestGateResult {
  readonly phase: string;
  readonly gate: string;
  readonly pass: boolean;
  readonly message: string;
  readonly attempt: number;
  readonly createdAt: string;
}

export function latestGateResults(
  conn: Conn,
  runId: RunId
): LatestGateResult[] {
  const latest = new Map<string, LatestGateResult>();
  const rows = conn
    .select()
    .from(gateResults)
    .where(eq(gateResults.runId, runId))
    .orderBy(asc(gateResults.eventSeq), asc(gateResults.id))
    .limit(MAX_GATE_RESULTS)
    .all();
  for (const row of rows) {
    latest.set(`${row.phase}\n${row.gate}`, {
      phase: row.phase,
      gate: row.gate,
      pass: row.pass,
      message: row.message,
      attempt: row.attempt,
      createdAt: row.createdAt,
    });
  }
  return [...latest.values()];
}

export interface GateEvaluation {
  readonly phase: string;
  readonly gate: string;
  readonly pass: boolean;
  readonly evaluated: boolean;
  readonly enforced: boolean;
  readonly message: string;
  readonly evidence: string;
  readonly attempt: number;
  readonly eventSeq: number;
  readonly createdAt: string;
}

export function gateHistory(
  conn: Conn,
  runId: RunId,
  gate?: string
): GateEvaluation[] {
  return conn
    .select()
    .from(gateResults)
    .where(
      gate === undefined
        ? eq(gateResults.runId, runId)
        : and(eq(gateResults.runId, runId), eq(gateResults.gate, gate))
    )
    .orderBy(asc(gateResults.eventSeq), asc(gateResults.id))
    .limit(MAX_GATE_RESULTS)
    .all()
    .map(row => ({
      phase: row.phase,
      gate: row.gate,
      pass: row.pass,
      evaluated: row.evaluated,
      enforced: row.enforced,
      message: row.message,
      evidence: row.evidence,
      attempt: row.attempt,
      eventSeq: row.eventSeq,
      createdAt: row.createdAt,
    }));
}

// An advance records its decision as the event after its gate results; a look at the gates records none.
export function advanceEvaluations(conn: Conn, runId: RunId): Set<number> {
  const decided = new Set(
    conn
      .select({seq: events.seq})
      .from(events)
      .where(and(eq(events.runId, runId), eq(events.kind, 'decision.made')))
      .orderBy(asc(events.seq))
      .limit(MAX_GATE_RESULTS)
      .all()
      .map(row => row.seq)
  );
  const advances = new Set<number>();
  for (const seq of decided) advances.add(seq - 1);
  return advances;
}

export function ledgerHead(conn: Conn): number {
  return (
    conn
      .select({seq: max(events.seq)})
      .from(events)
      .get()?.seq ?? 0
  );
}
