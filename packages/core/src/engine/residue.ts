import {
  and,
  asc,
  count,
  eq,
  gt,
  inArray,
  isNotNull,
  max,
  sql,
} from 'drizzle-orm';
import {z} from 'zod';

import {
  LilCaddieError,
  firstLine,
  isIdOf,
  isLilCaddieError,
  oneLine,
  parseId,
  type RunId,
} from '@lilcaddie/shared';

import type {Loop} from '../loop/definition.js';
import {
  GATE_BASES,
  NOT_JUDGED,
  builtInBasis,
  type GateBasis,
} from '../loop/gates.js';
import {parsePayload, type EventKind} from '../store/ledger.js';
import {
  breakGlass,
  events,
  evidence,
  gateResults,
  waivers,
  type EvidenceMethod,
  type RunRow,
  type WaiverScope,
  type WaiverState,
} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {breakGlassPaths} from './invariants.js';
import {usedWaivers, waiverStateLabel, waiversInForce} from './waivers.js';

/**
 * The checks' residue: what the gates of a run let through without confirming
 * it. A waiver that set a finding aside, and a caveat on a piece of evidence.
 * It is given in answer to a review that states how it was made, so that the
 * reviewer's judgment is on the record before the reviewer is shown it.
 */

/** The kind of evidence a code review is recorded as. */
export const REVIEW_KIND = 'review';

/** The most entries one answer lists; the total is always given. */
export const MAX_RESIDUE_ENTRIES = 50;

/** The most gate results of one run read at once. */
const MAX_GATE_RESULTS_READ = 5_000;

/** The caveat every record made by the session that wrote the work carries. */
export const AUTHOR_CAVEAT =
  'It was made by the session that wrote the work, not by a separate one.';

export type ResidueEntry =
  | {
      readonly type: 'waiver';
      readonly id: string;
      readonly gate: string;
      readonly scope: WaiverScope;
      readonly reason: string;
    }
  | {
      readonly type: 'caveat';
      readonly kind: string;
      readonly caveat: string;
    };

export interface Residue {
  /** At most MAX_RESIDUE_ENTRIES of them: waivers first, then caveats, oldest first. */
  readonly entries: readonly ResidueEntry[];
  /** How many there are in all. */
  readonly total: number;
}

/** The caveat a record of this method carries, or null when it carries none. */
export function caveatOf(method: EvidenceMethod | undefined): string | null {
  return method === 'author' ? AUTHOR_CAVEAT : null;
}

/** Rows read up to a cap: those within it, and whether there were more. */
interface CappedRead<Row> {
  readonly rows: Row[];
  readonly capped: boolean;
}

/** Rows read with a limit one past `cap`, so that a read which stopped at its cap says so. */
function withinCap<Row>(rows: Row[], cap: number): CappedRead<Row> {
  return {rows: rows.slice(0, cap), capped: rows.length > cap};
}

/** The ids of the waivers any judging of this run set a finding aside under. */
function waiversUsed(conn: Conn, runId: RunId): CappedRead<string> {
  const read = withinCap(
    conn
      .select({evidence: gateResults.evidence})
      .from(gateResults)
      .where(eq(gateResults.runId, runId))
      .orderBy(asc(gateResults.id))
      .limit(MAX_GATE_RESULTS_READ + 1)
      .all(),
    MAX_GATE_RESULTS_READ
  );
  const used = new Set(read.rows.flatMap(row => usedWaivers(row.evidence)));
  return {rows: [...used], capped: read.capped};
}

