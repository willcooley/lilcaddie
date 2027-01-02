import {randomUUID} from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notExists,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {alias} from 'drizzle-orm/sqlite-core';

import {
  ENV,
  LilCaddieError,
  SANDBOX_BUNDLES_FOLDER,
  canonicalJson,
  errorChain,
  errorCode,
  isInside,
  isLilCaddieError,
  nowIso,
  parseId,
  whyUnread,
  writeFileWhole,
  type RunId,
} from '@lilcaddie/shared';

import {
  MAX_BUNDLE_BYTES,
  parseBundle,
  type RunBundle,
} from '../engine/bundle.js';
import {
  emit,
  findRun,
  projectDirectory,
  stateDirectory,
  type EngineContext,
} from '../engine/context.js';
import {
  CLUBHOUSE_LINK_ID,
  clubhouseLink,
  events,
  recordDeliveries,
  type ClubhouseLinkRow,
  type DeliveryState,
  type RecordDeliveryRow,
} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';
import type {RecordLevel, ForwardLevel} from './record.js';
import {readClubhouseSetting} from './setting.js';

const CLAIM_MS = 30_000;
/** A record waiting again for a kind of outcome it waited for this recently writes no event. */
const DEFERRAL_INTERVAL_MS = 60 * 60_000;
/** How many records `sentRecords` lists where it is not told. */
export const DEFAULT_SENT_LIMIT = 50;
/** The most records `sentRecords` lists, however many it is told to. */
export const MAX_SENT_LIMIT = 500;
/** The folder of the state folder that holds the bundles of runs kept on a record of their own, to make their records from. */
const KEPT_BUNDLES_FOLDER = 'imported';
const KEPT_BUNDLE_EXTENSION = '.json';
/** The form of a bundle's digest, which names the file an earlier bundle of a run is kept in. */
const BUNDLE_DIGEST = /^[0-9a-f]{64}$/;
/** A bundle holds what a run's ledger does, and is kept as privately. */
const OWNER_ONLY = 0o600;

/** A queued record as `clubhouse sent` lists it. */
export interface SentRecord {
  readonly run: RunId;
  readonly level: RecordLevel;
  /** When it was last tried, or queued where it was not tried yet. */
  readonly at: string;
  /** Null until the record was built. */
  readonly bytes: number | null;
  /** The mark the server gave, or why the record was refused or still waits. */
  readonly answer: string | null;
  readonly attempts: number;
  readonly state: DeliveryState;
  /** How many of the run's documents the server holds with it; left out where none were to be sent, or it is not known. */
  readonly documents?: number;
  /** Why the server refused the run's documents; left out where it did not. */
  readonly documentsAnswer?: string;
}

export interface Claim {
  readonly delivery: number;
  readonly runId: RunId;
  readonly level: RecordLevel;
  readonly token: string;
  /** The digest of the bundle the record is made from, for a run this checkout holds only as a bundle; else null. */
  readonly digest: string | null;
}

/** What taking a bundle in changed among the kept bundles, so that it can be undone where taking it in fails. */
export interface KeptBundle {
  readonly runId: RunId;
  /** The file the bundle taken in was written to. */
  readonly file: string;
  /** Where the bundle kept in that file before was moved, its record still waiting; null where none was. */
  readonly movedAside: string | null;
}

/**
 * What kind of thing ended an attempt, whatever its words: the record could not be made, the server was not
 * reached or did not answer in time, it answered but not as a Clubhouse server does, or it answered as one.
 */
const OUTCOME_KINDS = ['unmade', 'unreached', 'unlike', 'clubhouse'] as const;
type OutcomeKind = (typeof OUTCOME_KINDS)[number];

/** What became of a run's documents. */
export interface DocumentsOutcome {
  /** How many the server holds; null where it did not say that it kept them. */
  readonly held: number | null;
  /** Why it refused them for good, or null where it did not. */
  readonly refusal: string | null;
  /** The digest of the set sent, or null where none was. */
  readonly digest: string | null;
}

/** How one attempt ended. */
export interface Attempt {
  readonly state: DeliveryState;
  readonly kind: OutcomeKind;
  readonly answer: string;
  readonly level: RecordLevel;
  readonly bytes: number | null;
  /** Left out where the run's documents were not to be sent. */
  readonly documents?: DocumentsOutcome;
}

