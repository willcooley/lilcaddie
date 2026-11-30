/**
 * The engine: runs a loop against the store.
 *
 * `Engine` is the public face. The work is done by modules of plain functions
 * beside this file, each taking the engine's context:
 *
 *   context        shared types, input schemas and lookups
 *   cursor         the compare-and-swap pointer to "where are we"
 *   runs           starting, pausing, aborting and ending a run
 *   advance        evaluating gates and applying the policy
 *   records        evidence, outputs, decisions and human approval
 *   observe        evidence from a command looprig runs itself
 *   invariants     project-wide rules no loop can relax, and break-glass
 *   conformance    numbered checks that the record backs what it claims
 *   run_artifacts  rendering and verifying a run's artifacts
 *   routing        the orchestrator's move between runs
 *   status         the read-only view
 *
 * Every state change is one write transaction that appends a ledger event and
 * updates its projection together (ENGINEERING.md D8).
 *
 * FAILURE DIRECTION: CLOSED. A run only moves forward on gates that passed.
 * Anything unexpected — a changed loop definition, a missing phase, a lost
 * race — stops with an error or a no-op, never with progress.
 */
import * as path from 'node:path';
import {LooprigError, type RunId} from '@looprig/shared';
import {
  queryActivity,
  recordActivity,
  summarizeActivity,
  type ActivityCount,
  type ActivityInput,
  type ActivityQuery,
} from '../activity/activity.js';
import {type ArtifactTemplate} from '../artifact/artifact.js';
import {
  affectedBy,
  codeMapStats,
  fileOutline,
  findReferences,
  mapPath,
  refreshCodeMap,
  searchSymbols,
  symbolsNamed,
  type AffectedFile,
  type AffectedOptions,
  type CodeMapStats,
  type FileOutline,
  type RefreshOptions,
  type RefreshResult,
  type SymbolSearch,
} from '../codemap/codemap.js';
import {DEFAULT_POLICY} from '../loop/policy.js';
import {
  APP_MEMORY_PREFIX,
  readAppContext,
  type AppContext,
} from '../profile/app_context.js';
import {ONBOARD_LOOP, isOnboarding} from '../profile/describe.js';
import {
  coveredFiles,
  memoryInputSchema,
  hasPathMemories,
  recallForPaths,
  recallMemories,
  type Memory,
  type MemoryInput,
  type RecallOptions,
  writeMemory,
} from '../memory/memory.js';
import {changedWorktreeFiles} from '../orchestrator/worktree.js';
import {
  findAnchor,
  ledgerTip,
  queryEvents,
  type ChainVerdict,
  type EventPage,
  type EventQuery,
  type LedgerAnchor,
  verifyChain,
} from '../store/ledger.js';
import {
  type ActivityRow,
  type CodeRefRow,
  type CodeSymbolRow,
  type DecisionRow,
  type RunRow,
} from '../store/schema.js';
import {
  NO_INVARIANTS,
  currentRun,
  getRun,
  isAgentActor,
  isLive,
  outputsFor,
  parseInput,
  pendingDecisions,
  readCursor,
  requireLoop,
  type EngineContext,
  type EngineOptions,
} from './context.js';
import {runConformance} from './conformance.js';
import {resetCursor} from './cursor.js';
import {
  gateHistory,
  latestGateResults,
  ledgerHead,
  listDecisions,
  listRuns,
  type GateEvaluation,
  type LatestGateResult,
} from './history.js';
import {abort, pause, repin, resume, startRun} from './runs.js';
import {tuneReport, type TuneReport} from './tuning.js';
import {advance, assertGuardsHold, checkGates} from './advance.js';
import {breakGlassFor} from './invariants.js';
import {observe} from './observe.js';
import {
  addEvidence,
  approveDecision,
  approveRun,
  recordDecision,
  rejectDecision,
  setOutput,
} from './records.js';
import {renderRunArtifact, verifyArtifacts} from './run_artifacts.js';
import {routeNext} from './routing.js';
import {readStatus} from './status.js';

/** Changed files whose memories are looked up; bounds the glob matching. */
const MAX_CHANGED_FILES = 500;

/**
 * Binds an engine function to an engine: the same parameters and result,
 * without the leading context. The signature is stated once, on the function.
 */
type Bound<F> = F extends (ctx: EngineContext, ...args: infer A) => infer R
  ? (...args: A) => R
  : never;