/** What the checks of a run let through: the waivers they used, and the caveats on its evidence. */
export function checksResidue(conn: Conn, runId: RunId): Residue {
  const waived = waiversUsed(conn, runId)
    .rows.flatMap(id => {
      const waiver = conn
        .select({
          id: waivers.id,
          gate: waivers.gate,
          scope: waivers.scope,
          reason: waivers.reason,
          seq: waivers.eventSeq,
        })
        .from(waivers)
        .where(sql`${waivers.id} = ${id}`)
        .get();
      return waiver === undefined ? [] : [waiver];
    })
    .sort((a, b) => a.seq - b.seq);
  const withCaveat = and(eq(evidence.runId, runId), isNotNull(evidence.weak));
  const caveats =
    conn.select({n: count()}).from(evidence).where(withCaveat).get()?.n ?? 0;
  const entries: ResidueEntry[] = waived
    .slice(0, MAX_RESIDUE_ENTRIES)
    .map(({seq: _seq, ...waiver}) => ({type: 'waiver', ...waiver}));
  const room = MAX_RESIDUE_ENTRIES - entries.length;
  if (room > 0 && caveats > 0) {
    const rows = conn
      .select({kind: evidence.kind, weak: evidence.weak})
      .from(evidence)
      .where(withCaveat)
      .orderBy(asc(evidence.id))
      .limit(room)
      .all();
    for (const row of rows) {
      if (row.weak === null) continue;
      entries.push({type: 'caveat', kind: row.kind, caveat: row.weak});
    }
  }
  return {entries, total: waived.length + caveats};
}

/**
 * Whether the residue has already answered a record in this visit to the
 * phase: an earlier review that stated its method, recorded since the phase
 * was entered. It is the one ordering lilcaddie can state; what else a session
 * read, it does not know.
 */
export function residueShownThisVisit(
  conn: Conn,
  runId: RunId,
  enteredSeq: number
): boolean {
  return (
    conn
      .select({id: evidence.id})
      .from(evidence)
      .where(
        and(
          eq(evidence.runId, runId),
          eq(evidence.kind, REVIEW_KIND),
          isNotNull(evidence.method),
          gt(evidence.eventSeq, enteredSeq)
        )
      )
      .limit(1)
      .get() !== undefined
  );
}

/**
 * The residue as the lines an answer prints; none for a record that was given
 * no residue. A waiver's reason is an agent's text and these lines reach a
 * person's terminal, so every stored value goes through `oneLine`, which
 * drops control characters and keeps an entry to its line.
 */
export function residueLines(residue: Residue | null): string[] {
  if (residue === null) return [];
  if (residue.total === 0) {
    return [
      'The checks set nothing aside in this run, and no evidence recorded before this carries a caveat.',
    ];
  }
  const more = residue.total - residue.entries.length;
  return [
    `What the checks let through in this run (${residue.total}):`,
    ...residue.entries.map(entry =>
      entry.type === 'waiver'
        ? `- waiver ${oneLine(entry.id)} on gate "${oneLine(entry.gate)}" (${entry.scope}): ${oneLine(entry.reason)}`
        : `- caveat on "${oneLine(entry.kind)}" evidence: ${oneLine(entry.caveat)}`
    ),
    ...(more > 0 ? [`… and ${more} more.`] : []),
    'Give this list to whoever made the review. If an entry changes a finding, have the review corrected and record it again.',
  ];
}

/** How a record was made, in words a report or an answer can print. */
export function madeBy(method: EvidenceMethod): string {
  return method === 'author'
    ? 'made by the session that wrote the work'
    : 'made by a separate session';
}

/** What recording a piece of evidence is answered with, as lines: the tool and the command print the same. */
export function evidenceAddedLines(
  kind: string,
  added: {
    readonly id: number;
    readonly method: EvidenceMethod | null;
    readonly residue: Residue | null;
  }
): string[] {
  if (added.method === null)
    return [`Recorded "${kind}" evidence #${added.id}.`];
  const first = `Recorded "${kind}" evidence #${added.id}, ${madeBy(added.method)}.`;
  return [
    added.method === 'author'
      ? `${first} It carries a caveat wherever it is shown, and a gate may refuse it.`
      : first,
    ...residueLines(added.residue),
  ];
}

/** The most entries a run's residue lists; the total is always given. */
export const MAX_RUN_RESIDUE_ENTRIES = 200;

/** The most rows of one kind read into a run's residue. */
const MAX_EXCEPTION_ROWS_READ = 5_000;

