import * as fs from 'node:fs';
import * as path from 'node:path';
import {and, asc, desc, eq, gt} from 'drizzle-orm';
import {z} from 'zod';

import type {Sending, WaitingRecords} from '../forward/send.js';
import type {Notice} from '../project/notify.js';
import {
  LilCaddieError,
  NAME_PATTERN,
  PROJECT_DIR,
  agentEnvMarker,
  type LilCaddieErrorOptions,
  braceExpansions,
  canonicalJson,
  compileGlob,
  errorCode,
  hashFile,
  hasGlobSyntax,
  isInside,
  namedFew,
  nowIso,
  hashTextFile,
  oneLine,
  sha256,
  toPosix,
  walkFiles,
  whyUnread,
  type RunId,
} from '@lilcaddie/shared';
import {type ArtifactTemplate} from '../artifact/artifact.js';
import {
  MAX_GATE_TIMEOUT_MS,
  type Loop,
  type Phase,
} from '../loop/definition.js';
import {
  type FileHashes,
  type GateRegistry,
  type GateResult,
  type KeyedMemory,
} from '../loop/gates.js';
import {
  agreementOnRunner,
  commandRunner,
  definitionsAgreedOnRunner,
} from '../loop/remote_exec.js';
import {type GateDecision, type Policy} from '../loop/policy.js';
import type {DecisionRuns} from '../memory/decay.js';
import {TRUST_HINT} from '../project/trust.js';
import {recallByKeyPrefix} from '../memory/memory.js';
import {COMMIT_NAME} from '../orchestrator/git_copy.js';
import {type WorktreeState} from '../orchestrator/worktree.js';
import type {Approver, Signer} from './signing.js';
import {type Orchestrator, type RouteTrace} from '../orchestrator/routes.js';
import {
  appendEvent,
  latestEventWhere,
  parsePayload,
  queryEvents,
  type EventKind,
  type EventPayload,
  type LedgerEvent,
} from '../store/ledger.js';
import {
  EVIDENCE_METHODS,
  LIVE_STATUSES,
  REVERSIBILITY,
  cursors,
  decisions,
  events,
  gateResults,
  outputs,
  runs,
  type CursorRow,
  type DecisionRow,
  type RunRow,
  type RunStatus,
} from '../store/schema.js';
import {type Conn, type Store, type Tx} from '../store/store.js';
import type {PersonRequest} from './person_requests.js';
import type {EarlierFindings} from './review_findings.js';
import type {Turn} from './roles.js';

const MAX_GATE_MEMORIES = 50;

export type {Turn};

export interface EngineContext {
  readonly store: Store;
  readonly root: string;
  readonly loops: ReadonlyMap<string, Loop>;
  readonly gates: GateRegistry;
  readonly policy: Policy;
  readonly actor: string;
  readonly orchestrator: Orchestrator | null;
  readonly artifactTemplates: ReadonlyMap<string, ArtifactTemplate>;
  readonly invariants: Invariants;
  readonly signer: () => Signer | null;
  readonly approvers: readonly Approver[];
  readonly gateFiles: () => Readonly<Record<string, string>>;
  /** The digest of the definitions the loops, gates and settings were loaded from. */
  readonly definitions: () => string;
  readonly untrusted: () => string | null;
  /** Why the project's own commands may not be run, even where nothing is defined. */
  readonly unagreed: () => string | null;
  readonly notify: (notice: Notice) => Promise<boolean>;
  /** Why a person has not agreed to the files, or null where they have. Asked before sending, even where `untrusted` is not. */
  readonly trustProblem: () => string | null;
  /** Sends the records that wait for the Clubhouse server, for at most `limitMs` where it is given. */
  readonly sendRecords: (
    ctx: EngineContext,
    limitMs?: number
  ) => Promise<Sending>;
  readonly maxClaimed: number;
  readonly decisionRuns: DecisionRuns;
}

export function projectDirectory(ctx: EngineContext): string {
  return path.join(ctx.root, PROJECT_DIR);
}

/** The folder this checkout's store is in, where its own key is kept beside it. Refused for a store with no file on disk, which has no such folder. */
export function stateDirectory(ctx: EngineContext): string {
  const {file} = ctx.store;
  if (!fs.existsSync(file)) {
    throw new LilCaddieError(
      'This store is not a file on disk, so there is no folder to keep a checkout’s key in.',
      {
        code: 'E_STORE',
        hint: 'Open the project from its folder, so that its store is the file in its state folder, and run this again. Nothing was written.',
      }
    );
  }
  return path.dirname(file);
}

function refuseUntrusted(problem: string): never {
  throw new LilCaddieError(`Nothing was run. ${problem}`, {
    code: 'E_UNTRUSTED',
    hint: `${TRUST_HINT} If you are an agent, say so and end your turn; do not look for another way to run them.`,
  });
}

/**
 * Refuses to use the definitions before a person has agreed to them as they
 * were loaded. Where a runner on another machine runs the commands, the
 * agreement is there, so it is asked as well.
 */
export function assertTrusted(ctx: EngineContext): void {
  const runner = commandRunner();
  const problem =
    ctx.untrusted() ??
    (runner === undefined
      ? null
      : definitionsAgreedOnRunner(runner, ctx.definitions()));
  if (problem !== null) refuseUntrusted(problem);
}

/**
 * Refuses to run the project's own commands before a person has agreed to it,
 * whether or not anything is defined. Where a runner on another machine runs
 * them, the agreement is there, so it is asked.
 */
export async function assertAgreed(ctx: EngineContext): Promise<void> {
  const runner = commandRunner();
  if (runner === undefined) assertTrusted(ctx);
  const problem =
    runner === undefined ? ctx.unagreed() : await agreementOnRunner(runner);
  if (problem !== null) refuseUntrusted(problem);
}

