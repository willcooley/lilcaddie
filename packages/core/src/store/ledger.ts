import {and, asc, desc, eq, gt, like, notInArray, or, sql} from 'drizzle-orm';

import {
  GENESIS_HASH,
  LilCaddieError,
  canonicalJson,
  nowIso,
  pageLimit,
  requireWhole,
  sha256,
  type RunId,
} from '@lilcaddie/shared';

import {LIVE_STATUSES, cursors, events, runs, type EventRow} from './schema.js';
import type {Conn, Tx} from './store.js';

export const EVENT_KINDS = [
  'run.started',
  'run.active',
  'run.paused',
  'run.escalated',
  'run.completed',
  'run.failed',
  'run.aborted',
  'run.repinned',
  'phase.entered',
  'phase.passed',
  'phase.snapshot-retaken',
  'gates.evaluated',
  'decision.made',
  'decision.recorded',
  'decision.approved',
  'decision.rejected',
  'approval.granted',
  'evidence.added',
  'output.set',
  'memory.written',
  'memory.retired',
  'work.added',
  'work.accepted',
  'work.claimed',
  'work.released',
  'work.closed',
  'work.synced',
  'checkout.claimed',
  'checkout.renewed',
  'checkout.released',
  'checkout.linked',
  'record.queued',
  'record.deferred',
  'record.sent',
  'record.refused',
  'checkout.prepared',
  'files.reserved',
  'files.released',
  'guard.would-refuse',
  'waiver.recorded',
  'waiver.confirmed',
  'waiver.refused',
  'waiver.revoked',
  'standards.stored',
  'standards.signed',
  'standards.revoked',
  'rules.checked',
  'run.imported',
  'run.attached',
  'run.session-joined',
  'artifact.rendered',
  'cursor.moved',
  'lease.acquired',
  'lease.renewed',
  'lease.released',
  'iteration.ended',
  'activity.recorded',
  'index.refreshed',
  'profile.refreshed',
  'invariant.break-glass',
  'invariant.accepted',
  'agent.message',
  'pr.commented',
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export function isEventKindFilter(kind: string): boolean {
  const prefix = kind.endsWith('*') ? kind.slice(0, -1) : null;
  return EVENT_KINDS.some(known =>
    prefix === null ? known === kind : known.startsWith(prefix)
  );
}

export type EventPayload = Readonly<Record<string, unknown>>;

export interface AppendInput {
  readonly runId?: RunId | null;
  readonly kind: EventKind;
  readonly actor: string;
  readonly payload: EventPayload;
  readonly idemKey?: string | null;
}

export interface LedgerEvent {
  readonly seq: number;
  readonly runId: RunId | null;
  readonly kind: string;
  readonly actor: string;
  readonly payload: EventPayload;
  readonly createdAt: string;
  readonly prevHash: string;
  readonly hash: string;
}

export function eventHash(
  prevHash: string,
  body: {
    seq: number;
    run_id: string | null;
    kind: string;
    actor: string;
    payload: unknown;
    created_at: string;
  }
): string {
  return sha256(`${prevHash}\n${canonicalJson(body)}`);
}

export interface LiveRun {
  readonly id: RunId;
  readonly phase: string;
}

export function liveRun(conn: Conn): LiveRun | null {
  const run = conn
    .select({id: runs.id, status: runs.status, phase: runs.phase})
    .from(cursors)
    .innerJoin(runs, eq(runs.id, cursors.runId))
    .where(eq(cursors.id, 'main'))
    .get();
  return run !== undefined && LIVE_STATUSES.includes(run.status)
    ? {id: run.id, phase: run.phase}
    : null;
}

export function appendEvent(tx: Tx, input: AppendInput): LedgerEvent {
  if (input.idemKey) {
    const existing = tx
      .select()
      .from(events)
      .where(eq(events.idemKey, input.idemKey))
      .get();
    if (existing) return toLedgerEvent(existing);
  }
  const last = tx
    .select({seq: events.seq, hash: events.hash})
    .from(events)
    .orderBy(desc(events.seq))
    .limit(1)
    .get();
  const seq = (last?.seq ?? 0) + 1;
  const prevHash = last?.hash ?? GENESIS_HASH;
  const createdAt = nowIso();
  const runId = input.runId ?? null;
  const hash = eventHash(prevHash, {
    seq,
    run_id: runId,
    kind: input.kind,
    actor: input.actor,
    payload: input.payload,
    created_at: createdAt,
  });
  tx.insert(events)
    .values({
      seq,
      runId,
      kind: input.kind,
      actor: input.actor,
      payload: canonicalJson(input.payload),
      createdAt,
      prevHash,
      hash,
      idemKey: input.idemKey ?? null,
    })
    .run();
  return {
    seq,
    runId,
    kind: input.kind,
    actor: input.actor,
    payload: input.payload,
    createdAt,
    prevHash,
    hash,
  };
}

export type ChainVerdict =
  | {readonly ok: true; readonly count: number; readonly head: string}
  | {
      readonly ok: false;
      readonly count: number;
      readonly brokenAt: number;
      readonly problem: string;
    };

export function verifyChain(conn: Conn): ChainVerdict {
  let prev = GENESIS_HASH;
  let expectedSeq = 1;
  let count = 0;
  for (const row of conn.select().from(events).orderBy(asc(events.seq)).all()) {
    count++;
    let payload: unknown;
    let stored: boolean;
    try {
      payload = JSON.parse(row.payload);
      stored = canonicalJson(payload) === row.payload;
    } catch {
      stored = false;
    }
    const problem =
      row.seq !== expectedSeq
        ? `sequence gap: expected ${expectedSeq}, found ${row.seq}`
        : row.prevHash !== prev
          ? 'prev_hash does not match the previous event'
          : !stored
            ? 'its payload is not stored as lilcaddie writes it (edited after write)'
            : eventHash(prev, {
                  seq: row.seq,
                  run_id: row.runId,
                  kind: row.kind,
                  actor: row.actor,
                  payload,
                  created_at: row.createdAt,
                }) !== row.hash
              ? 'content does not match its hash (edited after write)'
              : null;
    if (problem !== null) return {ok: false, count, brokenAt: row.seq, problem};
    prev = row.hash;
    expectedSeq++;
  }
  return {ok: true, count, head: prev};
}

export const MIN_ANCHOR_CHARS = 12;

export interface LedgerAnchor {
  readonly seq: number;
  readonly hash: string;
}

export function ledgerTip(conn: Conn): LedgerAnchor | null {
  return (
    conn
      .select({seq: events.seq, hash: events.hash})
      .from(events)
      .orderBy(desc(events.seq))
      .limit(1)
      .get() ?? null
  );
}

export function findAnchor(conn: Conn, hash: string): LedgerAnchor | null {
  const wanted = hash.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(wanted) || wanted.length < MIN_ANCHOR_CHARS) {
    throw new LilCaddieError(`"${hash}" is not a ledger hash.`, {
      code: 'E_INVALID_INPUT',
      hint: `Pass the hash \`lilcaddie ledger verify\` printed, or at least its first ${MIN_ANCHOR_CHARS} characters.`,
    });
  }
  const matches = conn
    .select({seq: events.seq, hash: events.hash})
    .from(events)
    .where(like(events.hash, `${wanted}%`))
    .limit(2)
    .all();
  return matches.length === 1 ? (matches[0] ?? null) : null;
}