const REPINNED = 'run.repinned' satisfies EventKind;
const ACCEPTED = 'invariant.accepted' satisfies EventKind;

/** The basis of a gate result that states none and whose gate is not a built-in one. */
const UNSTATED_BASIS = 'files' satisfies GateBasis;

/** The bases on which lilcaddie did not see the work itself: the agent's word, or an exit code alone. */
const UNSEEN_BASES: readonly GateBasis[] = ['reported', 'exit-code'];

/** The bases on which lilcaddie saw the work itself; a pass on any other stated word is in the residue. */
const SEEN_BASES: readonly string[] = GATE_BASES.filter(
  basis => !UNSEEN_BASES.includes(basis)
);

/** How a report or an answer words a basis that is not shown as stated. */
const BASIS_WORDING: ReadonlyMap<string, string> = new Map([
  ['reported' satisfies GateBasis, "reported (the agent's word)"],
  [NOT_JUDGED, 'not judged'],
]);

export type RunResidueEntry =
  | {
      readonly type: 'waiver';
      readonly id: string;
      readonly gate: string;
      readonly scope: WaiverScope;
      readonly reason: string;
      readonly by: string;
      readonly state: WaiverState;
      /** Whether any judging of the run set a finding aside under it. */
      readonly used: boolean;
    }
  | {
      readonly type: 'break-glass';
      readonly reason: string;
      readonly by: string;
      readonly paths: readonly string[];
      readonly expiresAt: string;
    }
  | {readonly type: 'repin'; readonly by: string; readonly at: string}
  | {readonly type: 'accepted'; readonly path: string}
  | {
      readonly type: 'gate';
      readonly gate: string;
      /** The word its result stated, kept as stated, or its built-in gate's where it stated none. */
      readonly basis: string;
      readonly enforced: boolean;
      readonly pass: boolean;
    };

type RunException = Exclude<RunResidueEntry, {readonly type: 'gate'}>;

export interface RunResidue {
  /** At most MAX_RUN_RESIDUE_ENTRIES of them, in the order their records were made. */
  readonly entries: readonly RunResidueEntry[];
  /** How many there are in all, or at least, where `atLeast` is set. */
  readonly total: number;
  /** Set where a read stopped at its cap, so there may be more than `total`. */
  readonly atLeast?: boolean;
}

/** One exception of a run as a report prints it. */
export interface RunExceptionLine {
  readonly type: RunException['type'];
  readonly text: string;
}

/** The exceptions of a run as a report lists them. */
export interface RunExceptions {
  /** True when the run has no waiver, break-glass, repin or accepted change. */
  readonly none: boolean;
  /** At most MAX_RUN_RESIDUE_ENTRIES of them, in the order their records were made. */
  readonly entries: readonly RunExceptionLine[];
  /** How many there are past those listed, or at least, where `atLeast` is set. */
  readonly more: number;
  /** True where a read stopped at its cap, so there may be more than `more`. */
  readonly atLeast: boolean;
}

/** An entry with the sequence number of the event that recorded it. */
interface Placed<Entry = RunResidueEntry> {
  readonly seq: number;
  readonly entry: Entry;
}

type PlacedException = Placed<RunException>;

/** A record of a run's exceptions that cannot be read, kept so that each reader of it can decide what to do. */
interface UnreadRecord {
  readonly seq: number;
  readonly type: RunException['type'];
  /** The record in words, as a sentence names it. */
  readonly what: string;
  readonly cause?: unknown;
}

/** Exceptions read up to their caps, with the records that could not be read. */
interface ExceptionsRead extends CappedRead<PlacedException> {
  readonly unread: readonly UnreadRecord[];
}

function unreadable(record: UnreadRecord): LilCaddieError {
  return new LilCaddieError(
    `The record of ${record.what} made by event #${record.seq} cannot be read, so the residue of its run cannot be given whole.`,
    {
      code: 'E_STORE',
      hint: 'Nothing was changed. Run `lilcaddie ledger verify` to see whether the record was edited.',
      cause: record.cause,
    }
  );
}

