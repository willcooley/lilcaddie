/**
 * Reading what has happened across runs: which runs there are, and how each
 * phase's gates last came out. Read-only; nothing here changes the store.
 *
 * `status.ts` answers "where is the run the cursor points at". This answers
 * the same for any run, which is what something watching several needs.
 */
import {asc, desc, eq, max} from 'drizzle-orm';

import {pageLimit, type RunId} from '@looprig/shared';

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
/** Gate results read for one run; bounds a run that was evaluated very often. */
const MAX_GATE_RESULTS = 5_000;
/** Decisions read for one run. */
const MAX_DECISIONS = 500;

/** Lists runs, the most recently started first. */
export function listRuns(conn: Conn, limit?: number): RunRow[] {
  return conn
    .select()
    .from(runs)
    .orderBy(desc(runs.startedAt), desc(runs.id))
    .limit(pageLimit(limit, 50, MAX_RUNS))
    .all();
}

/**
 * Every decision recorded in a run, oldest first: the questions an agent
 * raised, what it chose, and whether that took effect on its own or waited
 * for a person.
 */
export function listDecisions(conn: Conn, runId: RunId): DecisionRow[] {
  return conn
    .select()
    .from(decisions)
    .where(eq(decisions.runId, runId))
    .orderBy(asc(decisions.eventSeq))
    .limit(MAX_DECISIONS)
    .all();
}

/** How one gate last came out in one phase of a run. */
export interface LatestGateResult {
  readonly phase: string;
  readonly gate: string;
  readonly pass: boolean;
  readonly message: string;
  /** The attempt it was evaluated in, counted from 0. */
  readonly attempt: number;
  readonly createdAt: string;
}

/**
 * The latest result of every gate that has been evaluated in a run, in the
 * order they were first evaluated. A gate never evaluated is absent, which is
 * different from one that failed.
 */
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
    // Later rows replace earlier ones; the key's first insertion keeps order.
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

/**
 * The sequence number of the newest ledger event, or 0 for an empty ledger.
 * Everything that changes the store appends an event, so a larger number
 * means "something happened".
 */
export function ledgerHead(conn: Conn): number {
  return (
    conn
      .select({seq: max(events.seq)})
      .from(events)
      .get()?.seq ?? 0
  );
}