export interface Invariants {
  readonly protect: readonly string[];
}

export const NO_INVARIANTS: Invariants = {protect: []};

export const MAIN_CURSOR = 'main';

export const MAX_SUMMARY_CHARS = 4_000;
export const MAX_EVIDENCE_DATA_CHARS = 64_000;
export const MAX_MESSAGE_CHARS = 8_000;
export {MAX_GATE_EVIDENCE_CHARS} from '../loop/definition.js';
export const MAX_OBSERVED_OUTPUT_LINES = 60;
export const MAX_SNAPSHOT_FILES = 5_000;
export const MAX_DECISION_MEMORY_CHARS = 1_900;

export const RUN_STATUS_EVENT: Readonly<Record<RunStatus, EventKind>> = {
  active: 'run.active',
  paused: 'run.paused',
  escalated: 'run.escalated',
  completed: 'run.completed',
  failed: 'run.failed',
  aborted: 'run.aborted',
};

export const evidenceInputSchema = z.strictObject({
  kind: z
    .string()
    .regex(NAME_PATTERN, 'must be lowercase-dashed, e.g. "reproduction"'),
  summary: z.string().trim().min(1, 'say what you observed'),
  data: z.string().optional(),
  method: z
    .enum(EVIDENCE_METHODS, {
      error: `must be one of: ${EVIDENCE_METHODS.join(', ')}`,
    })
    .optional(),
});
export type EvidenceInput = z.input<typeof evidenceInputSchema>;

export const decisionInputSchema = z.strictObject({
  question: z.string().trim().min(1),
  chosen: z.string().trim().min(1),
  options: z.array(z.string()).default([]),
  rationale: z.string().trim().min(1, 'say why, in a sentence'),
  reversibility: z.enum(REVERSIBILITY),
  confidence: z.number().min(0).max(1),
});
export type DecisionInput = Omit<
  z.input<typeof decisionInputSchema>,
  'options'
> & {readonly options?: readonly string[] | undefined};

const worktreeStateSchema = z.object({
  head: z.string().nullable(),
  dirty: z.record(z.string(), z.string()),
});

export const phaseEntryPayloadSchema = z.object({
  snapshots: z.record(z.string(), z.record(z.string(), z.string())),
  tree: worktreeStateSchema.nullable().optional(),
});

const runStartPayloadSchema = z.object({
  tree: worktreeStateSchema.nullable().optional(),
});

export interface PhaseSnapshot {
  readonly snapshots: Readonly<Record<string, FileHashes>>;
  readonly tree?: WorktreeState | null;
}

export const observeInputSchema = z.strictObject({
  kind: z
    .string()
    .regex(NAME_PATTERN, 'must be lowercase-dashed, e.g. "test-run"'),
  command: z.string().trim().min(1, 'say which command to run'),
  cwd: z.string().min(1).optional(),
  timeoutMs: z.number().int().positive().max(MAX_GATE_TIMEOUT_MS).optional(),
});
export type ObserveInput = z.input<typeof observeInputSchema>;

export const MAX_BREAK_GLASS_MINUTES = 24 * 60;
export const DEFAULT_BREAK_GLASS_MINUTES = 60;

export const breakGlassInputSchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .min(20, 'say why, in a sentence: it is what a reviewer will read'),
  paths: z.array(z.string().min(1)).min(1).optional(),
  minutes: z
    .number()
    .int()
    .min(1)
    .max(MAX_BREAK_GLASS_MINUTES)
    .default(DEFAULT_BREAK_GLASS_MINUTES),
  by: z.string().trim().min(1).optional(),
});
export type BreakGlassInput = z.input<typeof breakGlassInputSchema>;

export const pinsSchema = z.object({
  policy: z.string(),
  gates: z.string().nullable(),
  artifacts: z.string().nullable().optional(),
  /** Each meaning file's path with the hash of its content, `MEANING_ABSENT` or `MEANING_NOT_A_FILE`. Not there when the loop names none. */
  meaning: z.record(z.string(), z.string()).optional(),
});
export type Pins = z.infer<typeof pinsSchema>;

/** What is recorded for a meaning file named by its path that is not there, so that its appearing later differs. */
const MEANING_ABSENT = 'absent';
/** What is recorded where a meaning pattern with no wildcard names a folder, or anything else with no content of its own to hash. */
export const MEANING_NOT_A_FILE = 'not a file';
/** The most meaning files a run can be held to: each is read whenever its pins are compared. */
const MAX_MEANING_FILES = 500;
const MAX_DRIFTED_MEANING_FILES = 10;

export interface EngineOptions {
  readonly store: Store;
  readonly root: string;
  readonly loops: ReadonlyMap<string, Loop>;
  readonly gates?: GateRegistry | undefined;
  readonly policy?: Policy | undefined;
  readonly actor?: string | undefined;
  readonly orchestrator?: Orchestrator | undefined;
  readonly artifacts?: ReadonlyMap<string, ArtifactTemplate> | undefined;
  readonly invariants?: Invariants | undefined;
  readonly signer?: (() => Signer | null) | undefined;
  readonly approvers?: readonly Approver[] | undefined;
  readonly gateFiles?: (() => Readonly<Record<string, string>>) | undefined;
  /** The digest of the definitions the project was loaded from: that of none where it is left out. */
  readonly definitions?: (() => string) | undefined;
  readonly untrusted?: (() => string | null) | undefined;
  readonly unagreed?: (() => string | null) | undefined;
  readonly notify?: ((notice: Notice) => Promise<boolean>) | undefined;
  readonly trustProblem?: EngineContext['trustProblem'] | undefined;
  readonly sendRecords?: EngineContext['sendRecords'] | undefined;
  readonly maxClaimed?: number | undefined;
  readonly decisionRuns?: DecisionRuns | undefined;
}