/** What a report lists in place of a record it cannot read. */
function unreadText(record: UnreadRecord): string {
  return `the record made by event #${record.seq} cannot be read, so it is not listed here. Run \`lilcaddie ledger verify\` to see whether it was edited; the run cannot be approved until it is repaired.`;
}

const repinnedSchema = z.object({by: z.string()});
const acceptedSchema = z.object({files: z.record(z.string(), z.string())});

/**
 * The waivers a judging of the run would count now (those in force, and the
 * run's own awaiting a person), read as they stand at this call and not as they
 * stood when the run was judged, with every waiver a judging of it used.
 */
function waiverEntries(conn: Conn, runId: RunId): CappedRead<PlacedException> {
  const used = waiversUsed(conn, runId);
  const inForce = waiversInForce(conn, runId).map(waiver => waiver.id);
  // A used id comes from a gate's evidence; one that is not a waiver id names no waiver.
  const known = new Set(
    [...inForce, ...used.rows]
      .filter(id => isIdOf('waiver', id))
      .map(id => parseId('waiver', id))
  );
  const ids = withinCap([...known], MAX_EXCEPTION_ROWS_READ);
  if (ids.rows.length === 0) return {rows: [], capped: used.capped};
  const read = withinCap(
    conn
      .select({
        id: waivers.id,
        gate: waivers.gate,
        scope: waivers.scope,
        reason: waivers.reason,
        by: waivers.by,
        state: waivers.state,
        seq: waivers.eventSeq,
      })
      .from(waivers)
      .where(inArray(waivers.id, ids.rows))
      .orderBy(asc(waivers.eventSeq))
      .limit(MAX_EXCEPTION_ROWS_READ + 1)
      .all(),
    MAX_EXCEPTION_ROWS_READ
  );
  const usedIds = new Set(used.rows);
  return {
    rows: read.rows.map(({seq, ...waiver}) => ({
      seq,
      entry: {type: 'waiver', ...waiver, used: usedIds.has(waiver.id)},
    })),
    capped: used.capped || ids.capped || read.capped,
  };
}

function breakGlassEntries(conn: Conn, runId: RunId): ExceptionsRead {
  const read = withinCap(
    conn
      .select({
        reason: breakGlass.reason,
        by: breakGlass.by,
        paths: breakGlass.paths,
        expiresAt: breakGlass.expiresAt,
        seq: breakGlass.eventSeq,
      })
      .from(breakGlass)
      .where(eq(breakGlass.runId, runId))
      .orderBy(asc(breakGlass.eventSeq))
      .limit(MAX_EXCEPTION_ROWS_READ + 1)
      .all(),
    MAX_EXCEPTION_ROWS_READ
  );
  const rows: PlacedException[] = [];
  const unread: UnreadRecord[] = [];
  for (const {seq, paths, ...row} of read.rows) {
    const parsed = breakGlassPaths(paths);
    if (parsed === null) {
      unread.push({seq, type: 'break-glass', what: 'a break-glass'});
    } else {
      rows.push({seq, entry: {type: 'break-glass', ...row, paths: parsed}});
    }
  }
  return {rows, unread, capped: read.capped};
}

/** A ledger record of the run's exceptions: what it gives, or why it cannot be read. */
type LedgerRecord =
  | {readonly entries: readonly PlacedException[]}
  | {readonly unread: UnreadRecord};

function ledgerRecord(
  seq: number,
  kind: string,
  payload: string,
  at: string
): LedgerRecord {
  const unread = (cause: unknown): LedgerRecord =>
    kind === REPINNED
      ? {unread: {seq, type: 'repin', what: 'a repin', cause}}
      : {unread: {seq, type: 'accepted', what: 'an accepted change', cause}};
  let stored: unknown;
  try {
    stored = parsePayload(payload);
  } catch (error) {
    return unread(error);
  }
  if (kind === REPINNED) {
    const repinned = repinnedSchema.safeParse(stored);
    if (!repinned.success) return unread(repinned.error);
    return {entries: [{seq, entry: {type: 'repin', by: repinned.data.by, at}}]};
  }
  const accepted = acceptedSchema.safeParse(stored);
  if (!accepted.success) return unread(accepted.error);
  return {
    entries: Object.keys(accepted.data.files).map(file => ({
      seq,
      entry: {type: 'accepted', path: file},
    })),
  };
}