export function eventAt(conn: Conn, seq: number): LedgerEvent | null {
  const row = conn.select().from(events).where(eq(events.seq, seq)).get();
  return row === undefined ? null : intactEvent(row);
}

/** The event a row holds, or null where the row was edited after it was written. */
export function intactEvent(row: EventRow): LedgerEvent | null {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload);
  } catch {
    return null;
  }
  const intact =
    eventHash(row.prevHash, {
      seq: row.seq,
      run_id: row.runId,
      kind: row.kind,
      actor: row.actor,
      payload,
      created_at: row.createdAt,
    }) === row.hash;
  return intact ? toLedgerEvent(row) : null;
}

export function toLedgerEvent(row: EventRow): LedgerEvent {
  return {
    seq: row.seq,
    runId: row.runId,
    kind: row.kind,
    actor: row.actor,
    payload: parsePayload(row.payload),
    createdAt: row.createdAt,
    prevHash: row.prevHash,
    hash: row.hash,
  };
}

export function parsePayload(raw: string): EventPayload {
  const parsed: unknown = JSON.parse(raw);
  return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as EventPayload)
    : {value: parsed};
}

const DEFAULT_PAGE = 50;
const MAX_PAGE = 500;

export interface EventQuery {
  readonly runId?: RunId | undefined;
  readonly kind?: string | undefined;
  readonly text?: string | undefined;
  readonly after?: number | undefined;
  readonly limit?: number | undefined;
}