export interface ArtifactCheck {
  readonly name: string;
  readonly path: string;
  readonly runId: RunId | null;
  readonly onDisk: 'match' | 'modified' | 'missing';
  readonly reproducible: boolean | null;
  readonly ok: boolean;
}

export interface RouteResult {
  readonly action: 'none' | 'stay' | 'start' | 'done' | 'halt';
  readonly to: string | null;
  readonly route: string | null;
  readonly reason: string;
  readonly traces: readonly RouteTrace[];
  readonly run: RunRow | null;
  readonly cursor: CursorRow;
  readonly dryRun: boolean;
  /** What went wrong once the run was started, which stands whatever it was. */
  readonly warnings?: readonly string[];
}

export interface RoutedStart {
  readonly routeId: string;
  readonly reason: string;
  readonly fingerprint: string;
  readonly traces: readonly RouteTrace[];
  readonly expectVersion: number;
}

/** What people wrote of a ticket, as it was read for a run. */
export const ticketWordsSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
});
export type TicketWords = Readonly<z.infer<typeof ticketWordsSchema>>;

export interface StartRunOptions {
  readonly goal?: string | undefined;
  /** The key of the ticket the run is work on, in the form `ticketKeyIn` gives. */
  readonly ticket?: string | undefined;
  /** The words of that ticket, where they were read. */
  readonly ticketWords?: TicketWords | undefined;
  readonly harness?: string | undefined;
  readonly force?: boolean | undefined;
  readonly cursorId?: string | undefined;
}

export const MAX_CHOICE_CHARS = 2_000;

export interface HumanAction {
  readonly note?: string | undefined;
  readonly by?: string | undefined;
  readonly chosen?: string | undefined;
  /**
   * The ids of the held decisions the person was shown with the run. Given,
   * approving the run refuses if it holds any other: those would be approved
   * unread. Left out, every held decision is approved with the run.
   */
  readonly decisions?: readonly string[] | undefined;
}

export type AdvanceResult =
  | {
      readonly outcome:
        'advanced' | 'completed' | 'retry' | 'goto' | 'escalated' | 'failed';
      readonly run: RunRow;
      readonly from: string;
      readonly decision: GateDecision;
      readonly results: readonly GateResult[];
      /** What went wrong after the outcome was recorded, which did not change it. */
      readonly warnings?: readonly string[] | undefined;
    }
  | {
      readonly outcome: 'not-active';
      readonly run: RunRow;
    }
  | {
      readonly outcome: 'concurrent';
      readonly run: RunRow;
      /** Why nothing was recorded: another process moved the run, or the files changed under the gates. */
      readonly reason: string;
    };

/** A judgment that would have counted a failure, kept from the run: its results are recorded, and nothing moved or was spent. */
export interface HeldAdvance {
  readonly outcome: 'held';
  readonly run: RunRow;
  readonly results: readonly GateResult[];
}

/** What a `checkout.prepared` event says, as written by preparing a checkout and read back by the status. */
export const checkoutPreparedSchema = z.strictObject({
  ready: z.boolean(),
  commands: z.array(
    z.strictObject({
      command: z.string(),
      code: z.number().int(),
      seconds: z.number().int().min(0),
    })
  ),
  copied: z.array(z.string()),
  notCopied: z.array(
    z.strictObject({
      path: z.string(),
      why: z.enum([
        'missing',
        'folder',
        'link',
        'tracked',
        'too-large',
        'failed',
      ]),
    })
  ),
  failed: z
    .strictObject({command: z.string(), code: z.number().int()})
    .nullable(),
  timedOut: z.boolean(),
});
export type CheckoutPrepared = Readonly<z.infer<typeof checkoutPreparedSchema>>;

/** The failed command of a checkout whose preparation did not finish. */
export type NotReady = Readonly<
  NonNullable<CheckoutPrepared['failed']> & Pick<CheckoutPrepared, 'timedOut'>
>;

const commitNameSchema = z.string().regex(COMMIT_NAME);

/** What a `gates.evaluated` event says of the working tree it judged; each is null where git could not say. */
export const judgedTreeSchema = z.object({
  head: commitNameSchema.nullable(),
  dirty: z.boolean().nullable(),
});
export type JudgedTree = Readonly<z.infer<typeof judgedTreeSchema>>;

const LEDGER_HASH = /^[0-9a-f]{64}$/;
const MAX_ADDRESS_CHARS = 2_000;

/** An address on the web as lilcaddie keeps one: `https`, and no longer than a page's address is. */
export const httpsAddressSchema = z
  .string()
  .startsWith('https://')
  .max(MAX_ADDRESS_CHARS);

/** What a `pr.commented` event says: the comment that was posted, and what it quoted. */
export const prCommentedSchema = z.strictObject({
  pullRequest: z.number().int().positive(),
  url: httpsAddressSchema,
  commentId: z.number().int().positive(),
  replaced: z.boolean(),
  judgedCommit: commitNameSchema.nullable(),
  headCommit: commitNameSchema,
  ledgerHead: z.string().regex(LEDGER_HASH),
});
export type PrCommented = Readonly<z.infer<typeof prCommentedSchema>>;

