import {and, asc, eq, inArray} from 'drizzle-orm';
import {z} from 'zod';

import {
  LilCaddieError,
  NAME_PATTERN,
  canonicalJson,
  isIdOf,
  newId,
  nowIso,
  pageLimit,
  truncate,
  withoutSecrets,
  type RunId,
  type WorkId,
} from '@lilcaddie/shared';

import {appendEvent} from '../store/ledger.js';
import {
  runs,
  workItems,
  type WorkItemRow,
  type WorkStatus,
} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';

export const MAX_GOAL_CHARS = 2_000;
const MAX_NOTE_CHARS = 500;
const MAX_CLAIMANT_CHARS = 120;
const MAX_DEPENDENCIES = 20;
/** The most pieces of work one listing gives. */
export const MAX_WORK_LISTED = 500;
export const MAX_CLAIMED = 8;
export const MAX_CLAIMED_CEILING = 64;
export const DEFAULT_CLAIM_MINUTES = 240;
export const MAX_CLAIM_MINUTES = 1_440;

export const workInputSchema = z.strictObject({
  goal: z
    .string()
    .trim()
    .min(1, 'say what is to be done, in a sentence')
    .max(MAX_GOAL_CHARS),
  loop: z.string().regex(NAME_PATTERN, 'must be a loop name').optional(),
  dependsOn: z
    .array(z.string().refine(id => isIdOf('work', id), 'must be a work id'))
    .max(MAX_DEPENDENCIES)
    .default([]),
});
export type WorkInput = z.input<typeof workInputSchema>;
export type ParsedWorkInput = z.output<typeof workInputSchema>;

const dependenciesSchema = z.array(z.string());

export interface WorkItem {
  readonly id: WorkId;
  readonly goal: string;
  readonly loop: string | null;
  readonly dependsOn: readonly WorkId[];
  readonly status: WorkStatus;
  readonly blockedBy: readonly WorkId[];
  readonly ready: boolean;
  readonly addedBy: string;
  readonly claimedBy: string | null;
  /** The agent that holds the claim; null where a person or the driver holds it. */
  readonly claimedAgent: string | null;
  readonly claimExpires: string | null;
  readonly runId: RunId | null;
  readonly note: string | null;
  readonly createdAt: string;
}

function dependenciesOf(row: WorkItemRow): WorkId[] {
  const parsed = dependenciesSchema.safeParse(
    JSON.parse(row.dependsOn) as unknown
  );
  return parsed.success
    ? parsed.data.filter((id): id is WorkId => isIdOf('work', id))
    : [];
}

function claimHolds(row: WorkItemRow, now: string): boolean {
  return (
    row.status === 'claimed' &&
    row.claimExpires !== null &&
    Date.parse(row.claimExpires) > Date.parse(now)
  );
}

function standing(row: WorkItemRow, now: string): WorkStatus {
  return row.status === 'claimed' && !claimHolds(row, now)
    ? 'open'
    : row.status;
}

function notDone(conn: Conn, ids: readonly WorkId[]): WorkId[] {
  if (ids.length === 0) return [];
  const done = new Set(
    conn
      .select({id: workItems.id})
      .from(workItems)
      .where(and(inArray(workItems.id, [...ids]), eq(workItems.status, 'done')))
      .all()
      .map(row => row.id)
  );
  return ids.filter(id => !done.has(id));
}

function toItem(conn: Conn, row: WorkItemRow, now: string): WorkItem {
  const dependsOn = dependenciesOf(row);
  const status = standing(row, now);
  const blockedBy = notDone(conn, dependsOn);
  const held = status === 'claimed';
  return {
    id: row.id,
    goal: row.goal,
    loop: row.loop,
    dependsOn,
    status,
    blockedBy,
    ready: status === 'open' && blockedBy.length === 0,
    addedBy: row.addedBy,
    claimedBy: held ? row.claimedBy : null,
    claimedAgent: held ? row.claimedAgent : null,
    claimExpires: held ? row.claimExpires : null,
    runId: row.runId,
    note: row.note,
    createdAt: row.createdAt,
  };
}