const ATTEMPT_EVENT = {
  waiting: 'record.deferred',
  sent: 'record.sent',
  refused: 'record.refused',
} as const satisfies Record<DeliveryState, string>;

export function readLink(conn: Conn): ClubhouseLinkRow | null {
  return (
    conn
      .select()
      .from(clubhouseLink)
      .where(eq(clubhouseLink.id, CLUBHOUSE_LINK_ID))
      .get() ?? null
  );
}

/**
 * Its events name the run in their payload and belong to none, so that they never enter a record. `digest` is that
 * of the bundle the record is made from, for a run this checkout holds only as a bundle.
 */
export function queueRecord(
  ctx: EngineContext,
  tx: Tx,
  runId: RunId,
  level: RecordLevel,
  digest?: string
): void {
  const event = emit(ctx, tx, 'record.queued', {
    run: runId,
    level,
    ...(digest === undefined ? {} : {digest}),
  });
  tx.insert(recordDeliveries)
    .values({runId, level, eventSeq: event.seq, queuedAt: event.createdAt})
    .run();
}

/** The level a record is queued at now: null where the checkout is not linked or no level was chosen. */
function levelToQueue(ctx: EngineContext, tx: Tx): RecordLevel | null {
  if (readLink(tx) === null) return null;
  let level: ForwardLevel;
  try {
    ({level} = readClubhouseSetting(projectDirectory(ctx)));
  } catch (error) {
    // A run goes on or ends the same with a broken setting. Sending reads the file again right after, and says what is wrong with it.
    if (isLilCaddieError(error)) return null;
    throw error;
  }
  return level === 'off' ? null : level;
}

/** Queues a run this checkout holds at `level`, unless a record of it waits there that no sender has yet: that one is made from the run when it is sent. */
export function queueUnlessWaiting(
  ctx: EngineContext,
  tx: Tx,
  runId: RunId,
  level: RecordLevel
): void {
  const waits = tx
    .select({id: recordDeliveries.id})
    .from(recordDeliveries)
    .where(
      and(
        eq(recordDeliveries.runId, runId),
        eq(recordDeliveries.level, level),
        eq(recordDeliveries.state, 'waiting'),
        or(
          isNull(recordDeliveries.claimExpires),
          lte(recordDeliveries.claimExpires, nowIso())
        )
      )
    )
    .limit(1)
    .get();
  if (waits === undefined) queueRecord(ctx, tx, runId, level);
}

/** Queues a run that started, moved on, came to wait or ended, in the transaction that says so. */
export function queueRun(ctx: EngineContext, tx: Tx, runId: RunId): void {
  const level = levelToQueue(ctx, tx);
  if (level !== null) queueUnlessWaiting(ctx, tx, runId, level);
}

/**
 * Where a bundle of a run this checkout holds only as a bundle is kept, until a record of it is sent or none can be made
 * from it: the one taken in last under the run's id (`aside` null), an earlier one under its digest.
 */
