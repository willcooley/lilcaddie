/**
 * The ledger: an append-only, hash-chained event log.
 *
 *   hash(n) = sha256(hash(n-1) + "\n" + canonical({seq, run_id, kind, actor, payload, created_at}))
 *
 * Editing any row breaks every hash after it, and `verifyChain` finds where.
 * The chain is global (one per store), so verification is one linear scan.
 */
import {and, asc, desc, eq, gt, like, or, sql} from 'drizzle-orm';

import {
  GENESIS_HASH,
  LooprigError,
  canonicalJson,
  nowIso,
  pageLimit,
  requireWhole,
  sha256,
  type RunId,
} from '@looprig/shared';

import {events, type EventRow} from './schema.js';
import type {Conn, Tx} from './store.js';

/** Every event kind looprig writes. A typo here is a compile error, not a silent new kind. */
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
  'gates.evaluated',
  'decision.made',
  'decision.recorded',
  'decision.approved',
  'decision.rejected',
  'approval.granted',
  'evidence.added',
  'output.set',
  'memory.written',
  'artifact.rendered',
  'cursor.moved',
  'lease.acquired',
  'lease.released',
  'iteration.ended',
  'activity.recorded',
  'index.refreshed',
  'profile.refreshed',
  'invariant.break-glass',
  'invariant.accepted',
  'agent.message',
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/**
 * Whether a query's `kind` can match anything: a kind looprig writes, or a
 * prefix ending in `*` that at least one kind starts with.
 */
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

function chainHash(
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

/** Appends one event. Must run inside a write transaction so the chain stays linear. */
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
  const hash = chainHash(prevHash, {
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
    // The text as it is stored, not only what it parses to. looprig writes
    // canonical JSON; text that parses to the same value and is not that
    // (a key given twice, say) was put there by something else, and readers
    // that take the first of two keys would see another payload than the
    // one the hash covers.
    let payload: unknown;
    let stored: boolean;
    try {
      payload = JSON.parse(row.payload);
      stored = canonicalJson(payload) === row.payload;
    } catch {
      // Not JSON at all: nothing looprig wrote.
      stored = false;
    }
    const problem =
      row.seq !== expectedSeq
        ? `sequence gap: expected ${expectedSeq}, found ${row.seq}`
        : row.prevHash !== prev
          ? 'prev_hash does not match the previous event'
          : !stored
            ? 'its payload is not stored as looprig writes it (edited after write)'
            : chainHash(prev, {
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

/** Shortest hash prefix accepted as an anchor. */
export const MIN_ANCHOR_CHARS = 12;

/** One link of the chain: an event's number and its hash. */
export interface LedgerAnchor {
  readonly seq: number;
  readonly hash: string;
}

/**
 * The newest link of the chain, or null for an empty ledger.
 *
 * The chain only proves that its events agree with each other. A head hash
 * kept somewhere this store's writers cannot reach — a commit, a report, a
 * note — is what proves the history up to it was not rewritten wholesale;
 * {@link findAnchor} checks one.
 */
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

/**
 * Finds the event whose hash is `hash`, or begins with it when `hash` is a
 * prefix of at least {@link MIN_ANCHOR_CHARS} characters that only one event
 * has. Null when no event, or more than one, matches.
 *
 * Finding it proves nothing by itself: pair it with {@link verifyChain},
 * which proves every event up to the head is unedited.
 */
export function findAnchor(conn: Conn, hash: string): LedgerAnchor | null {
  const wanted = hash.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(wanted) || wanted.length < MIN_ANCHOR_CHARS) {
    throw new LooprigError(`"${hash}" is not a ledger hash.`, {
      code: 'E_INVALID_INPUT',
      hint: `Pass the hash \`looprig ledger verify\` printed, or at least its first ${MIN_ANCHOR_CHARS} characters.`,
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

/**
 * The event numbered `seq`, for a reader that is about to believe a row of
 * another table because of it. Every other table is written beside the
 * ledger and guarded by nothing, so a row alone proves nothing: what it
 * records counts only if the event it names says the same.
 *
 * @returns null when there is no such event, or its content no longer
 *     matches its own hash (it was edited after it was written).
 */
export function eventAt(conn: Conn, seq: number): LedgerEvent | null {
  const row = conn.select().from(events).where(eq(events.seq, seq)).get();
  if (row === undefined) return null;
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload);
  } catch {
    // Not what looprig wrote: it writes canonical JSON.
    return null;
  }
  const intact =
    chainHash(row.prevHash, {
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

export interface EventQuery {
  readonly runId?: RunId | undefined;
  /** Exact kind, or a prefix ending in `*` (e.g. `gates.*`). */
  readonly kind?: string | undefined;
  /** Substring match against kind and payload. */
  readonly text?: string | undefined;
  /** Seq cursor: return events after this seq. */
  readonly after?: number | undefined;
  readonly limit?: number | undefined;
}

export interface EventPage {
  readonly events: readonly LedgerEvent[];
  /** Pass as `after` to read the next page. */
  readonly next: number;
}

export function queryEvents(conn: Conn, query: EventQuery = {}): EventPage {
  const after = requireWhole(query.after ?? 0, 'after');
  const limit = pageLimit(query.limit, 50, 500);
  if (query.kind && !isEventKindFilter(query.kind)) {
    // A misspelt kind would otherwise read as "that never happened".
    throw new LooprigError(`No event kind matches "${query.kind}".`, {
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
    // LIKE treats % and _ as wildcards; the text is a literal.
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

/** Latest event of `kind` for a run whose payload field equals `value`. */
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