export interface RunStatusView {
  readonly cursor: CursorRow;
  readonly run: RunRow | null;
  /** The key of the ticket the run names; null when it names none, or there is no run. */
  readonly ticket: string | null;
  /** The words of that ticket as they were read when the run started; null where they were not. */
  readonly ticketWords: TicketWords | null;
  readonly loop: Loop | null;
  readonly phase: Phase | null;
  readonly lastResults: readonly LastResult[];
  /** The findings earlier reviews of the current phase kept, which this visit's review must answer. */
  readonly earlierFindings: EarlierFindings;
  readonly drift: string | null;
  /** Set while this checkout's last preparation failed and no run has started since. */
  readonly notReady: NotReady | null;
  readonly invariants: {
    readonly protect: readonly string[];
    readonly excused: readonly string[];
  };
  readonly outputs: Readonly<Record<string, unknown>>;
  readonly pendingDecisions: readonly DecisionRow[];
  /** The names of the enrolled phones that answer on the website's page. */
  readonly phones: readonly string[];
  readonly maxAttempts: number;
  /** Gate evaluations since the run started or was last approved: what counts against `maxIterations`. */
  readonly evaluations: number;
  readonly maxIterations: number;
  readonly turn: Turn | null;
  readonly waitingRecords: WaitingRecords;
  /** What waits for a person besides this run and its decisions, the drafted lessons left out. */
  readonly personRequests: readonly PersonRequest[];
}

export interface LastResult {
  readonly gate: string;
  readonly pass: boolean;
  readonly evaluated: boolean;
  readonly enforced: boolean;
  readonly message: string;
}

export function isLive(status: RunStatus): boolean {
  return LIVE_STATUSES.includes(status);
}

export const ROUTE_GATE_PHASE: Phase = {
  id: 'route',
  title: 'route',
  instructions: '',
  gates: [],
  protect: [],
  artifacts: [],
  outputs: {},
};

export function fileMatches(
  root: string,
  relative: string,
  hash: string
): boolean {
  const absolute = path.resolve(root, relative);
  if (!isInside(root, absolute)) return false;
  return hashTextFile(absolute) === hash;
}

export const OUTCOME_OF = {
  advance: 'advanced',
  complete: 'completed',
  retry: 'retry',
  goto: 'goto',
  escalate: 'escalated',
  abort: 'failed',
} as const satisfies Record<GateDecision['action'], string>;

export function assertHuman(action: string): void {
  const marker = agentEnvMarker();
  if (marker !== undefined) {
    throw new LilCaddieError(
      `Refusing to ${action} from inside an agent process (${marker} is set).`,
      {
        code: 'E_HUMAN_ONLY',
        hint: 'Approvals come from a human, in their own terminal. Summarize what needs approval and end your turn.',
      }
    );
  }
}

const AGENT_ACTORS = ['mcp:', 'hook:', 'harness:'] as const;

export function isAgentActor(actor: string): boolean {
  return AGENT_ACTORS.some(prefix => actor.startsWith(prefix));
}

/**
 * The failure of this checkout's last preparation, while no run has started
 * after it. A record that cannot be read says nothing.
 */
export function notReadyHere(ctx: EngineContext): NotReady | null {
  const last = ctx.store.db
    .select({seq: events.seq, payload: events.payload})
    .from(events)
    .where(eq(events.kind, 'checkout.prepared'))
    .orderBy(desc(events.seq))
    .limit(1)
    .get();
  if (last === undefined) return null;
  const parsed = checkoutPreparedSchema.safeParse(parsePayload(last.payload));
  if (!parsed.success || parsed.data.ready || parsed.data.failed === null) {
    return null;
  }
  const startedSince = ctx.store.db
    .select({seq: events.seq})
    .from(events)
    .where(and(eq(events.kind, 'run.started'), gt(events.seq, last.seq)))
    .limit(1)
    .get();
  if (startedSince !== undefined) return null;
  return {
    command: parsed.data.failed.command,
    code: parsed.data.failed.code,
    timedOut: parsed.data.timedOut,
  };
}

/**
 * Refuses an agent a run in a checkout whose preparation failed. A run
 * started there ends "not ready", so starting one is how the person says the
 * checkout is put right.
 */
export function assertReadyOrHuman(ctx: EngineContext): void {
  const notReady = notReadyHere(ctx);
  if (notReady === null) return;
  if (agentEnvMarker() === undefined && !isAgentActor(ctx.actor)) return;
  const {command, code, timedOut} = notReady;
  throw new LilCaddieError(
    `No run was started: this checkout is not ready. \`${command}\` ${timedOut ? 'timed out' : `failed with exit code ${code}`} when it was prepared.`,
    {
      code: 'E_HUMAN_ONLY',
      hint: 'Stop and tell the person: preparing this checkout failed, and only they start a run in it, once it is put right.',
    }
  );
}

export function parseInput<S extends z.ZodType>(
  schema: S,
  input: unknown,
  what: string
): z.output<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new LilCaddieError(
      `Invalid ${what}:\n${z.prettifyError(parsed.error)}`,
      {code: 'E_INVALID_INPUT', hint: 'Fix the fields listed above and retry.'}
    );
  }
  return parsed.data;
}

export function emit(
  ctx: EngineContext,
  tx: Tx,
  kind: EventKind,
  payload: EventPayload,
  runId: RunId | null = null
): LedgerEvent {
  return appendEvent(tx, {runId, kind, actor: ctx.actor, payload});
}

export function findRun(conn: Conn, id: RunId): RunRow | undefined {
  return conn.select().from(runs).where(eq(runs.id, id)).get();
}

/** What a run's first `run.started` recorded, for the caller to parse; null where the record holds no start of it. */
export function runStartPayload(conn: Conn, runId: RunId): unknown {
  const [started] = queryEvents(conn, {
    runId,
    kind: 'run.started',
    limit: 1,
  }).events;
  return started === undefined ? null : started.payload;
}