function requireWork(conn: Conn, id: WorkId): WorkItemRow {
  const row = conn.select().from(workItems).where(eq(workItems.id, id)).get();
  if (row === undefined) {
    throw new LilCaddieError(`There is no work ${id}.`, {
      code: 'E_NOT_FOUND',
      hint: 'List the queue with `lilcaddie work list --all`.',
    });
  }
  return row;
}

function swap(
  tx: Tx,
  row: WorkItemRow,
  values: Partial<typeof workItems.$inferInsert>
): void {
  const changed = tx
    .update(workItems)
    .set({...values, version: row.version + 1, updatedAt: nowIso()})
    .where(and(eq(workItems.id, row.id), eq(workItems.version, row.version)))
    .run();
  if (changed.changes !== 1) {
    throw new LilCaddieError(
      `Work ${row.id} changed while this was deciding.`,
      {
        code: 'E_CONCURRENT',
        hint: 'Someone else got there first. Read the queue again: `lilcaddie work list`.',
      }
    );
  }
}

export function addWork(
  tx: Tx,
  input: ParsedWorkInput,
  context: {readonly actor: string; readonly proposed: boolean}
): {id: WorkId; status: WorkStatus} {
  const dependsOn = [...new Set(input.dependsOn)]
    .filter((id): id is WorkId => isIdOf('work', id))
    .sort();
  const known = new Set(
    dependsOn.length === 0
      ? []
      : tx
          .select({id: workItems.id})
          .from(workItems)
          .where(inArray(workItems.id, dependsOn))
          .all()
          .map(row => row.id)
  );
  const unknown = dependsOn.filter(id => !known.has(id));
  if (unknown.length > 0) {
    throw new LilCaddieError(
      `It cannot wait on work that is not in the queue: ${unknown.join(', ')}.`,
      {
        code: 'E_NOT_FOUND',
        hint: 'File that work first, or list the queue for the right id: `lilcaddie work list --all`.',
      }
    );
  }
  const id = newId('work');
  const goal = withoutSecrets(input.goal);
  const loop = input.loop ?? null;
  const status: WorkStatus = context.proposed ? 'proposed' : 'open';
  const event = appendEvent(tx, {
    kind: 'work.added',
    actor: context.actor,
    payload: {id, goal, loop, dependsOn, status},
  });
  tx.insert(workItems)
    .values({
      id,
      goal,
      loop,
      dependsOn: canonicalJson(dependsOn),
      status,
      addedBy: context.actor,
      eventSeq: event.seq,
      createdAt: event.createdAt,
      updatedAt: event.createdAt,
    })
    .run();
  return {id, status};
}

export function acceptWork(
  tx: Tx,
  id: WorkId,
  context: {readonly actor: string}
): void {
  const row = requireWork(tx, id);
  if (row.status !== 'proposed') {
    throw new LilCaddieError(
      `Work ${id} is ${row.status}, not proposed: there is nothing to accept.`,
      {code: 'E_INVALID_INPUT', hint: 'See the queue: `lilcaddie work list`.'}
    );
  }
  appendEvent(tx, {kind: 'work.accepted', actor: context.actor, payload: {id}});
  swap(tx, row, {status: 'open'});
}

function claimant(by: string): string {
  return truncate(by.trim(), MAX_CLAIMANT_CHARS);
}

/**
 * Whether the claim on this row is the asking agent's. A claim made before claims named their agent
 * (`claimedAt` is null) is taken as anyone's, as it was then.
 */
function agentHolds(row: WorkItemRow, agent: string | null): boolean {
  return row.claimedAt === null || row.claimedAgent === agent;
}

function holderOf(row: WorkItemRow): string {
  const by = row.claimedBy ?? 'someone';
  return row.claimedAgent === null ? by : `${by} (agent ${row.claimedAgent})`;
}

/**
 * Refuses where the work is held by someone other than the one who asks to release or close it:
 * by another name where a name is given, or by another agent where an agent asks.
 */