/** The run's repins, and each file accepted under a break-glass, as the ledger has them. */
function ledgerEntries(conn: Conn, runId: RunId): ExceptionsRead {
  const read = withinCap(
    conn
      .select({
        seq: events.seq,
        kind: events.kind,
        payload: events.payload,
        at: events.createdAt,
      })
      .from(events)
      .where(
        and(eq(events.runId, runId), inArray(events.kind, [REPINNED, ACCEPTED]))
      )
      .orderBy(asc(events.seq))
      .limit(MAX_EXCEPTION_ROWS_READ + 1)
      .all(),
    MAX_EXCEPTION_ROWS_READ
  );
  const rows: PlacedException[] = [];
  const unread: UnreadRecord[] = [];
  for (const {seq, kind, payload, at} of read.rows) {
    const record = ledgerRecord(seq, kind, payload, at);
    if ('unread' in record) unread.push(record.unread);
    else rows.push(...record.entries);
  }
  return {rows, unread, capped: read.capped};
}

/** The run's exceptions as they can be read, and each record of them that cannot be, in the order they were made. */
function exceptionEntries(conn: Conn, runId: RunId): ExceptionsRead {
  const reads: ExceptionsRead[] = [
    {...waiverEntries(conn, runId), unread: []},
    breakGlassEntries(conn, runId),
    ledgerEntries(conn, runId),
  ];
  return {
    rows: reads.flatMap(read => read.rows),
    unread: reads
      .flatMap(read => read.unread)
      .toSorted((a, b) => a.seq - b.seq),
    capped: reads.some(read => read.capped),
  };
}

/** A basis as a stored result states it: a word at the top level of its evidence, whether kept whole or cut. */
const statedBasisSchema = z.object({basis: z.string().trim().min(1)});

/** The basis a gate result's stored evidence states, or null where it states none or is not JSON. */
function statedBasis(evidence: string): string | null {
  let stored: unknown;
  try {
    stored = JSON.parse(evidence);
  } catch {
    // Evidence cut for size by an earlier version is no longer JSON; its basis is taken from its gate.
    return null;
  }
  const parsed = statedBasisSchema.safeParse(stored);
  return parsed.success ? parsed.data.basis : null;
}

/** The loop a run follows, where the loop held here is still the one it started with. */
export function loopOfRun(
  loops: ReadonlyMap<string, Loop>,
  run: Pick<RunRow, 'loop' | 'loopHash'>
): Loop | undefined {
  const loop = loops.get(run.loop);
  return loop?.hash === run.loopHash ? loop : undefined;
}

/** The basis of a result that states none: its built-in gate's, and `files` for a custom gate or one the loop no longer has. */
function unstatedBasis(
  loop: Loop | undefined,
  phase: string,
  gate: string
): GateBasis {
  const judged = loop?.phases
    .find(each => each.id === phase)
    ?.gates.find(each => each.id === gate);
  return (judged === undefined ? null : builtInBasis(judged)) ?? UNSTATED_BASIS;
}

interface LatestGateResult {
  readonly phase: string;
  readonly seq: number;
  readonly entry: Extract<RunResidueEntry, {readonly type: 'gate'}>;
}

