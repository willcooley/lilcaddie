import {and, eq} from 'drizzle-orm';

import {MINUTE_MS, nowIso, type RunId} from '@lilcaddie/shared';

import {appendEvent, liveRun} from '../store/ledger.js';
import {runSessions, runs} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';

const MAX_SESSION_CHARS = 200;
const MAX_HARNESS_CHARS = 60;
/** How long a session holds the run's current phase after it was last heard from. */
export const RUN_LEASE_MINUTES = 30;
/** A holder's lease is written again at most this often, so that a busy session does not fill the ledger. */
const RUN_LEASE_RENEW_MINUTES = 5;

export interface RunSessionInput {
  readonly session: string;
  readonly harness: string;
}

/** A session heard from by a hook: `works` where the call worked on the run, and did not fail. */
export interface SessionAtWork extends RunSessionInput {
  readonly works: boolean;
}

/** The session that holds the run's current phase, and until when. */
export interface RunLease {
  readonly session: string;
  readonly expires: string;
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

/** Who holds the run's current phase: null where nobody does, or the holder has gone quiet. */
export function runLeaseHolder(conn: Conn, runId: RunId): RunLease | null {
  const row = conn
    .select({owner: runs.leaseOwner, expires: runs.leaseExpires})
    .from(runs)
    .where(eq(runs.id, runId))
    .get();
  const owner = row?.owner ?? null;
  const expires = row?.expires ?? null;
  if (owner === null || expires === null) return null;
  return Date.parse(expires) > Date.parse(nowIso())
    ? {session: owner, expires}
    : null;
}

/**
 * Keeps the live run's lease for a session a hook heard from. A session that worked on the run takes the lease
 * where nobody holds it or its holder has gone quiet, which is recorded as a handover from that holder; anything
 * the holder does renews it. Only the holder's turn ending has the run judged. Entering a phase lets go of the
 * lease, so the session that works on the next phase takes it. Returns whether this session holds it now.
 */
export function keepRunLease(
  tx: Tx,
  input: SessionAtWork,
  actor: string
): boolean {
  const session = sessionName(input.session);
  if (session === '') return false;
  const live = liveRun(tx);
  if (live === null) return false;
  const row = tx
    .select({
      status: runs.status,
      owner: runs.leaseOwner,
      expires: runs.leaseExpires,
    })
    .from(runs)
    .where(eq(runs.id, live.id))
    .get();
  if (row?.status !== 'active') return false;
  const now = Date.parse(nowIso());
  const expires = row.expires === null ? Number.NaN : Date.parse(row.expires);
  const held = row.owner !== null && expires > now;
  if (held && row.owner !== session) return false;
  if (held) {
    const renewed = expires - RUN_LEASE_MINUTES * MINUTE_MS;
    if (now - renewed < RUN_LEASE_RENEW_MINUTES * MINUTE_MS) return true;
    setLease(tx, live.id, session, now);
    appendEvent(tx, {
      runId: live.id,
      kind: 'lease.renewed',
      actor,
      payload: {session},
    });
    return true;
  }
  if (!input.works) return false;
  setLease(tx, live.id, session, now);
  appendEvent(tx, {
    runId: live.id,
    kind: 'lease.acquired',
    actor,
    payload: {
      session,
      harness: input.harness.slice(0, MAX_HARNESS_CHARS),
      from: row.owner,
    },
  });
  return true;
}

function setLease(tx: Tx, runId: RunId, session: string, now: number): void {
  tx.update(runs)
    .set({
      leaseOwner: session,
      leaseExpires: new Date(now + RUN_LEASE_MINUTES * MINUTE_MS).toISOString(),
    })
    .where(eq(runs.id, runId))
    .run();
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