export function findCursor(conn: Conn, id: string): CursorRow | undefined {
  return conn.select().from(cursors).where(eq(cursors.id, id)).get();
}

export function requireCursor(conn: Conn, id: string): CursorRow {
  const cursor = findCursor(conn, id);
  if (cursor === undefined) {
    throw new LilCaddieError(`Cursor "${id}" does not exist.`, {
      code: 'E_INVARIANT',
    });
  }
  return cursor;
}

export function noSuchRun(id: RunId): LilCaddieError {
  return new LilCaddieError(`No run "${id}".`, {
    code: 'E_NOT_FOUND',
    hint: 'Name a run this checkout holds by its whole id: `lilcaddie status` shows the current one, and `lilcaddie report` lists those of the last day.',
  });
}

export function getRun(ctx: EngineContext, id: RunId): RunRow {
  const run = findRun(ctx.store.db, id);
  if (run === undefined) throw noSuchRun(id);
  return run;
}

export function currentRun(
  ctx: EngineContext,
  cursorId = MAIN_CURSOR
): RunRow | null {
  const cursor = readCursor(ctx, cursorId);
  if (cursor.runId === null) return null;
  return findRun(ctx.store.db, cursor.runId) ?? null;
}

export function resolveRun(
  ctx: EngineContext,
  runId: RunId | undefined
): RunRow {
  if (runId !== undefined) return getRun(ctx, runId);
  const run = currentRun(ctx);
  if (run === null) {
    throw new LilCaddieError('There is no current run.', {
      code: 'E_NOT_FOUND',
      hint: 'Start one first.',
    });
  }
  return run;
}

export function requireActive(
  ctx: EngineContext,
  runId: RunId | undefined
): RunRow {
  const run = resolveRun(ctx, runId);
  if (run.status !== 'active') {
    throw new LilCaddieError(`Run ${run.id} is ${run.status}, not active.`, {
      code: 'E_NOT_ACTIVE',
      hint:
        run.status === 'escalated'
          ? 'It is waiting for a human to approve or abort it. End your turn.'
          : run.status === 'paused'
            ? 'It must be resumed first.'
            : 'Start a new run.',
    });
  }
  return run;
}

export function requireLoop(ctx: EngineContext, name: string): Loop {
  const loop = ctx.loops.get(name);
  if (loop === undefined) {
    const known = [...ctx.loops.keys()].sort().join(', ');
    throw new LilCaddieError(`Unknown loop "${name}".`, {
      code: 'E_NOT_FOUND',
      hint: known
        ? `Known loops: ${known}.`
        : 'No loops are defined. Add one under .lilcaddie/loops/.',
    });
  }
  return loop;
}

export function positionOf(
  ctx: EngineContext,
  run: RunRow
): {loop: Loop; phase: Phase} {
  const loop = requireLoop(ctx, run.loop);
  if (loop.hash !== run.loopHash) {
    throw new LilCaddieError(
      `Loop "${loop.name}" changed while run ${run.id} was in progress (started with ${run.loopHash}, now ${loop.hash}).`,
      {
        code: 'E_DRIFT',
        hint: 'Restore the loop definition the run started with, or abort the run and start a new one.',
      }
    );
  }
  const drift = driftOf(ctx, run, loop);
  if (drift !== null) {
    throw new LilCaddieError(drift.message, {
      code: 'E_DRIFT',
      hint: drift.hint,
    });
  }
  return {loop, phase: phaseAt(loop, run.phaseIndex)};
}

const CHANGED_HINT =
  "Put it back as it was when the run started. If the change is meant, that is a person's decision: they accept it for this run with `lilcaddie repin`, or abort the run and start a new one.";
// A repin reads the meaning files too, so it cannot accept a list it cannot read; nor can the loop change while the run lasts.
const MEANING_UNREAD_HINT =
  'Put the meaning files back so that they can be read as when the run started: make the file readable, put back as a folder one that was made a link out of the repository, or take out the files added since. If that cannot be done, a person aborts the run with `lilcaddie abort` and starts a new one.';

function usesCustomGates(loop: Loop): boolean {
  return loop.phases.some(phase =>
    phase.gates.some(gate => gate.type === 'custom')
  );
}

/**
 * Refuses where the meaning files cannot be read as pins: too many, one
 * unreadable, a folder a wildcard is walked from that cannot be read, or one
 * in a folder leading outside the repository. A repin's
 * refusal asks for the files to be put back, since the loop of a run under
 * way cannot change.
 */
export function currentPins(
  ctx: EngineContext,
  loop: Loop,
  options: {readonly forRepin?: boolean} = {}
): Pins {
  const {pins, meaningUnread} = readPins(ctx, loop);
  if (meaningUnread !== null) {
    throw new LilCaddieError(
      meaningUnread.reason,
      options.forRepin === true
        ? {...meaningUnread.refusal, hint: MEANING_UNREAD_HINT}
        : meaningUnread.refusal
    );
  }
  return pins;
}

/** Why the meaning files cannot be read as pins, and the code, hint and cause of the refusal that says so before a run starts. */
interface MeaningUnread {
  readonly kind: 'unread';
  readonly reason: string;
  readonly refusal: LilCaddieErrorOptions;
}

const meaningUnread = (
  reason: string,
  refusal: LilCaddieErrorOptions
): MeaningUnread => ({kind: 'unread', reason, refusal});

/** The hash of each meaning file, by its path. */
interface MeaningRead {
  readonly kind: 'read';
  readonly hashes: Record<string, string>;
}

