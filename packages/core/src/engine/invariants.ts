/**
 * Project invariants: files no run may touch, whatever its loop says.
 *
 * A loop's `protect` is the loop's own rule and holds for one phase. An
 * invariant is the project's rule. It comes from `.looprig/config.json`, is
 * judged for every phase of every run against how the files stood when the
 * run started, and no loop file can leave it out or relax it.
 *
 * The one way past it is a human's break-glass: a recorded override with a
 * reason, for one run, that expires. While it is in force a change to the
 * paths it names is accepted, and each acceptance is itself recorded, so the
 * ledger shows who allowed what, why, and exactly which bytes.
 *
 * FAILURE DIRECTION: CLOSED. With no record of how the files stood at the
 * start, "unchanged" cannot be proven and the invariant is not passed.
 */
import {and, asc, desc, eq, inArray} from 'drizzle-orm';
import {z} from 'zod';
import {
  LooprigError,
  canonicalJson,
  compileGlob,
  hashFiles,
  nowIso,
  type RunId,
} from '@looprig/shared';
import {INVARIANT_GATE_ID} from '../loop/definition.js';
import {
  toResult,
  type FileHashes,
  type GateOutcome,
  type GateResult,
} from '../loop/gates.js';
import {parsePayload} from '../store/ledger.js';
import {
  breakGlass,
  events,
  type BreakGlassRow,
  type RunRow,
} from '../store/schema.js';
import {type Conn, type Tx} from '../store/store.js';
import {
  MAX_SNAPSHOT_FILES,
  assertHuman,
  breakGlassInputSchema,
  emit,
  isLive,
  parseInput,
  resolveRun,
  type BreakGlassInput,
  type EngineContext,
} from './context.js';
import {emitHuman} from './signing.js';

/** Most files named in one message or one evidence record. */
const MAX_REPORTED = 50;
/** What an accepted change records for a file that was removed. */
const REMOVED = 'removed';

const hashesSchema = z.record(z.string(), z.string());
const globsSchema = z.array(z.string());

/** A change that a break-glass in force allows, waiting to be recorded. */
export interface Acceptance {
  /** The break-glass record that allows it. */
  readonly breakGlass: number;
  /** Each accepted file with the hash of its new content, or `removed`. */
  readonly files: Readonly<Record<string, string>>;
}

/**
 * Hashes the files the invariants protect, as they stand now. Taken when a
 * run starts and kept in its `run.started` event.
 *
 * @throws LooprigError `E_INVALID_DEFINITION` if the globs match more files
 *     than one snapshot may hold: an invariant is for a few named files.
 */
export function invariantBaseline(ctx: EngineContext): FileHashes | null {
  if (ctx.invariants.protect.length === 0) return null;
  const hashes = hashFiles(ctx.root, ctx.invariants.protect);
  const count = Object.keys(hashes).length;
  if (count > MAX_SNAPSHOT_FILES) {
    throw new LooprigError(
      `The project's invariants protect ${count} files; at most ${MAX_SNAPSHOT_FILES} can be tracked.`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'Narrow `invariants.protect` in .looprig/config.json to the files that must never change, such as ".env" or a lockfile.',
      }
    );
  }
  return hashes;
}

/** The globs a break-glass row covers. Parsed: it is JSON from our own table. */
function coveredGlobs(row: BreakGlassRow): string[] {
  const parsed = globsSchema.safeParse(JSON.parse(row.paths) as unknown);
  // An unreadable record excuses nothing.
  return parsed.success ? parsed.data : [];
}

/** The break-glass records of a run that have not expired, oldest first. */
export function activeBreakGlass(conn: Conn, runId: RunId): BreakGlassRow[] {
  // Time does not run backwards. The clock can be set from the environment
  // (`LOOPRIG_NOW`, for tests), and one set back to inside the window would
  // bring an expired override to life: so "now" is never earlier than the
  // newest thing the ledger has recorded.
  const newest = conn
    .select({at: events.createdAt})
    .from(events)
    .orderBy(desc(events.seq))
    .limit(1)
    .get();
  const now = Math.max(
    Date.parse(nowIso()),
    newest === undefined ? 0 : Date.parse(newest.at)
  );
  return conn
    .select()
    .from(breakGlass)
    .where(eq(breakGlass.runId, runId))
    .orderBy(asc(breakGlass.id))
    .all()
    .filter(row => Date.parse(row.expiresAt) > now);
}

/**
 * How the protected files must stand for the invariants to hold: as they
 * were when the run started, with every change a break-glass accepted since.
 * Null when the run recorded no starting point.
 */
function expectedHashes(
  ctx: EngineContext,
  runId: RunId
): Map<string, string> | null {
  const rows = ctx.store.db
    .select({kind: events.kind, payload: events.payload})
    .from(events)
    .where(
      and(
        eq(events.runId, runId),
        inArray(events.kind, ['run.started', 'invariant.accepted'])
      )
    )
    .orderBy(asc(events.seq))
    .all();
  let expected: Map<string, string> | null = null;
  for (const row of rows) {
    const payload = parsePayload(row.payload);
    if (row.kind === 'run.started') {
      const baseline = hashesSchema.safeParse(payload['invariants']);
      expected = baseline.success
        ? new Map(Object.entries(baseline.data))
        : null;
      continue;
    }
    const accepted = hashesSchema.safeParse(payload['files']);
    if (expected === null || !accepted.success) continue;
    for (const [file, hash] of Object.entries(accepted.data)) {
      if (hash === REMOVED) expected.delete(file);
      else expected.set(file, hash);
    }
  }
  return expected;
}

/**
 * Judges the project's invariants for a run, as one more gate result.
 *
 * @returns null when the project has no invariants, or the run started
 *     before they were recorded with it. Otherwise the result, and any
 *     change a break-glass allows, which the caller records with it.
 */
