import {and, eq} from 'drizzle-orm';

import type {RunId} from '@lilcaddie/shared';

import {appendEvent, liveRun} from '../store/ledger.js';
import {runSessions} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';

const MAX_SESSION_CHARS = 200;
const MAX_HARNESS_CHARS = 60;

export interface RunSessionInput {
  readonly session: string;
  readonly harness: string;
}

/** How a session stands to a run: it has worked on it, others have and it has not, or nobody is known to have. */
export const RUN_SESSION_STANDINGS = ['joined', 'others', 'nobody'] as const;
export type RunSessionStanding = (typeof RUN_SESSION_STANDINGS)[number];

function sessionName(session: string): string {
  return session.trim().slice(0, MAX_SESSION_CHARS);
}

/**
 * Notes that a session has worked on the live run: one event and one row, once for a session and a run.
 * Returns the run it joined, or null where there is no live run, the session has no name, or it had joined already.
 */
export function joinLiveRun(
  tx: Tx,
  input: RunSessionInput,
  actor: string
): RunId | null {
  const session = sessionName(input.session);
  if (session === '') return null;
  const run = liveRun(tx);
  if (run === null) return null;
  const already = tx
    .select({id: runSessions.id})
    .from(runSessions)
    .where(and(eq(runSessions.runId, run.id), eq(runSessions.session, session)))
    .get();
  if (already !== undefined) return null;
  const harness = input.harness.slice(0, MAX_HARNESS_CHARS);
  const event = appendEvent(tx, {
    runId: run.id,
    kind: 'run.session-joined',
    actor,
    payload: {session, harness},
  });
  tx.insert(runSessions)
    .values({
      runId: run.id,
      session,
      harness,
      eventSeq: event.seq,
      joinedAt: event.createdAt,
    })
    .run();
  return run.id;
}

/** How this session stands to the run. A session with no name is one of the others, where there are any. */
export function runSessionStanding(
  conn: Conn,
  runId: RunId,
  session: string
): RunSessionStanding {
  const joined = conn
    .select({session: runSessions.session})
    .from(runSessions)
    .where(eq(runSessions.runId, runId))
    .all();
  if (joined.length === 0) return 'nobody';
  const name = sessionName(session);
  return joined.some(one => one.session === name) ? 'joined' : 'others';
}