/** The pins as they stand, and the refusal that stands in for the meaning files where they cannot be read. */
function readPins(
  ctx: EngineContext,
  loop: Loop
): {readonly pins: Pins; readonly meaningUnread: MeaningUnread | null} {
  const short = (value: unknown): string =>
    sha256(canonicalJson(value)).slice(0, 16);
  const {maxTokens, ...unbudgeted} = ctx.policy;
  const meaning = meaningHashes(ctx, loop);
  return {
    pins: {
      policy: short({
        policy: maxTokens === 0 ? unbudgeted : ctx.policy,
        invariants: ctx.invariants,
        ...(ctx.approvers.length === 0 ? {} : {approvers: ctx.approvers}),
      }),
      gates: usesCustomGates(loop) ? short(ctx.gateFiles()) : null,
      artifacts: renderedTemplates(ctx, loop),
      ...(meaning?.kind === 'read' ? {meaning: meaning.hashes} : {}),
    },
    meaningUnread: meaning?.kind === 'unread' ? meaning : null,
  };
}

/**
 * Every file the loop's meaning patterns name is counted before any is read.
 * Too many, one or the folder a wildcard is walked from that cannot be
 * read, or one named in a folder that leads outside the repository is
 * returned as the refusal rather than thrown, so that a run already under
 * way reports it as drift.
 */
function meaningHashes(
  ctx: EngineContext,
  loop: Loop
): MeaningRead | MeaningUnread | null {
  if (loop.meaning.length === 0) return null;
  const wildcards = loop.meaning.filter(hasGlobSyntax);
  const named = loop.meaning
    .filter(pattern => !hasGlobSyntax(pattern))
    .map(pattern => toPosix(pattern).replace(/^\.\//, ''));
  const matched = matchedMeaningFiles(ctx.root, loop, wildcards);
  if (!Array.isArray(matched)) return matched;
  // A named file is read where it is, not found by the walk, so a file under a folder the walk passes over is held too.
  const files = new Set([...matched, ...named]);
  if (files.size > MAX_MEANING_FILES) {
    return meaningUnread(
      `The meaning patterns of loop "${loop.name}" name ${files.size} files; a run can be held to at most ${MAX_MEANING_FILES}.`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'Narrow `meaning` in the loop file to the files that decide what its gates mean, such as "package.json" or a test configuration.',
      }
    );
  }
  for (const file of named) {
    const folder = path.dirname(path.resolve(ctx.root, file));
    if (folder !== path.resolve(ctx.root) && !isInside(ctx.root, folder)) {
      return meaningUnread(
        `The meaning file "${oneLine(file)}" of loop "${loop.name}" lies in a folder that leads outside the repository.`,
        {
          code: 'E_INVALID_DEFINITION',
          hint: 'Name in `meaning` a file inside the repository, not one reached through a linked folder.',
        }
      );
    }
  }
  const hashes: Record<string, string> = {};
  for (const file of files) {
    const hash = meaningFileHash(ctx.root, file);
    if (typeof hash !== 'string') return hash;
    hashes[file] = hash;
  }
  return {kind: 'read', hashes};
}

/**
 * The files the wildcard meaning patterns match. Each pattern is walked only
 * from its literal start, so one under a folder lists no other, and only as
 * many folders deep as it has parts below that start, unless it holds `**`;
 * the walk passes over what it passes over from the root.
 */
function matchedMeaningFiles(
  root: string,
  loop: Loop,
  wildcards: readonly string[]
): string[] | MeaningUnread {
  const walks = wildcards.flatMap(literalStarts);
  const outermost = [
    ...new Set(
      walks
        .map(walk => walk.start)
        .filter(
          start =>
            !walks.some(
              ({start: other}) =>
                other !== start &&
                (other === '' || start.startsWith(`${other}/`))
            )
        )
    ),
  ];
  const files: string[] = [];
  for (const start of outermost) {
    const found = filesUnder(root, loop, start, depthUnder(start, walks));
    if (!Array.isArray(found)) return found;
    files.push(...found);
  }
  const matchers = wildcards.map(pattern => compileGlob(pattern));
  return files
    .filter(file => matchers.some(matcher => matcher.test(file)))
    .sort();
}

/** Where one `{a,b}` expansion of a wildcard is walked from, and how many folders below it the walk enters: none set where it holds `**`. */
interface MeaningWalk {
  readonly start: string;
  readonly maxDepth: number | undefined;
}

/** The folders every file a wildcard can match lies under, one for each of its `{a,b}` expansions: the parts before the first that holds glob syntax, less the file's own; the folder parts after them are how deep it is walked. */
function literalStarts(pattern: string): MeaningWalk[] {
  return braceExpansions(toPosix(pattern)).map(expansion => {
    const folders = expansion
      .split('/')
      .filter(part => part !== '.' && part !== '')
      .slice(0, -1);
    const wild = folders.findIndex(hasGlobSyntax);
    const literal = wild === -1 ? folders : folders.slice(0, wild);
    return {
      start: literal.join('/'),
      maxDepth: expansion.includes('**')
        ? undefined
        : folders.length - literal.length,
    };
  });
}

/** The deepest walk below `start` that any of `walks` lying at or under it needs; none where one has no limit. */
function depthUnder(
  start: string,
  walks: readonly MeaningWalk[]
): number | undefined {
  const levels = (folder: string): number =>
    folder === '' ? 0 : folder.split('/').length;
  let deepest = 0;
  for (const walk of walks) {
    const under =
      walk.start === start ||
      start === '' ||
      walk.start.startsWith(`${start}/`);
    if (!under) continue;
    if (walk.maxDepth === undefined) return undefined;
    deepest = Math.max(
      deepest,
      walk.maxDepth + levels(walk.start) - levels(start)
    );
  }
  return deepest;
}

/** The files under `start`, by their path from the root, where the walk from the root would reach it, entering at most `maxDepth` folders below it. */
function filesUnder(
  root: string,
  loop: Loop,
  start: string,
  maxDepth: number | undefined
): string[] | MeaningUnread {
  if (start === '') return walkFiles(root, {links: true, maxDepth});
  const full = path.join(root, start);
  try {
    if (!fs.statSync(full).isDirectory()) return [];
    // The walk never follows a link, nor reads a folder by a name cased otherwise than it is.
    const real = path.relative(
      fs.realpathSync.native(root),
      fs.realpathSync.native(full)
    );
    if (toPosix(real) !== start) return [];
  } catch (error) {
    const code = errorCode(error);
    if (code === 'ENOENT' || code === 'ENOTDIR') return [];
    return meaningUnread(
      `The folder "${oneLine(start)}" that the meaning patterns of loop "${loop.name}" are read from cannot be read: ${whyUnread(error)}.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Make the folder readable, or take the patterns under it out of `meaning` in the loop file.',
        cause: error,
      }
    );
  }
  const parts = start.split('/');
  // Another checkout kept inside this one is not this repository's files, as the walk has it.
  const inCheckout = parts.some((_, index) =>
    fs.existsSync(path.join(root, ...parts.slice(0, index + 1), '.git'))
  );
  if (inCheckout) return [];
  return walkFiles(full, {links: true, maxDepth}).map(
    file => `${start}/${file}`
  );
}

function meaningFileHash(root: string, file: string): string | MeaningUnread {
  const full = path.join(root, file);
  try {
    const stats = fs.lstatSync(full);
    if (!stats.isSymbolicLink() && !stats.isFile()) return MEANING_NOT_A_FILE;
    return hashFile(full);
  } catch (error) {
    const code = errorCode(error);
    if (code === 'ENOENT' || code === 'ENOTDIR') return MEANING_ABSENT;
    return meaningUnread(
      `The meaning file "${oneLine(file)}" cannot be read: ${whyUnread(error)}.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Make the file readable, or take it out of `meaning` in the loop file.',
        cause: error,
      }
    );
  }
}