export function evaluateInvariants(
  ctx: EngineContext,
  run: RunRow
): {result: GateResult; acceptance: Acceptance | null} | null {
  const {protect} = ctx.invariants;
  // A run with no pins predates invariants; its position check would have
  // refused it otherwise, since the invariants are part of what is pinned.
  if (protect.length === 0 || run.pins === null) return null;
  const done = (
    outcome: GateOutcome,
    acceptance: Acceptance | null = null
  ): {result: GateResult; acceptance: Acceptance | null} => ({
    result: toResult(INVARIANT_GATE_ID, 'unchanged', true, outcome),
    acceptance,
  });
  const expected = expectedHashes(ctx, run.id);
  if (expected === null) {
    return done({
      pass: false,
      evaluated: false,
      message: `No record of ${protect.join(', ')} was taken when run ${run.id} started, so the project's invariants cannot be proven to hold. This is a looprig fault, not yours: stop and report it.`,
    });
  }
  const now = hashFiles(ctx.root, protect);
  const changed = [...new Set([...expected.keys(), ...Object.keys(now)])]
    .filter(file => expected.get(file) !== now[file])
    .sort();
  if (changed.length === 0) {
    return done({
      pass: true,
      message: `${Object.keys(now).length} file(s) under the project's invariants are as they should be.`,
      evidence: {changed},
    });
  }
  const excusedBy = new Map<string, BreakGlassRow>();
  for (const row of activeBreakGlass(ctx.store.db, run.id)) {
    const patterns = coveredGlobs(row).map(glob => compileGlob(glob));
    for (const file of changed) {
      if (!excusedBy.has(file) && patterns.some(p => p.test(file))) {
        excusedBy.set(file, row);
      }
    }
  }
  const refused = changed.filter(file => !excusedBy.has(file));
  const first = [...excusedBy.values()][0];
  const acceptance: Acceptance | null =
    first === undefined
      ? null
      : {
          breakGlass: first.id,
          files: Object.fromEntries(
            [...excusedBy.keys()].map(file => [file, now[file] ?? REMOVED])
          ),
        };
  // Every changed file is excused, so at least one record excuses something.
  if (refused.length === 0 && first !== undefined) {
    return done(
      {
        pass: true,
        message: `${excusedBy.size} change(s) to files under the project's invariants are accepted under break-glass #${first.id} by ${first.by}: ${first.reason}`,
        evidence: {accepted: [...excusedBy.keys()].slice(0, MAX_REPORTED)},
      },
      acceptance
    );
  }
  const shown = refused.slice(0, MAX_REPORTED);
  return done(
    {
      pass: false,
      message: `These files are protected by the project's invariants and were added, changed or removed during this run: ${shown.join(', ')}. Put them back exactly as they were. No loop can relax an invariant. If the change is truly needed, stop and tell the user why: only a person can allow it, from their own terminal, with \`looprig break-glass\`.`,
      evidence: {changed: shown, total: refused.length},
    },
    acceptance
  );
}

/**
 * Records a change that a break-glass allowed, in the caller's transaction.
 * From here on the accepted content is what the invariant expects, so the
 * acceptance outlives the override's expiry and the run is not left failing.
 */
export function recordAcceptance(
  ctx: EngineContext,
  tx: Tx,
  run: RunRow,
  acceptance: Acceptance
): void {
  emit(
    ctx,
    tx,
    'invariant.accepted',
    {breakGlass: acceptance.breakGlass, files: acceptance.files},
    run.id
  );
}

/**
 * Implements `Engine.breakGlass`: a human overrides the invariants for one
 * live run, for a limited time, giving the reason.
 */
export function breakGlassFor(
  ctx: EngineContext,
  input: BreakGlassInput,
  runId?: RunId
): BreakGlassRow {
  assertHuman('override the project invariants');
  const parsed = parseInput(breakGlassInputSchema, input, 'break-glass');
  const run = resolveRun(ctx, runId);
  if (!isLive(run.status)) {
    throw new LooprigError(`Run ${run.id} already ${run.status}.`, {
      code: 'E_NOT_ACTIVE',
      hint: 'A break-glass belongs to one live run. Start the run first.',
    });
  }
  const {protect} = ctx.invariants;
  if (protect.length === 0) {
    throw new LooprigError('This project has no invariants to override.', {
      code: 'E_INVALID_INPUT',
      hint: 'Invariants are set under `invariants.protect` in .looprig/config.json.',
    });
  }
  const paths = parsed.paths ?? [...protect];
  const by = parsed.by ?? 'human';
  const expiresAt = new Date(
    Date.parse(nowIso()) + parsed.minutes * 60_000
  ).toISOString();
  return ctx.store.write(tx => {
    const event = emitHuman(
      ctx,
      tx,
      'invariant.break-glass',
      {reason: parsed.reason, by, paths, expiresAt, minutes: parsed.minutes},
      run.id
    );
    const inserted = tx
      .insert(breakGlass)
      .values({
        runId: run.id,
        reason: parsed.reason,
        by,
        paths: canonicalJson(paths),
        expiresAt,
        eventSeq: event.seq,
        createdAt: event.createdAt,
      })
      .returning()
      .get();
    return inserted;
  });
}

/** The invariants as they bind a run now, for a status and for the hooks. */
export function invariantView(
  ctx: EngineContext,
  run: RunRow | null
): {protect: readonly string[]; excused: readonly string[]} {
  const {protect} = ctx.invariants;
  if (run === null || protect.length === 0) return {protect, excused: []};
  return {
    protect,
    excused: [
      ...new Set(activeBreakGlass(ctx.store.db, run.id).flatMap(coveredGlobs)),
    ],
  };
}