/** Each gate of each phase of the run as it was last judged, oldest first. */
function latestGateResults(
  conn: Conn,
  runId: RunId,
  loop: Loop | undefined
): CappedRead<LatestGateResult> {
  const ofRun = eq(gateResults.runId, runId);
  const latest = conn
    .select({id: max(gateResults.id)})
    .from(gateResults)
    .where(ofRun)
    .groupBy(gateResults.phase, gateResults.gate);
  const read = withinCap(
    conn
      .select({
        phase: gateResults.phase,
        gate: gateResults.gate,
        pass: gateResults.pass,
        enforced: gateResults.enforced,
        evidence: gateResults.evidence,
        seq: gateResults.eventSeq,
      })
      .from(gateResults)
      .where(and(ofRun, inArray(gateResults.id, latest)))
      .orderBy(asc(gateResults.id))
      .limit(MAX_GATE_RESULTS_READ + 1)
      .all(),
    MAX_GATE_RESULTS_READ
  );
  return {
    rows: read.rows.map(({phase, seq, evidence: kept, ...result}) => {
      const basis =
        statedBasis(kept) ?? unstatedBasis(loop, phase, result.gate);
      return {phase, seq, entry: {type: 'gate', ...result, basis}};
    }),
    capped: read.capped,
  };
}

/**
 * What the latest judging of a gate of a phase of this run stood on: the word
 * its result states, or, where it states none, its built-in gate's basis in
 * `loop`, and `files` for a custom gate or a gate that was not judged.
 */
export function latestGateBases(
  conn: Conn,
  runId: RunId,
  loop: Loop | undefined
): (phase: string, gate: string) => string {
  const bases = new Map<string, Map<string, string>>();
  for (const {phase, entry} of latestGateResults(conn, runId, loop).rows) {
    const ofPhase = bases.get(phase) ?? new Map<string, string>();
    ofPhase.set(entry.gate, entry.basis);
    bases.set(phase, ofPhase);
  }
  return (phase, gate) =>
    bases.get(phase)?.get(gate) ?? unstatedBasis(loop, phase, gate);
}

/** A basis as a report or an answer words it: any word a gate stated is shown as stated, on one line. */
export function basisShown(basis: string): string {
  return BASIS_WORDING.get(basis) ?? oneLine(basis);
}

function inRecordOrder<Entry>(placed: ReadonlyArray<Placed<Entry>>): Entry[] {
  return placed.toSorted((a, b) => a.seq - b.seq).map(({entry}) => entry);
}

/**
 * The run's residue: everything a run rested on that is not a check
 * confirming the work, in the order its records were made. Every waiver a
 * judging of the run would count now and every one a judging used, its
 * break-glasses and the changes accepted under them, its repins, and each gate
 * as last judged that passed on `reported`, `exit-code` or a word outside
 * `GATE_BASES`, or was not enforced. `loop`, the run's own, gives a result that states no basis its
 * built-in gate's. A person is shown it before approving, and a report lists
 * the exceptions in it. Where a record of the exceptions cannot be read, it
 * refuses with `E_STORE`, naming the first such record: a person does not
 * approve a run whose residue is not whole.
 */
export function runResidue(conn: Conn, runId: RunId, loop?: Loop): RunResidue {
  const exceptions = exceptionEntries(conn, runId);
  const [firstUnread] = exceptions.unread;
  if (firstUnread !== undefined) throw unreadable(firstUnread);
  const results = latestGateResults(conn, runId, loop);
  const gates = results.rows.filter(
    ({entry}) =>
      !entry.enforced || (entry.pass && !SEEN_BASES.includes(entry.basis))
  );
  const all = inRecordOrder<RunResidueEntry>([...exceptions.rows, ...gates]);
  return {
    entries: all.slice(0, MAX_RUN_RESIDUE_ENTRIES),
    total: all.length,
    ...(exceptions.capped || results.capped ? {atLeast: true} : {}),
  };
}