/** The meaning files that are not as recorded. A run whose pins hold no meaning files has none. */
function driftedMeaningFiles(recorded: Pins, now: Pins): string[] {
  if (recorded.meaning === undefined) return [];
  const was = new Map(Object.entries(recorded.meaning));
  const is = new Map(Object.entries(now.meaning ?? {}));
  return [...new Set([...was.keys(), ...is.keys()])]
    .filter(file => was.get(file) !== is.get(file))
    .sort();
}

function namedMeaningFiles(files: readonly string[]): string {
  if (files.length === 0) return '';
  const named = namedFew(files.map(oneLine), MAX_DRIFTED_MEANING_FILES);
  return `${files.length === 1 ? 'the meaning file' : 'the meaning files'} ${named}`;
}

function renderedTemplates(ctx: EngineContext, loop: Loop): string | null {
  const names = [
    ...new Set(
      loop.phases.flatMap(phase => [
        ...phase.artifacts,
        ...(phase.reviewer === undefined ? [] : [phase.reviewer.template]),
      ])
    ),
  ];
  if (names.length === 0) return null;
  return sha256(
    canonicalJson(
      names
        .sort()
        .map(name => [name, ctx.artifactTemplates.get(name)?.sha256 ?? null])
    )
  ).slice(0, 16);
}

export function recordedPins(run: RunRow): Pins | null {
  if (run.pins === null) return null;
  const parsed = pinsSchema.safeParse(JSON.parse(run.pins) as unknown);
  return parsed.success ? parsed.data : null;
}

export function pinDrift(
  ctx: EngineContext,
  run: RunRow,
  loop: Loop
): string | null {
  return driftOf(ctx, run, loop)?.message ?? null;
}

/** What changed of what judges the run, and what a person can do about it; `null` where nothing did. */
function driftOf(
  ctx: EngineContext,
  run: RunRow,
  loop: Loop
): {readonly message: string; readonly hint: string} | null {
  const recorded = recordedPins(run);
  if (recorded === null) return null;
  const {pins: now, meaningUnread} = readPins(ctx, loop);
  const unread = recorded.meaning === undefined ? null : meaningUnread;
  const changed = [
    recorded.policy === now.policy
      ? ''
      : 'the policy or the invariants in .lilcaddie/config.json',
    recorded.gates === now.gates ? '' : 'a custom gate under .lilcaddie/gates/',
    recorded.artifacts === undefined || recorded.artifacts === now.artifacts
      ? ''
      : 'an artifact template under .lilcaddie/artifacts/',
    unread === null
      ? namedMeaningFiles(driftedMeaningFiles(recorded, now))
      : '',
  ].filter(part => part !== '');
  const sentences = [
    changed.length === 0
      ? ''
      : `What judges run ${run.id} changed while it was in progress: ${changed.join(', and ')}. A run is held to the rules it started under, so that nothing it is checked by can be edited to let it pass.`,
    unread === null
      ? ''
      : `Run ${run.id} cannot be checked against the meaning files it started under: ${unread.reason.charAt(0).toLowerCase()}${unread.reason.slice(1)}`,
  ].filter(sentence => sentence !== '');
  if (sentences.length === 0) return null;
  // The meaning files come first: a repin, which the other hint offers, is refused until they can be read.
  const hints = [
    unread === null ? '' : MEANING_UNREAD_HINT,
    changed.length === 0 ? '' : CHANGED_HINT,
  ].filter(hint => hint !== '');
  return {message: sentences.join(' '), hint: hints.join(' ')};
}