function assertNotHeldByAnother(
  row: WorkItemRow,
  asking: {readonly by?: string | undefined; readonly agent: string | null},
  doing: string
): void {
  if (!claimHolds(row, nowIso())) return;
  const otherName =
    asking.by !== undefined && row.claimedBy !== claimant(asking.by);
  const otherAgent = asking.agent !== null && !agentHolds(row, asking.agent);
  if (!otherName && !otherAgent) return;
  const who = asking.by === undefined ? asking.agent : claimant(asking.by);
  throw new LilCaddieError(
    `Work ${row.id} is held by ${holderOf(row)} until ${row.claimExpires ?? 'later'}, so ${who ?? 'this caller'} cannot ${doing}.`,
    {
      code: 'E_LEASED',
      hint: 'Only its holder releases or closes claimed work. Take other work (`lilcaddie work list --ready`), or tell the person, who can release or close it.',
    }
  );
}

export function claimWork(
  tx: Tx,
  id: WorkId,
  context: {
    readonly actor: string;
    readonly by: string;
    /** The agent that asks, by name; null for a person or the driver. */
    readonly agent: string | null;
    readonly minutes?: number | undefined;
    readonly limit?: number | undefined;
  }
): {id: WorkId; claimExpires: string} {
  const minutes = context.minutes ?? DEFAULT_CLAIM_MINUTES;
  if (
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > MAX_CLAIM_MINUTES
  ) {
    throw new LilCaddieError(`A claim cannot last ${minutes} minutes.`, {
      code: 'E_INVALID_INPUT',
      hint: `Give a whole number of minutes from 1 to ${MAX_CLAIM_MINUTES} (a day). Work that takes longer claims again.`,
    });
  }
  const by = claimant(context.by);
  if (by === '') {
    throw new LilCaddieError('A claim says who holds the work.', {
      code: 'E_INVALID_INPUT',
      hint: 'Name who, e.g. the checkout it will be done in.',
    });
  }
  const now = nowIso();
  const row = requireWork(tx, id);
  const sameHolder = row.claimedBy === by && agentHolds(row, context.agent);
  const kept = claimHolds(row, now) && sameHolder;
  if (claimHolds(row, now) && !sameHolder) {
    throw new LilCaddieError(
      `Work ${id} is held by ${holderOf(row)} until ${row.claimExpires ?? 'later'}.`,
      {
        code: 'E_LEASED',
        hint: 'Take other work: `lilcaddie work list --ready`. A claim that runs out frees the work by itself.',
      }
    );
  }
  const status = standing(row, now);
  if (status !== 'open' && !kept) {
    throw new LilCaddieError(
      `Work ${id} is ${status}, so it cannot be claimed.`,
      {
        code: 'E_INVALID_INPUT',
        hint:
          status === 'proposed'
            ? 'It was filed by an agent and waits for a person: `lilcaddie work accept` is theirs to run.'
            : 'Take other work: `lilcaddie work list --ready`.',
      }
    );
  }
  const blockedBy = notDone(tx, dependenciesOf(row));
  if (blockedBy.length > 0) {
    throw new LilCaddieError(
      `Work ${id} waits on work that is not done: ${blockedBy.join(', ')}.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Do that first, or take other work: `lilcaddie work list --ready`.',
      }
    );
  }
  const held = tx
    .select()
    .from(workItems)
    .where(eq(workItems.status, 'claimed'))
    .all()
    .filter(other => other.id !== id && claimHolds(other, now)).length;
  const limit = context.limit ?? MAX_CLAIMED;
  if (held >= limit) {
    throw new LilCaddieError(
      `${held} pieces of work are claimed already, and ${limit} is the most at once.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Finish or release one first: `lilcaddie work list` shows who holds what. The limit is `work.maxClaimed` in .lilcaddie/config.json.',
      }
    );
  }
  const claimExpires = new Date(
    Date.parse(now) + minutes * 60_000
  ).toISOString();
  if (row.status === 'claimed' && !kept) {
    appendEvent(tx, {
      kind: 'work.released',
      actor: context.actor,
      payload: {id, by: row.claimedBy, note: 'The claim ran out.'},
    });
  }
  appendEvent(tx, {
    kind: 'work.claimed',
    actor: context.actor,
    payload: {id, by, agent: context.agent, claimExpires, minutes},
  });
  swap(tx, row, {
    status: 'claimed',
    claimedBy: by,
    claimedAgent: context.agent,
    claimedAt: kept ? (row.claimedAt ?? now) : now,
    claimExpires,
  });
  return {id, claimExpires};
}