export {
  MAIN_CURSOR,
  DEFAULT_BREAK_GLASS_MINUTES,
  MAX_BREAK_GLASS_MINUTES,
  breakGlassInputSchema,
  evidenceInputSchema,
  decisionInputSchema,
  observeInputSchema,
} from './context.js';
export type {ConformanceCheck} from './conformance.js';
export {
  APPROVERS_FILE,
  createSigningKey,
  enrollApprover,
  keysDirectory,
  loadApprovers,
  loadSigner,
  MIN_PASSPHRASE_CHARS,
  protectSigningKey,
  readPublicKey,
  signingKeyLocked,
} from './signing.js';
export type {Approver, Signer} from './signing.js';
export type {Observation} from './observe.js';
export type {
  BreakGlassInput,
  EvidenceInput,
  DecisionInput,
  Invariants,
  LastResult,
  ObserveInput,
  EngineOptions,
  ArtifactCheck,
  RouteResult,
  StartRunOptions,
  HumanAction,
  AdvanceResult,
  RunStatusView,
} from './context.js';

export class Engine {
  private readonly ctx: EngineContext;

  constructor(options: EngineOptions) {
    if (!path.isAbsolute(options.root)) {
      throw new LooprigError(
        `Engine root "${options.root}" is not an absolute path.`,
        {code: 'E_INVALID_INPUT', hint: 'Pass path.resolve(root).'}
      );
    }
    const artifactTemplates =
      options.artifacts ?? new Map<string, ArtifactTemplate>();
    // A phase that names a template nobody defined would fail at its first
    // gate evaluation, mid-run. Fail now, when the engine is assembled.
    for (const loop of options.loops.values()) {
      for (const phase of loop.phases) {
        for (const name of phase.artifacts) {
          if (!artifactTemplates.has(name)) {
            throw new LooprigError(
              `Loop "${loop.name}" phase "${phase.id}" renders artifact "${name}", but no such template is defined.`,
              {
                code: 'E_INVALID_DEFINITION',
                hint: `Define the "${name}" artifact template, or remove it from the phase.`,
              }
            );
          }
        }
      }
    }
    this.ctx = {
      store: options.store,
      root: options.root,
      loops: options.loops,
      gates: options.gates ?? {},
      policy: options.policy ?? DEFAULT_POLICY,
      actor: options.actor ?? 'looprig',
      orchestrator: options.orchestrator ?? null,
      artifactTemplates,
      invariants: options.invariants ?? NO_INVARIANTS,
      signer: options.signer ?? (() => null),
      approvers: options.approvers ?? [],
      gateFiles: options.gateFiles ?? (() => ({})),
      untrusted: options.untrusted ?? (() => null),
    };
  }

  /** @throws LooprigError `E_NOT_FOUND` listing the loops that do exist. */
  readonly loop: Bound<typeof requireLoop> = (...args) =>
    requireLoop(this.ctx, ...args);

  /** @throws LooprigError `E_NOT_FOUND`. */
  readonly getRun: Bound<typeof getRun> = (...args) =>
    getRun(this.ctx, ...args);

  /** The run the cursor points at, live or finished, or null. */
  readonly currentRun: Bound<typeof currentRun> = (...args) =>
    currentRun(this.ctx, ...args);

  /** Reads the cursor, creating it (idle, epoch 1) on first use. */
  readonly cursor: Bound<typeof readCursor> = (...args) =>
    readCursor(this.ctx, ...args);

  /**
   * Starts a run of `loopName` and points the cursor at its first phase.
   *
   * @throws LooprigError `E_RUN_LIVE` if the cursor's run is still live and
   *     `force` was not set.
   */
  readonly startRun: Bound<typeof startRun> = (...args) =>
    startRun(this.ctx, ...args);

  /** Pauses an active run. Its gates are not evaluated while paused. */
  readonly pause: Bound<typeof pause> = (...args) => pause(this.ctx, ...args);

  readonly resume: Bound<typeof resume> = (...args) =>
    resume(this.ctx, ...args);

  /** Ends a live run without completing it. */
  readonly abort: Bound<typeof abort> = (...args) => abort(this.ctx, ...args);

  /**
   * Evaluates the current phase's gates and records the results, without
   * changing where the run is. Use {@link advance} to act on them.
   */
  readonly checkGates: Bound<typeof checkGates> = (...args) =>
    checkGates(this.ctx, ...args);