export function phaseAt(loop: Loop, index: number): Phase {
  const phase = loop.phases[index];
  if (phase === undefined) {
    throw new LilCaddieError(
      `Loop "${loop.name}" has no phase at index ${index}.`,
      {code: 'E_INVARIANT'}
    );
  }
  return phase;
}

export function phaseEntry(
  ctx: EngineContext,
  runId: RunId,
  phaseId: string
): {
  seq: number;
  snapshots: Readonly<Record<string, FileHashes>>;
  tree: WorktreeState | null;
} {
  const entered = latestEventWhere(
    ctx.store.db,
    runId,
    'phase.entered',
    '$.phase',
    phaseId
  );
  if (entered === null) return {seq: 0, snapshots: {}, tree: null};
  const parsed = phaseEntryPayloadSchema.safeParse(entered.payload);
  // A person who lets a held run go on accepts the protected files as they then stand.
  const retaken = latestEventWhere(
    ctx.store.db,
    runId,
    'phase.snapshot-retaken',
    '$.phase',
    phaseId
  );
  const accepted =
    retaken !== null && retaken.seq > entered.seq
      ? phaseEntryPayloadSchema.safeParse(retaken.payload)
      : null;
  if (accepted?.success === true) {
    return {
      seq: entered.seq,
      snapshots: accepted.data.snapshots,
      tree: parsed.success ? (parsed.data.tree ?? null) : null,
    };
  }
  return {
    seq: entered.seq,
    snapshots: parsed.success ? parsed.data.snapshots : {},
    tree: parsed.success ? (parsed.data.tree ?? null) : null,
  };
}

/** How the working tree stood when the run began; null when that was not recorded. */
export function runEntryTree(
  ctx: EngineContext,
  runId: RunId
): WorktreeState | null {
  const parsed = runStartPayloadSchema.safeParse(
    runStartPayload(ctx.store.db, runId)
  );
  return parsed.success ? (parsed.data.tree ?? null) : null;
}

export function lastResults(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase
): LastResult[] {
  const {db} = ctx.store;
  const entry = phaseEntry(ctx, run.id, phase.id);
  const scope = and(
    eq(gateResults.runId, run.id),
    eq(gateResults.phase, phase.id),
    gt(gateResults.eventSeq, entry.seq)
  );
  const latest = db
    .select({seq: gateResults.eventSeq})
    .from(gateResults)
    .where(scope)
    .orderBy(desc(gateResults.eventSeq))
    .limit(1)
    .get();
  if (latest === undefined) return [];
  return db
    .select({
      gate: gateResults.gate,
      pass: gateResults.pass,
      evaluated: gateResults.evaluated,
      enforced: gateResults.enforced,
      message: gateResults.message,
    })
    .from(gateResults)
    .where(and(scope, eq(gateResults.eventSeq, latest.seq)))
    .orderBy(asc(gateResults.id))
    .all();
}

export function outputsFor(
  ctx: EngineContext,
  runId: RunId
): Record<string, unknown> {
  const rows = ctx.store.db
    .select({key: outputs.key, value: outputs.value})
    .from(outputs)
    .where(eq(outputs.runId, runId))
    .orderBy(asc(outputs.id))
    .all();
  const result: Record<string, unknown> = {};
  for (const row of rows) result[row.key] = JSON.parse(row.value) as unknown;
  return result;
}

export function pendingDecisions(
  ctx: EngineContext,
  runId: RunId
): DecisionRow[] {
  return ctx.store.db
    .select()
    .from(decisions)
    .where(
      and(eq(decisions.runId, runId), eq(decisions.status, 'pending-approval'))
    )
    .orderBy(asc(decisions.eventSeq))
    .all();
}

export function pendingDecisionsIn(conn: Conn, runId: RunId): DecisionRow[] {
  return conn
    .select()
    .from(decisions)
    .where(
      and(eq(decisions.runId, runId), eq(decisions.status, 'pending-approval'))
    )
    .orderBy(asc(decisions.eventSeq))
    .all();
}

export function keyedMemories(
  conn: Conn,
  prefix: string,
  runId: RunId | null
): KeyedMemory[] {
  return recallByKeyPrefix(conn, prefix, MAX_GATE_MEMORIES).flatMap(memory =>
    memory.key === null
      ? []
      : [
          {
            key: memory.key,
            kind: memory.kind,
            content: memory.content,
            createdAt: memory.createdAt,
            thisRun: runId !== null && memory.sourceRun === runId,
          },
        ]
  );
}

export function readCursor(ctx: EngineContext, id = MAIN_CURSOR): CursorRow {
  if (!NAME_PATTERN.test(id)) {
    throw new LilCaddieError(`"${id}" is not a valid cursor id.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Cursor ids are lowercase-dashed, e.g. "main".',
    });
  }
  const existing = findCursor(ctx.store.db, id);
  if (existing !== undefined) return existing;
  return ctx.store.write(tx => {
    const raced = findCursor(tx, id);
    if (raced !== undefined) return raced;
    const row: CursorRow = {
      id,
      epoch: 1,
      status: 'idle',
      loop: null,
      runId: null,
      phase: null,
      route: null,
      goal: null,
      hops: 0,
      version: 0,
      reason: null,
      updatedAt: nowIso(),
    };
    tx.insert(cursors).values(row).run();
    emit(ctx, tx, 'cursor.moved', {
      cursor: id,
      epoch: row.epoch,
      version: row.version,
      via: 'create',
      to: {status: row.status},
    });
    return row;
  });
}