/** One entry in words, every stored value through `oneLine`. */
function entryText(entry: RunResidueEntry): string {
  switch (entry.type) {
    case 'waiver':
      return `${oneLine(entry.id)} on gate "${oneLine(entry.gate)}" (${entry.scope}), recorded by ${oneLine(entry.by)}, ${waiverStateLabel(entry.state)}, ${entry.used ? 'used' : 'not used'} by a judging: ${oneLine(entry.reason)}`;
    case 'break-glass':
      return `by ${oneLine(entry.by)}, paths ${entry.paths.map(oneLine).join(', ')}, expires ${oneLine(entry.expiresAt)}: ${oneLine(entry.reason)}`;
    case 'repin':
      return `by ${oneLine(entry.by)} at ${oneLine(entry.at)}`;
    case 'accepted':
      return oneLine(entry.path);
    case 'gate':
      return `"${oneLine(entry.gate)}" ${entry.pass ? 'passed' : 'failed'}${entry.enforced ? '' : ', not enforced'}, basis: ${basisShown(entry.basis)}`;
  }
}

/**
 * The run's waivers, break-glasses, repins and accepted changes, as a report
 * lists them. A record that cannot be read is listed as a line saying so, in
 * its place, so that rendering a report, and the judging after it, goes on.
 */
export function runExceptions(conn: Conn, runId: RunId): RunExceptions {
  const read = exceptionEntries(conn, runId);
  const all = inRecordOrder<RunExceptionLine>([
    ...read.rows.map(({seq, entry}) => ({
      seq,
      entry: {type: entry.type, text: entryText(entry)},
    })),
    ...read.unread.map(record => ({
      seq: record.seq,
      entry: {type: record.type, text: unreadText(record)},
    })),
  ]);
  const entries = all.slice(0, MAX_RUN_RESIDUE_ENTRIES);
  return {
    none: all.length === 0,
    entries,
    more: all.length - entries.length,
    atLeast: read.capped,
  };
}

/** A count as a line prints it: "at least" before it where a read stopped at its cap. */
function countShown(n: number, atLeast: boolean | undefined): string {
  return atLeast === true ? `at least ${n}` : String(n);
}

/** The run's residue as the lines a person is shown before approving. */
export function runResidueLines(residue: RunResidue): string[] {
  if (residue.total === 0) {
    return [
      'The run rested on no exceptions, and on no reported or exit-code-only passes.',
    ];
  }
  const more = residue.total - residue.entries.length;
  return [
    `What this run rested on (${countShown(residue.total, residue.atLeast)}):`,
    ...residue.entries.map(entry => `- ${entry.type}: ${entryText(entry)}`),
    ...(more > 0 ? [`… and ${countShown(more, residue.atLeast)} more.`] : []),
  ];
}

/** A run's residue as it is shown: read, or, where its records cannot be read, the error that says why. */
export type RunResidueShown =
  | {readonly residue: RunResidue; readonly lines: string[]}
  | {
      readonly residue: null;
      readonly lines: string[];
      readonly error: LilCaddieError;
    };

/**
 * Reads a run's residue with `read` and gives the lines to show where
 * `runResidueLines` would be shown. Where its records cannot be read
 * (`E_STORE`), the lines say so with the reason and what to do; any other
 * error is thrown.
 */
export function runResidueShown(read: () => RunResidue): RunResidueShown {
  try {
    const residue = read();
    return {residue, lines: runResidueLines(residue)};
  } catch (error) {
    if (!isLilCaddieError(error, 'E_STORE')) throw error;
    return {
      residue: null,
      lines: [
        // The message carries its hint on a line of its own; the hint is given once, below.
        `The run's residue could not be read: ${firstLine(error.message, error.message.length)}`,
        ...(error.hint === undefined ? [] : [error.hint]),
      ],
      error,
    };
  }
}

/** A run's residue as a page where a person approves is sent it. */
export interface ResidueSent {
  /** Its lines, or, where it could not be read, the reason and what to do. */
  readonly entries: readonly string[];
  /** False where its records could not be read: the run is then not approved. */
  readonly readable: boolean;
}

/** Reads a run's residue with `read`, as `runResidueShown` does, in the shape a page is sent. */
export function residueSent(read: () => RunResidue): ResidueSent {
  const shown = runResidueShown(read);
  return {entries: shown.lines, readable: shown.residue !== null};
}