/** How many more pieces of work may be claimed now, under the limit on claims held at once. */
export function claimRoom(conn: Conn, limit = MAX_CLAIMED): number {
  const now = nowIso();
  const held = conn
    .select()
    .from(workItems)
    .where(eq(workItems.status, 'claimed'))
    .all()
    .filter(row => claimHolds(row, now)).length;
  return Math.max(0, limit - held);
}

export function releaseWork(
  tx: Tx,
  id: WorkId,
  context: {
    readonly actor: string;
    readonly note?: string | undefined;
    /** Who asks, where only the holder may: a claim held by someone else is then left alone. */
    readonly by?: string | undefined;
    /** The agent that asks; an agent releases only a claim it holds. Null for a person. */
    readonly agent: string | null;
  }
): void {
  const row = requireWork(tx, id);
  assertNotHeldByAnother(row, context, 'release it');
  if (row.status !== 'claimed') {
    throw new LilCaddieError(`Work ${id} is ${row.status}, not claimed.`, {
      code: 'E_INVALID_INPUT',
      hint: 'There is no claim to release. See the queue: `lilcaddie work list`.',
    });
  }
  const note =
    context.note === undefined
      ? null
      : truncate(withoutSecrets(context.note), MAX_NOTE_CHARS);
  appendEvent(tx, {
    kind: 'work.released',
    actor: context.actor,
    payload: {id, by: row.claimedBy, note},
  });
  swap(tx, row, {
    status: 'open',
    claimedBy: null,
    claimedAgent: null,
    claimedAt: null,
    claimExpires: null,
    note,
  });
}

/** The work, where the one who asks could close it: it is still open or claimed, and not held by someone else. */
function closableRow(
  conn: Conn,
  id: WorkId,
  asking: {readonly by?: string | undefined; readonly agent: string | null}
): WorkItemRow {
  const row = requireWork(conn, id);
  assertNotHeldByAnother(row, asking, 'close it');
  if (row.status === 'done' || row.status === 'dropped') {
    throw new LilCaddieError(`Work ${id} is already ${row.status}.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Nothing needs doing. See the queue: `lilcaddie work list --all`.',
    });
  }
  return row;
}

/** Refuses as closing the work would, where it is not the asker's to close: for taking in what was done on it without closing it. */
export function assertClosable(
  conn: Conn,
  id: WorkId,
  asking: {readonly by?: string | undefined; readonly agent: string | null}
): void {
  closableRow(conn, id, asking);
}

export function closeWork(
  tx: Tx,
  id: WorkId,
  context: {
    readonly actor: string;
    readonly outcome: 'done' | 'dropped';
    readonly runId?: RunId | undefined;
    readonly note?: string | undefined;
    /** Who asks, where only the holder may: work held by someone else is then left alone. */
    readonly by?: string | undefined;
    /** The agent that asks; an agent closes only work it holds. Null for a person. */
    readonly agent: string | null;
    /** An enrolled person signed for the run that did it: an agent then brings their word, and needs no claim. */
    readonly vouched?: boolean | undefined;
  }
): void {
  const row = closableRow(tx, id, context);
  if (context.agent !== null) {
    assertAgentMayClose(row, context.agent, context.vouched === true);
  }
  if (context.runId !== undefined) {
    const run = tx
      .select({status: runs.status, startedAt: runs.startedAt})
      .from(runs)
      .where(eq(runs.id, context.runId))
      .get();
    if (run === undefined) {
      throw new LilCaddieError(`This record has no run ${context.runId}.`, {
        code: 'E_NOT_FOUND',
        hint: 'A run done in another checkout is in that checkout’s record, not this one: there, a person closes the work without naming a run.',
      });
    }
    if (run.status !== 'completed') {
      throw new LilCaddieError(
        `Run ${context.runId} is ${run.status}, not completed: it has not done the work.`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Finish the run first: `lilcaddie status` says what it needs.',
        }
      );
    }
    if (context.agent !== null) {
      assertRunIsFor(tx, row, {id: context.runId, startedAt: run.startedAt});
    }
  }
  const note =
    context.note === undefined
      ? null
      : truncate(withoutSecrets(context.note), MAX_NOTE_CHARS);
  const runId = context.runId ?? null;
  appendEvent(tx, {
    kind: 'work.closed',
    actor: context.actor,
    payload: {id, outcome: context.outcome, runId, note},
  });
  swap(tx, row, {
    status: context.outcome,
    claimedBy: null,
    claimedAgent: null,
    claimedAt: null,
    claimExpires: null,
    runId,
    note,
  });
}

/**
 * An agent closes work only under a live claim of its own, or on a run an enrolled person signed for: proposed
 * work, and work it neither holds nor brings a person's word for, are not its to close.
 */
function assertAgentMayClose(
  row: WorkItemRow,
  agent: string,
  vouched: boolean
): void {
  if (row.status === 'proposed') {
    throw new LilCaddieError(
      `Work ${row.id} is proposed: it waits for a person to accept it, so it is not done.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Tell the person it is there; `lilcaddie work accept` is theirs to run. Do not start on it before then.',
      }
    );
  }
  if (vouched) return;
  if (claimHolds(row, nowIso()) && agentHolds(row, agent)) return;
  throw new LilCaddieError(
    `Work ${row.id} is not claimed by ${agent}, so ${agent} cannot mark it done.`,
    {
      code: 'E_LEASED',
      hint: 'An agent marks done only work it holds a claim on. If your claim ran out, claim it again (work_claim) and finish; if someone else holds it now, it is theirs. A person can mark any work done.',
    }
  );
}