  /**
   * The core step: evaluate the current phase's gates, let the policy decide,
   * and apply the decision — atomically, or not at all.
   */
  readonly advance: Bound<typeof advance> = (...args) =>
    advance(this.ctx, ...args);

  /** Records evidence against the current phase of an active run. */
  readonly addEvidence: Bound<typeof addEvidence> = (...args) =>
    addEvidence(this.ctx, ...args);

  /**
   * Runs a command and records what it did as evidence of the current
   * phase: the exit code looprig saw, and how the working tree stood. This
   * is the only evidence a gate with `"observed": true` counts.
   */
  readonly observe: Bound<typeof observe> = async (input, runId) => {
    // First: nothing is run on a tree where a protected file was touched.
    await assertGuardsHold(this.ctx, runId);
    return observe(this.ctx, input, runId);
  };

  /**
   * A human overrides the project's invariants for one live run, for a
   * limited time, giving the reason. Changes made to the paths it names are
   * accepted while it is in force, and each acceptance is recorded.
   *
   * @throws LooprigError `E_HUMAN_ONLY` inside an agent process.
   */
  readonly breakGlass: Bound<typeof breakGlassFor> = (...args) =>
    breakGlassFor(this.ctx, ...args);

  /**
   * A human accepts, for one live run, a change to what judges it: the
   * policy, the invariants or a custom gate. Without this such a change
   * stops the run.
   *
   * @throws LooprigError `E_HUMAN_ONLY` inside an agent process.
   */
  readonly repin: Bound<typeof repin> = (...args) => repin(this.ctx, ...args);

  /**
   * Numbered checks that the record backs what it claims: the chain is
   * intact, nothing advanced past a failing gate, only people did what only
   * people may do. Read-only.
   */
  readonly conformance: Bound<typeof runConformance> = (...args) =>
    runConformance(this.ctx, ...args);

  /**
   * Records a declared output of the current phase. The value is validated
   * against the phase's spec and is never coerced.
   */
  readonly setOutput: Bound<typeof setOutput> = (...args) => {
    setOutput(this.ctx, ...args);
  };

  /** Outputs recorded in a run; a later value for a key replaces an earlier. */
  readonly outputsFor: Bound<typeof outputsFor> = (...args) =>
    outputsFor(this.ctx, ...args);

  /**
   * Records a decision an agent made. A confident two-way door is applied at
   * once; a one-way door or a low-confidence call is held for a human and
   * blocks the run from completing until it is resolved.
   */
  readonly recordDecision: Bound<typeof recordDecision> = (...args) =>
    recordDecision(this.ctx, ...args);

  readonly pendingDecisions: Bound<typeof pendingDecisions> = (...args) =>
    pendingDecisions(this.ctx, ...args);

  /**
   * A human approves one pending decision.
   *
   * @throws LooprigError `E_HUMAN_ONLY` inside an agent process.
   */
  readonly approveDecision: Bound<typeof approveDecision> = (...args) => {
    approveDecision(this.ctx, ...args);
  };

  /** A human rejects one pending decision. The run stays where it is. */
  readonly rejectDecision: Bound<typeof rejectDecision> = (...args) => {
    rejectDecision(this.ctx, ...args);
  };

  /**
   * A human says "go ahead" for a run: approves its pending decisions,
   * satisfies an `approval` gate on the current phase, and returns an
   * escalated run to active with a fresh set of attempts.
   *
   * @throws LooprigError `E_HUMAN_ONLY` inside an agent process.
   */
  readonly approveRun: Bound<typeof approveRun> = (...args) =>
    approveRun(this.ctx, ...args);

  /**
   * Renders an artifact from the run's recorded data, writes it, and records
   * the render with the data it used. Does nothing if the file already holds
   * exactly what would be written.
   */
  readonly renderArtifact: Bound<typeof renderRunArtifact> = (...args) =>
    renderRunArtifact(this.ctx, ...args);

  /**
   * For the latest render at each path: is the file unedited, and does
   * re-rendering the stored data reproduce the recorded bytes?
   */
  readonly verifyArtifacts: Bound<typeof verifyArtifacts> = (...args) =>
    verifyArtifacts(this.ctx, ...args);