function keptBundlePath(
  ctx: EngineContext,
  runId: RunId,
  aside: string | null
): string {
  const folder = path.join(stateDirectory(ctx), KEPT_BUNDLES_FOLDER);
  const file = path.resolve(
    folder,
    `${runId}${aside === null ? '' : `.${aside}`}${KEPT_BUNDLE_EXTENSION}`
  );
  if (!isInside(folder, file)) {
    throw new LilCaddieError(
      `The bundle of run ${runId} would be kept outside the folder kept bundles are in.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'A run id names no folder. Export the bundle again where the run was done: `lilcaddie bundle export <run-id>`.',
      }
    );
  }
  return file;
}

/** The digest of a bundle as its record's `record.queued` event holds it: null where it names none. */
function bundleDigest(held: unknown): string | null {
  if (held === null || held === undefined) return null;
  if (typeof held === 'string' && BUNDLE_DIGEST.test(held)) return held;
  throw new LilCaddieError(
    'A record in this checkout’s ledger names the bundle it is made from by something that is not a digest.',
    {
      code: 'E_STORE',
      hint: 'Check the ledger with `lilcaddie ledger verify`, which says where it was changed.',
    }
  );
}

const queuedDigest = sql<unknown>`json_extract(${events.payload}, '$.digest')`;

/**
 * Whether a record of `runId` is in one of `states`: one made from the bundle of digest `digest`, or, where that is
 * null, any record of it.
 */
function hasRecord(
  conn: Conn,
  runId: RunId,
  states: readonly DeliveryState[],
  digest: string | null
): boolean {
  return (
    conn
      .select({id: recordDeliveries.id})
      .from(recordDeliveries)
      .innerJoin(events, eq(events.seq, recordDeliveries.eventSeq))
      .where(
        and(
          eq(recordDeliveries.runId, runId),
          inArray(recordDeliveries.state, [...states]),
          digest === null ? undefined : sql`${queuedDigest} = ${digest}`
        )
      )
      .limit(1)
      .get() !== undefined
  );
}

/**
 * The newest record of `runId` that `condition` holds for, with the digest of the bundle it is made from, null where it
 * names none; or null where there is no such record.
 */
function newestRecord(
  conn: Conn,
  runId: RunId,
  condition: SQL
): {readonly digest: string | null} | null {
  const row = conn
    .select({digest: queuedDigest})
    .from(recordDeliveries)
    .innerJoin(events, eq(events.seq, recordDeliveries.eventSeq))
    .where(and(eq(recordDeliveries.runId, runId), condition))
    .orderBy(desc(recordDeliveries.id))
    .limit(1)
    .get();
  return row === undefined ? null : {digest: bundleDigest(row.digest)};
}

/** The digest of the bundle of `runId` taken in last with its record queued, which is kept under the run's id; or null. */
function keptDigest(conn: Conn, runId: RunId): string | null {
  return newestRecord(conn, runId, isNotNull(queuedDigest))?.digest ?? null;
}

/**
 * Where the bundle of digest `digest` of `runId` is kept, or the bundle taken in last where `digest` is null; `last`
 * is the run's `keptDigest`.
 */
function keptBundleFile(
  ctx: EngineContext,
  runId: RunId,
  digest: string | null,
  last: string | null
): string {
  return keptBundlePath(
    ctx,
    runId,
    digest === null || digest === last ? null : digest
  );
}

/**
 * Queues the record of a run kept on a record of its own, taken in as a bundle of digest `digest` in this
 * transaction, as `queueRun` does a run that ends, and keeps the bundle to make the record from. Left out: a run
 * this checkout holds in its own tables, whose record is made from them, and a bundle whose record was already sent
 * or still waits. Gives what was kept, or null: the bundle is written before the transaction commits, so a caller
 * whose transaction then fails undoes it with `dropUntakenBundle`. A bundle the record of an earlier one still waits
 * for is moved aside first, so that each record is made from the bundle it was queued with.
 */
export function queueImportedRun(
  ctx: EngineContext,
  tx: Tx,
  bundle: RunBundle,
  digest: string
): KeptBundle | null {
  const level = levelToQueue(ctx, tx);
  if (level === null) return null;
  const runId = parseId('run', bundle.run.id);
  if (
    findRun(tx, runId) !== undefined ||
    hasRecord(tx, runId, ['sent', 'waiting'], digest)
  ) {
    return null;
  }
  const earlier = keptDigest(tx, runId);
  // Asked before this bundle's record is queued: the earlier may be this same bundle, its record refused for good.
  const earlierWaits =
    earlier !== null && hasRecord(tx, runId, ['waiting'], earlier);
  queueRecord(ctx, tx, runId, level, digest);
  // Written last, so that nothing after it in here can fail and leave it behind.
  const file = keptBundlePath(ctx, runId, null);
  const notKept = (error: unknown): LilCaddieError =>
    new LilCaddieError(
      `The bundle of run ${runId} could not be kept to make its record from.`,
      {
        code: 'E_STORE',
        hint: 'Check that this user may write to the checkout’s state folder, and take the bundle in again. Nothing was taken in.',
        cause: error,
      }
    );
  let movedAside: string | null = null;
  try {
    fs.mkdirSync(path.dirname(file), {recursive: true});
    if (
      earlierWaits &&
      fs.lstatSync(file, {throwIfNoEntry: false}) !== undefined
    ) {
      const aside = keptBundlePath(ctx, runId, earlier);
      fs.renameSync(file, aside);
      movedAside = aside;
    }
  } catch (error) {
    throw notKept(error);
  }
  const kept: KeptBundle = {runId, file, movedAside};
  try {
    writeFileWhole(file, canonicalJson(bundle), OWNER_ONLY);
  } catch (error) {
    if (movedAside !== null) dropUntakenBundle(kept, notKept(error));
    throw notKept(error);
  }
  return kept;
}

/** What a person can do for a run held only as a bundle, where no bundle of it is kept that its record can be made from. */
export const NO_RECORD_MADE_HERE = `Its record cannot be made here. The bundle the sandbox kept when its run ended may still hold the run, among the newest it keeps in the \`${SANDBOX_BUNDLES_FOLDER}\` folder of lilcaddie's home (\`~/.lilcaddie/\` unless ${ENV.home} names another), under a name that ends in its id: \`lilcaddie bundle verify <file>\` checks it.`;

/**
 * The bundle of digest `digest` kept for a run this checkout holds only as a bundle, or the one taken in last where
 * `digest` is null. Refused as `E_NOT_FOUND` where there is none, or what is there is no bundle, and as `E_STORE`
 * where it could not be read now, which may pass.
 */
export function readKeptBundle(
  ctx: EngineContext,
  runId: RunId,
  digest: string | null
): RunBundle {
  const unkept = (why: string, cause?: unknown): LilCaddieError =>
    new LilCaddieError(
      `Run ${runId} is not in this checkout’s record, and the bundle kept to make its record from cannot be read: ${why}.`,
      {
        code: 'E_NOT_FOUND',
        hint: NO_RECORD_MADE_HERE,
        cause,
      }
    );
  // The system's own error is left out: it names the file's path, which the answer kept for the record would carry.
  const unread = (error: unknown): LilCaddieError =>
    errorCode(error) === 'ENOENT'
      ? unkept(whyUnread(error))
      : new LilCaddieError(
          `The bundle kept to make the record of run ${runId} from cannot be read now: ${whyUnread(error)}.`,
          {
            code: 'E_STORE',
            hint: 'Check that this user may read the checkout’s state folder. The record waits, and is made at the next send once the bundle can be read.',
          }
        );
  // Opened in one step with finding it, so that a bundle taken in meanwhile does not move it from under its name.
  const descriptor = ctx.store.write(tx => {
    const file = keptBundleFile(ctx, runId, digest, keptDigest(tx, runId));
    try {
      return fs.openSync(file, 'r');
    } catch (error) {
      throw unread(error);
    }
  });
  let text: string | null;
  try {
    text =
      fs.fstatSync(descriptor).size > MAX_BUNDLE_BYTES
        ? null
        : fs.readFileSync(descriptor, 'utf8');
  } catch (error) {
    throw unread(error);
  } finally {
    fs.closeSync(descriptor);
  }
  if (text === null) {
    throw unkept(`it is larger than ${MAX_BUNDLE_BYTES} bytes`);
  }
  try {
    return parseBundle(text);
  } catch (error) {
    if (!isLilCaddieError(error)) throw error;
    throw unkept(errorChain(error), error);
  }
}

/** Whether the bundle of `runId` taken in last is kept, whether or not it can be read. */
function keepsBundleOf(ctx: EngineContext, runId: RunId): boolean {
  const file = keptBundlePath(ctx, runId, null);
  try {
    return fs.lstatSync(file, {throwIfNoEntry: false}) !== undefined;
  } catch (error) {
    throw new LilCaddieError(
      `Whether a bundle is kept for run ${runId} cannot be told: ${whyUnread(error)}.`,
      {
        code: 'E_STORE',
        hint: 'Check that this user may read the checkout’s state folder, and run the command again.',
      }
    );
  }
}

/** The kept bundle a person's sending or preview of the record of a run this checkout holds only as a bundle is made from. */
export interface BundleToSend {
  /** Null for the bundle kept under the run's id, where no record of it names its digest. */
  readonly digest: string | null;
  /** Whether a record made from it waits. */
  readonly waits: boolean;
}

/**
 * The bundle of `runId` its record is made from when a person asks for it: the one taken in last, where it is kept,
 * else that of the newest record of the run that waits. Null where neither is.
 */
export function bundleToSend(
  ctx: EngineContext,
  conn: Conn,
  runId: RunId
): BundleToSend | null {
  if (keepsBundleOf(ctx, runId)) {
    const digest = keptDigest(conn, runId);
    return {digest, waits: hasRecord(conn, runId, ['waiting'], digest)};
  }
  const waiting = newestRecord(
    conn,
    runId,
    eq(recordDeliveries.state, 'waiting')
  );
  return waiting === null ? null : {digest: waiting.digest, waits: true};
}

/** The name of a kept bundle's file, in the words that tell a person where to find it. */
const inKeptBundles = (file: string): string =>
  `${path.basename(file)} in the folder ${KEPT_BUNDLES_FOLDER} of the checkout’s state folder`;

/**
 * Removes the bundles kept for a run whose digest `done` holds for, unless the run is in this checkout's tables, and
 * keeps any a record that waits is to be made from.
 */
function dropBundles(
  ctx: EngineContext,
  runId: RunId,
  done: (digest: string | null) => boolean
): void {
  // One step with the check, so that a bundle taken in again meanwhile is not removed under its queued record.
  ctx.store.write(tx => {
    if (findRun(tx, runId) !== undefined) return;
    const last = keptDigest(tx, runId);
    const bundles = tx
      .select({
        digest: queuedDigest,
        waits:
          sql<number>`max(${eq(recordDeliveries.state, 'waiting')})`.mapWith(
            Number
          ),
      })
      .from(recordDeliveries)
      .innerJoin(events, eq(events.seq, recordDeliveries.eventSeq))
      .where(eq(recordDeliveries.runId, runId))
      .groupBy(queuedDigest)
      .all()
      .map(({digest, waits}) => {
        const held = bundleDigest(digest);
        return {
          digest: held,
          file: keptBundleFile(ctx, runId, held, last),
          waits: waits > 0,
        };
      });
    // By file, not digest: a record that names no digest is made from the bundle taken in last.
    const waitedFor = new Set(
      bundles.filter(({waits}) => waits).map(({file}) => file)
    );
    for (const {digest, file} of bundles) {
      if (!done(digest) || waitedFor.has(file)) continue;
      try {
        fs.rmSync(file, {force: true});
      } catch (error) {
        throw new LilCaddieError(
          `The record of run ${runId} is settled, and a bundle kept to make its records from could not be removed.`,
          {
            code: 'E_STORE',
            hint: `Remove ${inKeptBundles(file)}. What became of the record is kept.`,
            cause: error,
          }
        );
      }
    }
  });
}

/** Removes the bundle of digest `digest` kept for a run, once no record can be made from it. */
export function dropKeptBundle(
  ctx: EngineContext,
  runId: RunId,
  digest: string | null
): void {
  dropBundles(ctx, runId, kept => kept === digest);
}

/**
 * Removes every bundle kept for a run once a record of it was sent, but those whose records wait: the server holds a
 * run's records in order, so it would refuse one made from a bundle older than the record it holds.
 */
export function dropKeptBundlesOnceSent(
  ctx: EngineContext,
  runId: RunId
): void {
  dropBundles(ctx, runId, () => true);
}

/**
 * Undoes what `queueImportedRun` kept, for taking a bundle in that then failed with `failure`: the bundle is removed,
 * and one it moved aside put back. Where that fails too, refuses with both, `failure` kept as the cause.
 */
export function dropUntakenBundle(kept: KeptBundle, failure: unknown): void {
  const {runId, file, movedAside} = kept;
  try {
    if (movedAside === null) fs.rmSync(file, {force: true});
    else fs.renameSync(movedAside, file);
  } catch (error) {
    throw new LilCaddieError(
      `Run ${runId} was not taken in (${errorChain(failure)}), and the bundle kept to make its record from could not be ${movedAside === null ? 'removed' : 'put back'} (${errorCode(error) ?? 'no reason given'}).`,
      {
        code: 'E_STORE',
        hint:
          movedAside === null
            ? `Remove ${inKeptBundles(file)}.`
            : `Put ${inKeptBundles(movedAside)} in the place of ${path.basename(file)}.`,
        cause: failure,
      }
    );
  }
}

/** The state of the record of `runId` settled last, sent or refused for good; null where none was. */
export function lastSettled(conn: Conn, runId: RunId): DeliveryState | null {
  return (
    conn
      .select({state: recordDeliveries.state})
      .from(recordDeliveries)
      .where(
        and(
          eq(recordDeliveries.runId, runId),
          ne(recordDeliveries.state, 'waiting')
        )
      )
      .orderBy(desc(recordDeliveries.id))
      .limit(1)
      .get()?.state ?? null
  );
}

/**
 * Takes the waiting record to try next, fewest attempts first and then oldest, leaving out those in `tried`, those of
 * a run with another record claimed, and those of a run with an earlier record that waits, tried in this pass or not:
 * the server holds a run's records one after another and refuses for good one older than the record it holds, so they
 * are sent strictly in the order they were queued. Null where there is none.
 */
export function claimNext(
  ctx: EngineContext,
  tried: readonly number[]
): Claim | null {
  const now = Date.parse(nowIso());
  const at = new Date(now).toISOString();
  const token = randomUUID();
  const next = alias(recordDeliveries, 'next');
  const other = alias(recordDeliveries, 'other');
  const earlier = alias(recordDeliveries, 'earlier');
  // A lock that expires by itself, not a change of state: it writes no event.
  return ctx.store.write(tx => {
    const [row] = tx
      .update(recordDeliveries)
      .set({
        claimedBy: token,
        claimExpires: new Date(now + CLAIM_MS).toISOString(),
      })
      .where(
        inArray(
          recordDeliveries.id,
          tx
            .select({id: next.id})
            .from(next)
            .where(
              and(
                eq(next.state, 'waiting'),
                notInArray(next.id, [...tried]),
                or(isNull(next.claimExpires), lte(next.claimExpires, at)),
                notExists(
                  tx
                    .select({id: other.id})
                    .from(other)
                    .where(
                      and(
                        eq(other.runId, next.runId),
                        gt(other.claimExpires, at)
                      )
                    )
                ),
                notExists(
                  tx
                    .select({id: earlier.id})
                    .from(earlier)
                    .where(
                      and(
                        eq(earlier.runId, next.runId),
                        eq(earlier.state, 'waiting'),
                        lt(earlier.id, next.id)
                      )
                    )
                )
              )
            )
            .orderBy(asc(next.attempts), asc(next.queuedAt), asc(next.id))
            .limit(1)
        )
      )
      .returning()
      .all();
    if (row === undefined) return null;
    const queued = tx
      .select({digest: queuedDigest})
      .from(events)
      .where(eq(events.seq, row.eventSeq))
      .get();
    return {
      delivery: row.id,
      runId: row.runId,
      level: row.level,
      token,
      digest: bundleDigest(queued?.digest),
    };
  });
}

/** Whether the record of `runId` queued at `queuedSeq` was deferred for an outcome of `kind` since `since`. */
function deferredSince(
  tx: Tx,
  runId: RunId,
  queuedSeq: number,
  kind: OutcomeKind,
  since: string
): boolean {
  // From the newest back, so that the search ends at the last deferral rather than going through every one before it.
  const last = tx
    .select({at: events.createdAt})
    .from(events)
    .where(
      and(
        eq(events.kind, ATTEMPT_EVENT.waiting),
        gt(events.seq, queuedSeq),
        sql`json_extract(${events.payload}, '$.run') = ${runId}`,
        sql`json_extract(${events.payload}, '$.kind') = ${kind}`
      )
    )
    .orderBy(desc(events.seq))
    .limit(1)
    .get();
  return last !== undefined && last.at > since;
}

/**
 * Keeps how an attempt ended and lets go of the claim, with an event unless the record waits again for a kind of
 * outcome it waited for within the interval before. Null, keeping nothing, where the claim had run out.
 */
export function settleClaim(
  ctx: EngineContext,
  claim: Claim,
  attempt: Attempt
): SentRecord | null {
  const {state, kind, answer, level, bytes, documents} = attempt;
  const held = documents?.held ?? null;
  return ctx.store.write(tx => {
    const attemptedAt = nowIso();
    const claimed = and(
      eq(recordDeliveries.id, claim.delivery),
      eq(recordDeliveries.claimedBy, claim.token),
      gt(
        recordDeliveries.claimExpires,
        new Date(Date.parse(attemptedAt)).toISOString()
      )
    );
    const before = tx
      .select({
        attempts: recordDeliveries.attempts,
        eventSeq: recordDeliveries.eventSeq,
      })
      .from(recordDeliveries)
      .where(claimed)
      .get();
    if (before === undefined) return null;
    const attempts = before.attempts + 1;
    const row = tx
      .update(recordDeliveries)
      .set({
        state,
        answer,
        level,
        bytes,
        attempts,
        attemptedAt,
        claimedBy: null,
        claimExpires: null,
        documents: held,
        documentsAnswer: documents?.refusal ?? null,
        documentsDigest: documents?.digest ?? null,
      })
      .where(claimed)
      .returning()
      .get();
    // While a server is away every change of a run tries every waiting record: an event each time would fill the ledger,
    // and so would one each time the words or the kind of outcome change, as where a proxy answers 502 and 503 by turns.
    if (
      state !== 'waiting' ||
      !deferredSince(
        tx,
        claim.runId,
        before.eventSeq,
        kind,
        new Date(Date.parse(attemptedAt) - DEFERRAL_INTERVAL_MS).toISOString()
      )
    ) {
      emit(ctx, tx, ATTEMPT_EVENT[state], {
        run: claim.runId,
        level,
        bytes,
        attempt: attempts,
        kind,
        [state === 'sent' ? 'mark' : 'reason']: answer,
        ...(held === null ? {} : {documents: held}),
      });
    }
    return listed(row);
  });
}

function listed(row: RecordDeliveryRow): SentRecord {
  return {
    run: row.runId,
    level: row.level,
    at: row.attemptedAt ?? row.queuedAt,
    bytes: row.bytes,
    answer: row.answer,
    attempts: row.attempts,
    state: row.state,
    ...(row.documents === null ? {} : {documents: row.documents}),
    ...(row.documentsAnswer === null
      ? {}
      : {documentsAnswer: row.documentsAnswer}),
  };
}

/**
 * The digest of the set of a run's documents the server holds, and how many are in it; null where that is not known:
 * none was sent, or the server did not say that it kept the last one.
 */
export function lastDocuments(
  conn: Conn,
  runId: RunId
): {readonly digest: string; readonly held: number} | null {
  const last = conn
    .select({
      digest: recordDeliveries.documentsDigest,
      held: recordDeliveries.documents,
    })
    .from(recordDeliveries)
    .where(
      and(
        eq(recordDeliveries.runId, runId),
        isNotNull(recordDeliveries.documentsDigest)
      )
    )
    .orderBy(desc(recordDeliveries.id))
    .limit(1)
    .get();
  const {digest = null, held = null} = last ?? {};
  return digest === null || held === null ? null : {digest, held};
}

/**
 * How many records `sentRecords` lists when told `limit`: at least one and at most `MAX_SENT_LIMIT`. Where it lists
 * that many, there may be older ones.
 */
export function sentLimit(limit: number): number {
  return Math.min(Math.max(1, limit), MAX_SENT_LIMIT);
}

/** The records queued last, newest first, whatever became of them: as many as `sentLimit` says. */
export function sentRecords(
  ctx: EngineContext,
  limit = DEFAULT_SENT_LIMIT
): SentRecord[] {
  return ctx.store.db
    .select()
    .from(recordDeliveries)
    .orderBy(desc(recordDeliveries.id))
    .limit(sentLimit(limit))
    .all()
    .map(listed);
}

export function countWaiting(conn: Conn): number {
  return (
    conn
      .select({waiting: count()})
      .from(recordDeliveries)
      .where(eq(recordDeliveries.state, 'waiting'))
      .get()?.waiting ?? 0
  );
}

/** Why the waiting record that was tried last was not taken, or null where none was tried. */
export function lastDeferral(conn: Conn): string | null {
  return (
    conn
      .select({answer: recordDeliveries.answer})
      .from(recordDeliveries)
      .where(
        and(
          eq(recordDeliveries.state, 'waiting'),
          isNotNull(recordDeliveries.attemptedAt)
        )
      )
      .orderBy(desc(recordDeliveries.attemptedAt), desc(recordDeliveries.id))
      .limit(1)
      .get()?.answer ?? null
  );
}