/**
 * The run an agent names for its work must have been started under its claim and have done no other work:
 * a run cannot be borrowed from earlier, or spent twice.
 */
function assertRunIsFor(
  tx: Tx,
  row: WorkItemRow,
  run: {readonly id: RunId; readonly startedAt: string}
): void {
  if (
    row.claimedAt !== null &&
    Date.parse(run.startedAt) < Date.parse(row.claimedAt)
  ) {
    throw new LilCaddieError(
      `Run ${run.id} started at ${run.startedAt}, before work ${row.id} was claimed at ${row.claimedAt}: it was not done for this work.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Name the run you started for this work, after claiming it. If there is none, start one (loop_start) and finish it.',
      }
    );
  }
  const spent = tx
    .select({id: workItems.id})
    .from(workItems)
    .where(and(eq(workItems.runId, run.id), eq(workItems.status, 'done')))
    .get();
  if (spent !== undefined && spent.id !== row.id) {
    throw new LilCaddieError(
      `Run ${run.id} already marked work ${spent.id} done: one run does one piece of work.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Name the run you started for this work. If both were done in one run, tell the person, who can mark the other done.',
      }
    );
  }
}

export interface WorkListOptions {
  readonly show?: 'live' | 'ready' | 'all' | undefined;
  readonly limit?: number | undefined;
}

export function listWork(
  conn: Conn,
  options: WorkListOptions = {}
): WorkItem[] {
  const show = options.show ?? 'live';
  const now = nowIso();
  const rows = conn
    .select()
    .from(workItems)
    .where(
      show === 'all'
        ? undefined
        : inArray(workItems.status, ['proposed', 'open', 'claimed'])
    )
    .orderBy(asc(workItems.eventSeq))
    .limit(pageLimit(options.limit, 100, MAX_WORK_LISTED))
    .all();
  const items = rows.map(row => toItem(conn, row, now));
  return show === 'ready' ? items.filter(item => item.ready) : items;
}

export function getWork(conn: Conn, id: WorkId): WorkItem {
  return toItem(conn, requireWork(conn, id), nowIso());
}