  /**
   * The orchestrator's one job: between runs, pick the next sequence from
   * recorded facts and move the cursor there — to a new run, to done, or to
   * halted. With `dryRun`, explains the decision without making it.
   *
   * It halts rather than loops: when the hop budget is spent, or when the
   * same route would be taken again from an unchanged state.
   *
   * @throws LooprigError `E_CURSOR_CONFLICT` if the cursor moved while the
   *     route was being chosen. Nothing is changed in that case.
   */
  readonly route: Bound<typeof routeNext> = (...args) =>
    routeNext(this.ctx, ...args);

  /**
   * Begins a new epoch: the cursor forgets its run, route and hop count, and
   * earlier outputs and artifacts no longer steer routing.
   *
   * @throws LooprigError `E_RUN_LIVE` while the cursor's run is still live.
   */
  readonly resetCursor: Bound<typeof resetCursor> = (...args) =>
    resetCursor(this.ctx, ...args);

  /** Where things stand: cursor, run, phase, last gate results, budgets. */
  readonly status: Bound<typeof readStatus> = (...args) =>
    readStatus(this.ctx, ...args);

  /**
   * Persists a lesson for future sessions, in any harness. A memory attached
   * to files by a `path:` scope also records what those files held, as the
   * code map last saw them, so a later recall can say when they have moved on.
   */
  writeMemory(input: MemoryInput): {id: string; supersedes: string | null} {
    const parsed = parseInput(memoryInputSchema, input, 'memory');
    const run = this.currentRun();
    // The notes on the application head every session's status, in every
    // harness. An agent writes them in the run that surveys the application,
    // which a person then approves; at any other time, writing one would be
    // a way to put words of its own there for good.
    if (
      parsed.key?.startsWith(APP_MEMORY_PREFIX) === true &&
      isAgentActor(this.ctx.actor) &&
      !isOnboarding(run)
    ) {
      throw new LooprigError(
        `"${parsed.key}" is one of the notes on the application, which are written in the \`${ONBOARD_LOOP}\` loop and nowhere else.`,
        {
          code: 'E_INVALID_INPUT',
          hint: `If the notes are wrong or out of date, say so to the user: the \`${ONBOARD_LOOP}\` loop rewrites them, and a person confirms what it wrote. To keep a lesson of your own, write the memory under another key, or with none.`,
        }
      );
    }
    const sourceRun = run !== null && isLive(run.status) ? run.id : null;
    return this.ctx.store.write(tx =>
      writeMemory(tx, parsed, {
        actor: this.ctx.actor,
        sourceRun,
        files: coveredFiles(tx, parsed.scope),
      })
    );
  }

  /** Recalls active memories; see {@link recallMemories}. */
  recall(options: RecallOptions = {}): Memory[] {
    return recallMemories(this.ctx.store.db, options);
  }

  /**
   * Recalls memories attached to files by a `path:<glob>` scope. Paths may
   * be absolute or relative to the repository root.
   *
   * @throws LooprigError `E_INVALID_INPUT` for a path outside the repository.
   */
  recallForPaths(files: readonly string[], limit?: number): Memory[] {
    return recallForPaths(
      this.ctx.store.db,
      files.map(file => mapPath(this.ctx.root, file)),
      limit
    );
  }

  /**
   * Recalls memories attached to the files that differ from the last commit:
   * what was learned about the code being worked on now. Empty when the
   * repository is not a git working tree.
   */
  recallForChangedFiles(limit?: number): Memory[] {
    // Asking git costs two processes; not worth it with nothing to find.
    if (!hasPathMemories(this.ctx.store.db)) return [];
    const changed = changedWorktreeFiles(this.ctx.root) ?? [];
    return recallForPaths(
      this.ctx.store.db,
      changed.slice(0, MAX_CHANGED_FILES),
      limit
    );
  }

  /**
   * Brings the code map up to date with the working tree, reading only the
   * files whose size or modification time changed.
   */
  refreshCodeMap(options: RefreshOptions = {}): Promise<RefreshResult> {
    return refreshCodeMap(this.ctx, options);
  }

  /** Finds definitions by name; see {@link searchSymbols}. */
  searchSymbols(search: SymbolSearch): CodeSymbolRow[] {
    return searchSymbols(this.ctx.store.db, search);
  }

  /**
   * What one file defines, imports and is imported by.
   *
   * @throws LooprigError `E_INVALID_INPUT` for a path outside the repository.
   */
  fileOutline(file: string): FileOutline {
    return fileOutline(this.ctx.store.db, mapPath(this.ctx.root, file));
  }

