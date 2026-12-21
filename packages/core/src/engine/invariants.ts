import {and, asc, desc, eq, inArray} from 'drizzle-orm';
import {z} from 'zod';
import {
  LilCaddieError,
  canonicalJson,
  compileGlob,
  hashFiles,
  namedFew,
  nowIso,
  type RunId,
} from '@lilcaddie/shared';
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

const MAX_REPORTED = 50;
const REMOVED = 'removed';

const hashesSchema = z.record(z.string(), z.string());
const globsSchema = z.array(z.string());

export interface Acceptance {
  readonly breakGlass: number;
  readonly files: Readonly<Record<string, string>>;
}

export function invariantBaseline(ctx: EngineContext): FileHashes | null {
  if (ctx.invariants.protect.length === 0) return null;
  const hashes = hashFiles(ctx.root, ctx.invariants.protect);
  const count = Object.keys(hashes).length;
  if (count > MAX_SNAPSHOT_FILES) {
    throw new LilCaddieError(
      `The project's invariants protect ${count} files; at most ${MAX_SNAPSHOT_FILES} can be tracked.`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'Narrow `invariants.protect` in .lilcaddie/config.json to the files that must never change, such as ".env" or a lockfile.',
      }
    );
  }
  return hashes;
}

/** The paths a break-glass row's stored `paths` names, or null where they are not a JSON list of strings. */
export function breakGlassPaths(paths: string): string[] | null {
  let stored: unknown;
  try {
    stored = JSON.parse(paths);
  } catch {
    // Null is the failure itself: every caller lets an unreadable row excuse nothing, so the parse error adds nothing.
    return null;
  }
  const parsed = globsSchema.safeParse(stored);
  return parsed.success ? parsed.data : null;
}

/** An unreadable row covers nothing, so a change it might have excused is refused. */
function coveredGlobs(row: BreakGlassRow): string[] {
  return breakGlassPaths(row.paths) ?? [];
}

export function activeBreakGlass(conn: Conn, runId: RunId): BreakGlassRow[] {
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

export function evaluateInvariants(
  ctx: EngineContext,
  run: RunRow
): {result: GateResult; acceptance: Acceptance | null} | null {
  const {protect} = ctx.invariants;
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
      message: `No record of ${protect.join(', ')} was taken when run ${run.id} started, so the project's invariants cannot be proven to hold. This is a lilcaddie fault, not yours: stop and report it.`,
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
  const unreadable: number[] = [];
  for (const row of activeBreakGlass(ctx.store.db, run.id)) {
    const globs = breakGlassPaths(row.paths);
    if (globs === null) unreadable.push(row.id);
    const patterns = (globs ?? []).map(glob => compileGlob(glob));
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
  const unreadNames = namedFew(
    unreadable.map(id => `break-glass #${id}`),
    MAX_REPORTED
  );
  const unreadNote =
    unreadable.length === 0
      ? ''
      : unreadable.length === 1
        ? ` The paths stored for ${unreadNames} cannot be read, so it covers nothing: a person must give a new one.`
        : ` The paths stored for ${unreadNames} cannot be read, so they cover nothing: a person must give new ones.`;
  return done(
    {
      pass: false,
      message: `These files are protected by the project's invariants and were added, changed or removed during this run: ${shown.join(', ')}. Put them back exactly as they were. No loop can relax an invariant. If the change is truly needed, stop and tell the user why: only a person can allow it, from their own terminal, with \`lilcaddie break-glass\`.${unreadNote}`,
      evidence: {changed: shown, total: refused.length},
    },
    acceptance
  );
}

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

export function breakGlassFor(
  ctx: EngineContext,
  input: BreakGlassInput,
  runId?: RunId
): BreakGlassRow {
  assertHuman('override the project invariants');
  const parsed = parseInput(breakGlassInputSchema, input, 'break-glass');
  const run = resolveRun(ctx, runId);
  if (!isLive(run.status)) {
    throw new LilCaddieError(`Run ${run.id} already ${run.status}.`, {
      code: 'E_NOT_ACTIVE',
      hint: 'A break-glass belongs to one live run. Start the run first.',
    });
  }
  const {protect} = ctx.invariants;
  if (protect.length === 0) {
    throw new LilCaddieError('This project has no invariants to override.', {
      code: 'E_INVALID_INPUT',
      hint: 'Invariants are set under `invariants.protect` in .lilcaddie/config.json.',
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