export interface EventPage {
  readonly events: readonly LedgerEvent[];
  readonly next: number;
}

export function queryEvents(conn: Conn, query: EventQuery = {}): EventPage {
  const after = requireWhole(query.after ?? 0, 'after');
  const limit = pageLimit(query.limit, DEFAULT_PAGE, MAX_PAGE);
  if (query.kind && !isEventKindFilter(query.kind)) {
    throw new LilCaddieError(`No event kind matches "${query.kind}".`, {
      code: 'E_INVALID_INPUT',
      hint: `Use a kind, or a family such as "run.*". Kinds: ${EVENT_KINDS.join(', ')}.`,
    });
  }
  const filters = [gt(events.seq, after)];
  if (query.runId) filters.push(eq(events.runId, query.runId));
  if (query.kind) {
    filters.push(
      query.kind.endsWith('*')
        ? like(events.kind, `${query.kind.slice(0, -1)}%`)
        : eq(events.kind, query.kind)
    );
  }
  if (query.text) {
    const literal = `%${query.text.replace(/[\\%_]/g, '\\$&')}%`;
    const textFilter = or(
      sql`${events.payload} LIKE ${literal} ESCAPE '\\'`,
      sql`${events.kind} LIKE ${literal} ESCAPE '\\'`
    );
    if (textFilter) filters.push(textFilter);
  }
  const rows = conn
    .select()
    .from(events)
    .where(and(...filters))
    .orderBy(asc(events.seq))
    .limit(limit)
    .all();
  const page = rows.map(toLedgerEvent);
  return {events: page, next: page.at(-1)?.seq ?? after};
}

export interface LatestEventsQuery {
  readonly runId?: RunId | undefined;
  /** Kinds to leave out, so that they take no room in the page. */
  readonly without?: readonly EventKind[] | undefined;
  readonly limit?: number | undefined;
}

/** The last events, newest first. `queryEvents` reads the other way, from a place in the ledger on. */
export function latestEvents(
  conn: Conn,
  query: LatestEventsQuery = {}
): LedgerEvent[] {
  return conn
    .select()
    .from(events)
    .where(
      and(
        query.runId === undefined ? undefined : eq(events.runId, query.runId),
        query.without === undefined || query.without.length === 0
          ? undefined
          : notInArray(events.kind, [...query.without])
      )
    )
    .orderBy(desc(events.seq))
    .limit(pageLimit(query.limit, DEFAULT_PAGE, MAX_PAGE))
    .all()
    .map(toLedgerEvent);
}

export function latestEventWhere(
  conn: Conn,
  runId: RunId,
  kind: EventKind,
  jsonPath: string,
  value: string
): LedgerEvent | null {
  const row = conn
    .select()
    .from(events)
    .where(
      and(
        eq(events.runId, runId),
        eq(events.kind, kind),
        sql`json_extract(${events.payload}, ${jsonPath}) = ${value}`
      )
    )
    .orderBy(desc(events.seq))
    .limit(1)
    .get();
  return row ? toLedgerEvent(row) : null;
}