  /** Definitions with exactly these names; see {@link symbolsNamed}. */
  symbolsNamed(names: readonly string[], limit?: number): CodeSymbolRow[] {
    return symbolsNamed(this.ctx.store.db, names, limit);
  }

  /**
   * The files that differ from the last commit, as paths relative to the
   * repository root. Empty when it is not a git working tree.
   */
  changedFiles(): string[] {
    return (changedWorktreeFiles(this.ctx.root) ?? []).slice(
      0,
      MAX_CHANGED_FILES
    );
  }

  /** Where a name is called, extended or implemented; matched by name. */
  findReferences(name: string, limit?: number): CodeRefRow[] {
    return findReferences(this.ctx.store.db, name, limit);
  }

  /**
   * The files that depend on `file`; see {@link affectedBy}.
   *
   * @throws LooprigError `E_INVALID_INPUT` for a path outside the repository.
   */
  affectedBy(file: string, options: AffectedOptions = {}): AffectedFile[] {
    return affectedBy(this.ctx.store.db, mapPath(this.ctx.root, file), options);
  }

  /**
   * What is known about the application: its packages and commands, what
   * imports what, and what has been written about it. Null until the first
   * {@link refreshCodeMap}, which is also what brings it up to date.
   */
  appContext(): AppContext | null {
    return readAppContext(this.ctx.store.db);
  }

  /** Counts what the code map holds. */
  codeMapStats(): CodeMapStats {
    return codeMapStats(this.ctx.store.db);
  }

  /**
   * Records one tool call or command. Interface layers normally use
   * `logActivity`, which works even when the project cannot be loaded; this
   * is for a caller that already holds an engine.
   */
  recordActivity(input: ActivityInput): {id: number; seq: number} {
    return this.ctx.store.write(tx =>
      recordActivity(tx, input, this.ctx.actor)
    );
  }

  /** Reads the activity record, newest first. */
  activity(query: ActivityQuery = {}): ActivityRow[] {
    return queryActivity(this.ctx.store.db, query);
  }

  /** Calls and errors per tool or command. */
  activitySummary(runId?: RunId): ActivityCount[] {
    return summarizeActivity(this.ctx.store.db, runId);
  }

  /** Reads the ledger; see {@link queryEvents}. */
  queryLedger(query: EventQuery = {}): EventPage {
    return queryEvents(this.ctx.store.db, query);
  }

  /** Checks the ledger's hash chain; see {@link verifyChain}. */
  verifyLedger(): ChainVerdict {
    return verifyChain(this.ctx.store.db);
  }

  /** The newest link of the ledger's chain; see {@link ledgerTip}. */
  ledgerTip(): LedgerAnchor | null {
    return ledgerTip(this.ctx.store.db);
  }

  /** Finds a hash kept from earlier in the chain; see {@link findAnchor}. */
  findAnchor(hash: string): LedgerAnchor | null {
    return findAnchor(this.ctx.store.db, hash);
  }

  /** Runs, the most recently started first; see {@link listRuns}. */
  runs(limit?: number): RunRow[] {
    return listRuns(this.ctx.store.db, limit);
  }

  /** How each gate of a run last came out; see {@link latestGateResults}. */
  gateResults(runId: RunId): LatestGateResult[] {
    return latestGateResults(this.ctx.store.db, runId);
  }

  /** Every evaluation of a run's gates, oldest first; see {@link gateHistory}. */
  gateHistory(runId: RunId, gate?: string): GateEvaluation[] {
    return gateHistory(this.ctx.store.db, runId, gate);
  }

  /** Every decision recorded in a run; see {@link listDecisions}. */
  decisions(runId: RunId): DecisionRow[] {
    return listDecisions(this.ctx.store.db, runId);
  }

  /** The newest ledger event's sequence number; see {@link ledgerHead}. */
  ledgerHead(): number {
    return ledgerHead(this.ctx.store.db);
  }

  /** How attempts came out beside what was shown; see {@link tuneReport}. */
  tuneReport(): TuneReport {
    return tuneReport(this.ctx.store.db);
  }

  /** The names of the loops this engine can run, sorted. */
  loopNames(): string[] {
    return [...this.ctx.loops.keys()].sort();
  }
}
