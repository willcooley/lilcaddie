import * as path from 'node:path';
import {
  runGraph,
  type RunGraph,
  type RunGraphOptions,
} from '../activity/run_graph.js';
import {
  LilCaddieError,
  agentEnvMarker,
  type MemoryId,
  type RunId,
  type WorkId,
} from '@lilcaddie/shared';
import {
  queryActivity,
  recordActivity,
  summarizeActivity,
  type ActivityCount,
  type ActivityInput,
  type ActivityQuery,
} from '../activity/activity.js';
import {
  otherSessionsHeardLately,
  sessionsSharingName,
  type FleetSession,
} from '../activity/fleet.js';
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
import {
  dropUntakenBundle,
  queueImportedRun,
  sentRecords,
  type KeptBundle,
} from '../forward/deliveries.js';
import {documentsPreview} from '../forward/document_set.js';
import {linkCheckout} from '../forward/link.js';
import {startingOn} from '../forward/read_ticket.js';
import {
  NOTHING_SENT,
  recordPreview,
  sendAfterRunEnd,
  sendAfterRunMoved,
  sendRecord,
  type Sending,
} from '../forward/send.js';
import {
  readClubhouseSetting,
  setDocuments,
  setLevel,
  type ClubhouseSetting,
} from '../forward/setting.js';
import {DEFAULT_POLICY} from '../loop/policy.js';
import {withDefinitions} from '../loop/remote_exec.js';
import {
  countGates,
  freezeCase,
  type FrozenCase,
  type GateCounts,
} from './cases.js';
import {architectureOf} from './architecture.js';
import {attachRun, type AttachedRun} from './attach.js';
import {verifyClaims, type ClaimsReport} from './claims.js';
import {
  exportBundle,
  sealBundle,
  verifyBundle,
  type BundleRequirements,
  type BundleVerdict,
  type RunBundle,
} from './bundle.js';
import {checkoutSigner, enrollOrigin, loadOrigins} from './origin.js';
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
  listMemories,
  recallForPaths,
  recallMemories,
  retireMemory,
  type ListOptions,
  type Memory,
  type MemoryInput,
  type RecallOptions,
  writeMemory,
} from '../memory/memory.js';
import {
  ALWAYS_SHOWN,
  DECISION_RUNS,
  isFromAnotherRun,
  newestRuns,
  stillShown,
  type Shown,
} from '../memory/decay.js';
import {addWorktree, changedWorktreeFiles} from '../orchestrator/worktree.js';
import {NOTHING_DEFINED} from '../project/trust.js';
import {
  MAX_CLAIMED,
  acceptWork,
  addWork,
  assertClosable,
  claimRoom,
  claimWork,
  closeWork,
  getWork,
  listWork,
  releaseWork,
  workInputSchema,
  workLinkSchema,
  type WorkInput,
  type WorkItem,
  type WorkLink,
  type WorkListOptions,
} from '../work/work.js';
import {
  liveReservations,
  releaseFiles,
  reserveFiles,
  reservedByOther,
  type FileReservation,
  type ReserveInput,
} from '../work/reservations.js';
import {
  countWouldRefusalsSince,
  listWouldRefusals,
  recordWouldRefuse,
  type WouldRefusalList,
  type WouldRefuseInput,
} from '../guard/would_refuse.js';
import {insightsReport, type InsightsReport} from './report.js';
import {callerAgent, passedBy} from './roles.js';
import {
  checkoutHolder,
  claimCheckout,
  releaseCheckout,
  type CheckoutAnswer,
  type CheckoutClaim,
} from '../work/checkout.js';
import {
  findAnchor,
  ledgerTip,
  latestEvents,
  queryEvents,
  type ChainVerdict,
  type EventPage,
  type EventQuery,
  type LatestEventsQuery,
  type LedgerAnchor,
  type LedgerEvent,
  verifyChain,
} from '../store/ledger.js';
import {
  type ActivityRow,
  type WouldBeRefusalRow,
  type CodeRefRow,
  type CodeSymbolRow,
  type DecisionRow,
  type RunRow,
} from '../store/schema.js';
import type {Tx} from '../store/store.js';
import {
  NO_INVARIANTS,
  assertHuman,
  currentRun,
  emit,
  getRun,
  isAgentActor,
  isLive,
  outputsFor,
  parseInput,
  pendingDecisions,
  projectDirectory,
  readCursor,
  requireLoop,
  stateDirectory,
  resolveRun,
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
import {
  joinLiveRun,
  runLeaseHolder,
  runSessionStanding,
  type RunSessionInput,
  type RunLease,
  type RunSessionStanding,
} from './run_sessions.js';
import {runEvidence} from './run_evidence.js';
import {abort, pause, repin, resume, startRun} from './runs.js';
import {
  listWaivers,
  recordHumanWaiver,
  recordWaiver,
  settleWaiver,
  waiversInForce,
  type WaiverList,
} from './waivers.js';
import type {WaiverMatch} from '../loop/waivers.js';
import {listSignoffs, recordSignoff, revokeSignoff} from './standards.js';
import {previewStandards} from './standards_preview.js';
import {
  NO_TRACK_RECORD,
  trackRecord,
  tuneReport,
  tuningWon,
  type TrackRecord,
  type TuneReport,
} from './tuning.js';
import {
  advance,
  advanceOrHold,
  assertGuardsHold,
  checkGates,
} from './advance.js';
import {breakGlassFor} from './invariants.js';
import {
  countMapProposals,
  mapProposals,
  proposeForMap,
  type MapProposal,
} from './map_proposals.js';
import {observe} from './observe.js';
import {
  addEvidence,
  approveDecision,
  approvalToSign,
  approveRun,
  recordDecision,
  recordPrComment,
  rejectDecision,
  setOutput,
} from './records.js';
import {issueInstructions, shownInstructions} from './instructions.js';
import {renderRunArtifact, verifyArtifacts} from './run_artifacts.js';
import {readRunDocument, runDocuments} from './run_documents.js';
import {loopOfRun, runResidue, type RunResidue} from './residue.js';
import {
  requestRetirement,
  retirementRequests,
  type RetirementRequest,
} from './retirement.js';
import {personRequests, type PersonRequest} from './person_requests.js';
import {checkRules} from './rule_check.js';
import {answerFromPhone, phoneRequest} from './phone.js';
import {routeNext} from './routing.js';
import {describeWordsRead} from './describe.js';
import {readStatus} from './status.js';

const MAX_CHANGED_FILES = 500;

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
  approverKey,
  createSigningKey,
  enrollApprover,
  enrollDevice,
  keyIdOf,
  keysDirectory,
  loadApprovers,
  loadSigner,
  MIN_PASSPHRASE_CHARS,
  parseApprovers,
  protectSigningKey,
  readPublicKey,
  signingKeyLocked,
} from './signing.js';
export type {Approver, Signer} from './signing.js';
export * from './passkey.js';
export type {ApprovalToSign} from './records.js';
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
  HeldAdvance,
  JudgedTree,
  PrCommented,
  RunStatusView,
  TicketWords,
} from './context.js';

export const HUMAN_HOLDER = 'human';

export class Engine {
  private readonly ctx: EngineContext;

  constructor(options: EngineOptions) {
    if (!path.isAbsolute(options.root)) {
      throw new LilCaddieError(
        `Engine root "${options.root}" is not an absolute path.`,
        {code: 'E_INVALID_INPUT', hint: 'Pass path.resolve(root).'}
      );
    }
    const artifactTemplates =
      options.artifacts ?? new Map<string, ArtifactTemplate>();
    for (const loop of options.loops.values()) {
      for (const phase of loop.phases) {
        for (const name of phase.artifacts) {
          if (!artifactTemplates.has(name)) {
            throw new LilCaddieError(
              `Loop "${loop.name}" phase "${phase.id}" renders artifact "${name}", but no such template is defined.`,
              {
                code: 'E_INVALID_DEFINITION',
                hint: `Define the "${name}" artifact template, or remove it from the phase.`,
              }
            );
          }
        }
        const reviewer = phase.reviewer?.template;
        if (reviewer !== undefined && !artifactTemplates.has(reviewer)) {
          throw new LilCaddieError(
            `Loop "${loop.name}" phase "${phase.id}" has a reviewer whose instructions template "${reviewer}" is not defined.`,
            {
              code: 'E_INVALID_DEFINITION',
              hint: `Define the "${reviewer}" artifact template, or name one that is defined in the phase's reviewer.`,
            }
          );
        }
      }
    }
    this.ctx = {
      store: options.store,
      root: options.root,
      loops: options.loops,
      gates: options.gates ?? {},
      policy: options.policy ?? DEFAULT_POLICY,
      actor: options.actor ?? 'lilcaddie',
      orchestrator: options.orchestrator ?? null,
      artifactTemplates,
      invariants: options.invariants ?? NO_INVARIANTS,
      signer: options.signer ?? (() => null),
      approvers: options.approvers ?? [],
      gateFiles: options.gateFiles ?? (() => ({})),
      definitions: options.definitions ?? (() => NOTHING_DEFINED.digest),
      untrusted: options.untrusted ?? (() => null),
      unagreed: options.unagreed ?? (() => null),
      notify: options.notify ?? (() => Promise.resolve(false)),
      trustProblem: options.trustProblem ?? (() => null),
      sendRecords: options.sendRecords ?? (() => Promise.resolve(NOTHING_SENT)),
      maxClaimed: options.maxClaimed ?? MAX_CLAIMED,
      decisionRuns: options.decisionRuns ?? DECISION_RUNS,
    };
  }

  readonly loop: Bound<typeof requireLoop> = (...args) =>
    requireLoop(this.ctx, ...args);

  readonly getRun: Bound<typeof getRun> = (...args) =>
    getRun(this.ctx, ...args);

  readonly currentRun: Bound<typeof currentRun> = (...args) =>
    currentRun(this.ctx, ...args);

  readonly cursor: Bound<typeof readCursor> = (...args) =>
    readCursor(this.ctx, ...args);

  /** What to start a run on a ticket with: the ticket is read from the linked server before the run is started. */
  readonly startingOn: Bound<typeof startingOn> = (...args) =>
    startingOn(this.ctx, ...args);

  readonly startRun: Bound<typeof startRun> = (...args) =>
    startRun(this.ctx, ...args);

  readonly pause: Bound<typeof pause> = (...args) => pause(this.ctx, ...args);

  readonly resume: Bound<typeof resume> = (...args) =>
    resume(this.ctx, ...args);

  readonly abort: Bound<typeof abort> = (...args) => abort(this.ctx, ...args);

  readonly checkGates: Bound<typeof checkGates> = (...args) =>
    checkGates(this.ctx, ...args);

  readonly advance: Bound<typeof advance> = (...args) =>
    advance(this.ctx, ...args);

  readonly advanceOrHold: Bound<typeof advanceOrHold> = (...args) =>
    advanceOrHold(this.ctx, ...args);

  readonly addEvidence: Bound<typeof addEvidence> = (...args) =>
    addEvidence(this.ctx, ...args);

  readonly observe: Bound<typeof observe> = async (input, runId) => {
    await assertGuardsHold(this.ctx, runId);
    // What it runs is the command of a gate, and it sends that without naming the definitions.
    return withDefinitions(this.ctx.definitions(), () =>
      observe(this.ctx, input, runId)
    );
  };

  readonly breakGlass: Bound<typeof breakGlassFor> = (...args) =>
    breakGlassFor(this.ctx, ...args);

  readonly repin: Bound<typeof repin> = (...args) => repin(this.ctx, ...args);

  readonly conformance: Bound<typeof runConformance> = (...args) =>
    runConformance(this.ctx, ...args);

  readonly setOutput: Bound<typeof setOutput> = (...args) => {
    setOutput(this.ctx, ...args);
  };

  readonly outputsFor: Bound<typeof outputsFor> = (...args) =>
    outputsFor(this.ctx, ...args);

  readonly recordDecision: Bound<typeof recordDecision> = (...args) =>
    recordDecision(this.ctx, ...args);

  readonly pendingDecisions: Bound<typeof pendingDecisions> = (...args) =>
    pendingDecisions(this.ctx, ...args);

  readonly approveDecision: Bound<typeof approveDecision> = (...args) => {
    approveDecision(this.ctx, ...args);
  };

  readonly rejectDecision: Bound<typeof rejectDecision> = (...args) => {
    rejectDecision(this.ctx, ...args);
  };

  /**
   * A run whose residue cannot be read is not approved, by any caller: its
   * `E_STORE` is thrown as it is and nothing is recorded. An agent is refused
   * as human-only first, so it learns that before anything about the record.
   */
  readonly approveRun: Bound<typeof approveRun> = (...args) => {
    assertHuman('approve a run');
    this.runResidue(args[0]);
    return approveRun(this.ctx, ...args);
  };

  readonly approvalToSign: Bound<typeof approvalToSign> = (...args) =>
    approvalToSign(this.ctx, ...args);

  readonly phoneRequest: Bound<typeof phoneRequest> = (...args) =>
    phoneRequest(this.ctx, ...args);

  /** Not for a person only: it records nothing without an enrolled phone's proof. */
  readonly answerFromPhone: Bound<typeof answerFromPhone> = (...args) =>
    answerFromPhone(this.ctx, ...args);

  readonly runEvidence: Bound<typeof runEvidence> = (...args) =>
    runEvidence(this.ctx, ...args);

  readonly recordPrComment: Bound<typeof recordPrComment> = (...args) =>
    recordPrComment(this.ctx, ...args);

  readonly renderArtifact: Bound<typeof renderRunArtifact> = (...args) =>
    renderRunArtifact(this.ctx, ...args);

  readonly verifyArtifacts: Bound<typeof verifyArtifacts> = (...args) =>
    verifyArtifacts(this.ctx, ...args);

  /** What a run rested on, the current run's where none is named. */
  runResidue(runId?: RunId): RunResidue {
    const run = resolveRun(this.ctx, runId);
    return runResidue(
      this.ctx.store.db,
      run.id,
      loopOfRun(this.ctx.loops, run)
    );
  }

  readonly issueInstructions: Bound<typeof issueInstructions> = (...args) =>
    issueInstructions(this.ctx, ...args);

  readonly shownInstructions: Bound<typeof shownInstructions> = (...args) =>
    shownInstructions(this.ctx, ...args);

  readonly route: Bound<typeof routeNext> = (...args) =>
    routeNext(this.ctx, ...args);

  readonly resetCursor: Bound<typeof resetCursor> = (...args) =>
    resetCursor(this.ctx, ...args);

  /** The whole ticket the current run was started on, or why there is none to show. */
  ticketInFull(): string {
    return describeWordsRead(this.status());
  }

  readonly status: Bound<typeof readStatus> = (...args) =>
    readStatus(this.ctx, ...args);

  writeMemory(input: MemoryInput): {id: string; supersedes: string | null} {
    const parsed = parseInput(memoryInputSchema, input, 'memory');
    const run = this.currentRun();
    if (
      parsed.key?.startsWith(APP_MEMORY_PREFIX) === true &&
      isAgentActor(this.ctx.actor) &&
      !isOnboarding(run)
    ) {
      throw new LilCaddieError(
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
        mustNameReplaced: callerAgent(this.ctx.actor) !== null,
      })
    );
  }

  exportBundle(
    runId: RunId,
    options: {readonly seal?: boolean} = {}
  ): RunBundle {
    const bundle = exportBundle(this.ctx.store.db, runId);
    return options.seal === true
      ? sealBundle(stateDirectory(this.ctx), bundle)
      : bundle;
  }

  /** The known checkouts are read only for a sealed bundle or where one is required, so a list that cannot be read stops no other verification. */
  verifyBundle(
    bundle: RunBundle,
    requirements: BundleRequirements = {}
  ): BundleVerdict {
    const needsOrigins =
      bundle.origin !== undefined || requirements.requireOrigin === true;
    return verifyBundle(bundle, this.ctx.approvers, {
      ...requirements,
      origins: needsOrigins ? loadOrigins(projectDirectory(this.ctx)) : [],
    });
  }

  /** This checkout as a sealed bundle names it. Its key is made on first use. */
  origin(): {readonly checkout: string; readonly publicKey: string} {
    const {checkout, publicKey} = checkoutSigner(stateDirectory(this.ctx));
    return {checkout, publicKey};
  }

  /** False when that key is already enrolled. */
  enrollOrigin(name: string, publicKey: string): boolean {
    return enrollOrigin(projectDirectory(this.ctx), {name, publicKey});
  }

  readonly linkCheckout: Bound<typeof linkCheckout> = (...args) =>
    linkCheckout(this.ctx, ...args);

  /** Keeps how much of a run's record may leave this machine. A person agrees to the changed file before anything is sent. */
  setForwardLevel(level: string): void {
    setLevel(projectDirectory(this.ctx), level);
  }

  /** Keeps whether the documents of runs are sent beside their records: `on` or `off`. A person agrees to the changed file before anything is sent. */
  setForwardDocuments(word: string): void {
    setDocuments(projectDirectory(this.ctx), word);
  }

  /** What a person chose may leave this machine, and where it goes. */
  forwardSetting(): ClubhouseSetting {
    return readClubhouseSetting(projectDirectory(this.ctx));
  }

  readonly runDocuments: Bound<typeof runDocuments> = (...args) =>
    runDocuments(this.ctx, ...args);

  readonly readRunDocument: Bound<typeof readRunDocument> = (...args) =>
    readRunDocument(this.ctx, ...args);

  readonly documentsPreview: Bound<typeof documentsPreview> = (...args) =>
    documentsPreview(this.ctx, ...args);

  readonly recordPreview: Bound<typeof recordPreview> = (...args) =>
    recordPreview(this.ctx, ...args);

  readonly sendRecord: Bound<typeof sendRecord> = (...args) =>
    sendRecord(this.ctx, ...args);

  sendWaiting(): Promise<Sending> {
    return this.ctx.sendRecords(this.ctx);
  }

  readonly sendAfterRunEnd: Bound<typeof sendAfterRunEnd> = (...args) =>
    sendAfterRunEnd(this.ctx, ...args);

  readonly sendAfterRunMoved: Bound<typeof sendAfterRunMoved> = (...args) =>
    sendAfterRunMoved(this.ctx, ...args);

  readonly sentRecords: Bound<typeof sentRecords> = (...args) =>
    sentRecords(this.ctx, ...args);

  attachRun(runId: RunId): AttachedRun {
    return attachRun(this.ctx, runId);
  }

  verifyClaims(range: string): ClaimsReport {
    return verifyClaims(this.ctx, range);
  }

  private heldBundle(bundle: RunBundle): BundleVerdict {
    const verdict = this.verifyBundle(bundle);
    if (!verdict.ok) {
      throw new LilCaddieError(
        `Nothing was taken in: the bundle does not hold.\n${verdict.problems.join('\n')}`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Export it again where the run was done: `lilcaddie bundle export <run-id>`. A bundle is not edited.',
        }
      );
    }
    return verdict;
  }

  /**
   * Takes a bundle in within one change, `write`, which calls `note` where the bundle is to be taken in. Where it is
   * of a run kept on a record of this repository's own (`ownRecord`), its record is queued to be sent, as that of a
   * run that ends here is; the bundle kept to make it from is written before the change commits, so it is undone
   * where the change fails.
   */
  private takeIn<T>(
    bundle: RunBundle,
    verdict: BundleVerdict,
    ownRecord: boolean,
    write: (tx: Tx, note: () => void) => T
  ): T {
    const taken: {kept: KeptBundle | null} = {kept: null};
    const undo = (failure: unknown): void => {
      const {kept} = taken;
      taken.kept = null;
      if (kept !== null) dropUntakenBundle(kept, failure);
    };
    try {
      return this.ctx.store.write(tx => {
        try {
          return write(tx, () => {
            this.noteImport(tx, bundle, verdict);
            if (ownRecord) {
              taken.kept = queueImportedRun(
                this.ctx,
                tx,
                bundle,
                verdict.digest
              );
            }
          });
        } catch (error) {
          // Undone while the change still holds the store, so that no other taking in moves a kept bundle meanwhile.
          undo(error);
          throw error;
        }
      });
    } catch (error) {
      // Where the change failed as it was committed.
      undo(error);
      throw error;
    }
  }

  private noteImport(tx: Tx, bundle: RunBundle, verdict: BundleVerdict): void {
    emit(this.ctx, tx, 'run.imported', {
      run: bundle.run.id,
      loop: bundle.run.loop,
      loopHash: bundle.run.loopHash,
      status: bundle.run.status,
      completed: verdict.completed,
      events: verdict.events,
      signed: verdict.signed,
      unsigned: verdict.unsigned,
      head: bundle.head,
      digest: verdict.digest,
    });
  }

  /** Takes a bundle in. `ownRecord` says it is of a run of this repository kept on a record of its own. */
  importBundle(
    bundle: RunBundle,
    options: {readonly ownRecord?: boolean | undefined} = {}
  ): BundleVerdict {
    const verdict = this.heldBundle(bundle);
    this.takeIn(bundle, verdict, options.ownRecord === true, (_tx, note) => {
      note();
    });
    return verdict;
  }

  /** Takes a bundle in and closes the work on it, as one change: a bundle that does not close the work is not taken in. */
  finishWorkOnBundle(
    id: WorkId,
    bundle: RunBundle,
    note?: string,
    by?: string
  ): WorkItem {
    return this.closeOnBundle(
      id,
      bundle,
      this.heldBundle(bundle),
      false,
      note,
      by
    );
  }

  /**
   * Takes in the record of a run driven with nobody watching and, where it is
   * proof, marks the work done on it in the same change. Proof is a completed
   * run whose record an enrolled person signed: an unsigned record could have
   * been written by the agent that ran in it, so it is taken in and the work
   * is left for a person (`item` null). Its run was kept on a record of its own, so its record is queued as
   * `importBundle` queues one with `ownRecord`.
   */
  takeDrivenBundle(
    id: WorkId,
    bundle: RunBundle,
    note: string,
    by?: string
  ): {readonly verdict: BundleVerdict; readonly item: WorkItem | null} {
    const verdict = this.heldBundle(bundle);
    if (verdict.completed && verdict.signed === 0) {
      this.takeIn(bundle, verdict, true, (tx, noteImport) => {
        // Taken in only where the work could have been closed on it: not work someone else came to hold.
        assertClosable(tx, id, {by, agent: callerAgent(this.ctx.actor)});
        noteImport();
      });
      return {verdict, item: null};
    }
    return {
      verdict,
      item: this.closeOnBundle(id, bundle, verdict, true, note, by),
    };
  }

  private closeOnBundle(
    id: WorkId,
    bundle: RunBundle,
    verdict: BundleVerdict,
    ownRecord: boolean,
    note: string | undefined,
    by: string | undefined
  ): WorkItem {
    if (!verdict.completed) {
      throw new LilCaddieError(
        `Run ${bundle.run.id} is ${bundle.run.status} in that bundle, not completed: it has not done the work.`,
        {
          code: 'E_INVALID_INPUT',
          hint: 'Finish the run where it is, then export the bundle again.',
        }
      );
    }
    if (verdict.signed === 0) {
      assertHuman('mark work done on a bundle that no enrolled person signed');
    }
    return this.takeIn(bundle, verdict, ownRecord, (tx, noteImport) => {
      noteImport();
      closeWork(tx, id, {
        actor: this.ctx.actor,
        outcome: 'done',
        note: `${note === undefined ? '' : `${note} `}On run ${bundle.run.id}, bundle ${verdict.digest.slice(0, 16)}.`,
        by,
        agent: callerAgent(this.ctx.actor),
        vouched: verdict.signed > 0,
      });
      return getWork(tx, id);
    });
  }

  gateCounts(runId: RunId): GateCounts {
    return countGates(this.ctx.store.db, runId);
  }

  freezeCase(runId: RunId): FrozenCase {
    return freezeCase(this.ctx.store.db, runId);
  }

  startWork(
    id: WorkId,
    minutes?: number
  ): {item: WorkItem; path: string; branch: string} {
    assertHuman('make a worktree for a piece of work');
    const folder = `${path.basename(this.ctx.root)}.${id}`;
    this.claimWork(id, folder, minutes);
    const made = addWorktree(this.ctx.root, `work/${id}`, folder);
    if (!made.ok) {
      this.releaseWork(id, 'Its worktree could not be made.');
      throw new LilCaddieError(`Work ${id} was not started. ${made.problem}`, {
        code: 'E_INVALID_INPUT',
        hint: 'This needs a git repository with at least one commit, and no folder or branch of that name already. The work is back in the queue.',
      });
    }
    return {
      item: getWork(this.ctx.store.db, id),
      path: made.path,
      branch: made.branch,
    };
  }

  listWork(options: WorkListOptions = {}): WorkItem[] {
    return listWork(this.ctx.store.db, options);
  }

  addWork(input: WorkInput): WorkItem {
    const parsed = parseInput(workInputSchema, input, 'work');
    const proposed =
      isAgentActor(this.ctx.actor) || agentEnvMarker() !== undefined;
    return this.ctx.store.write(tx => {
      const added = addWork(tx, parsed, {actor: this.ctx.actor, proposed});
      return getWork(tx, added.id);
    });
  }

  /**
   * Adds a piece taken in from an issue. It is always proposed, because an issue's text may be a
   * stranger's.
   */
  addLinkedWork(input: WorkInput, link: WorkLink): WorkItem {
    const parsed = parseInput(workInputSchema, input, 'work');
    const parsedLink = parseInput(workLinkSchema, link, 'work link');
    return this.ctx.store.write(tx => {
      const added = addWork(tx, parsed, {
        actor: this.ctx.actor,
        proposed: true,
        link: parsedLink,
      });
      return getWork(tx, added.id);
    });
  }

  acceptWork(id: WorkId): WorkItem {
    assertHuman('accept proposed work');
    return this.ctx.store.write(tx => {
      acceptWork(tx, id, {actor: this.ctx.actor});
      return getWork(tx, id);
    });
  }

  claimWork(id: WorkId, by: string, minutes?: number): WorkItem {
    return this.ctx.store.write(tx => {
      claimWork(tx, id, {
        actor: this.ctx.actor,
        by,
        agent: callerAgent(this.ctx.actor),
        minutes,
        limit: this.ctx.maxClaimed,
      });
      return getWork(tx, id);
    });
  }

  claimRoom(): number {
    return claimRoom(this.ctx.store.db, this.ctx.maxClaimed);
  }

  /** Other sessions heard from lately that go by this agent name, and so share what is held by name. */
  sessionsSharingName(agent: string, session: string): FleetSession[] {
    return sessionsSharingName(this.ctx.store.db, agent, session);
  }

  /** Other sessions heard from lately in this repository, whatever name they go by. */
  otherSessionsHeardLately(session: string): FleetSession[] {
    return otherSessionsHeardLately(this.ctx.store.db, session);
  }

  /** How a harness session stands to a run: whether it, others or nobody has worked on it. */
  runSessionStanding(runId: RunId, session: string): RunSessionStanding {
    return runSessionStanding(this.ctx.store.db, runId, session);
  }

  /** The session that holds the run's current phase, where one does and has not gone quiet. */
  runLeaseHolder(runId: RunId): RunLease | null {
    return runLeaseHolder(this.ctx.store.db, runId);
  }

  joinLiveRun(input: RunSessionInput): RunId | null {
    return this.ctx.store.write(tx => joinLiveRun(tx, input, this.ctx.actor));
  }

  checkoutHolder(): CheckoutClaim | null {
    return checkoutHolder(this.ctx.store.db);
  }

  claimCheckout(session: string, harness: string): CheckoutAnswer {
    return this.ctx.store.write(tx =>
      claimCheckout(tx, {actor: this.ctx.actor, session, harness})
    );
  }

  releaseCheckout(note?: string): CheckoutClaim | null {
    assertHuman('end a session’s claim on the checkout');
    return this.ctx.store.write(tx =>
      releaseCheckout(tx, {actor: this.ctx.actor, note})
    );
  }

  passedBy(runId: RunId, phaseId: string): string | null {
    return passedBy(this.ctx, runId, phaseId);
  }

  fileReservations(): FileReservation[] {
    return liveReservations(this.ctx.store.db);
  }

  reserveFiles(input: ReserveInput): FileReservation[] {
    const agent = callerAgent(this.ctx.actor) ?? HUMAN_HOLDER;
    return this.ctx.store.write(tx =>
      reserveFiles(tx, {actor: this.ctx.actor, agent}, input)
    );
  }

  releaseFiles(
    options: {
      readonly globs?: readonly string[] | undefined;
      readonly of?: string | undefined;
      readonly note?: string | undefined;
    } = {}
  ): FileReservation[] {
    const caller = callerAgent(this.ctx.actor);
    const agent = caller ?? options.of ?? null;
    return this.ctx.store.write(tx =>
      releaseFiles(
        tx,
        {actor: this.ctx.actor, agent, note: options.note},
        options.globs
      )
    );
  }

  reservedByOther(file: string, agent: string): FileReservation | null {
    return reservedByOther(this.ctx.store.db, file, agent);
  }

  recordWouldRefuse(input: WouldRefuseInput): WouldBeRefusalRow {
    return this.ctx.store.write(tx =>
      recordWouldRefuse(tx, input, this.ctx.actor)
    );
  }

  wouldRefusals(
    options: {readonly hours?: number | undefined} = {}
  ): WouldRefusalList {
    return listWouldRefusals(this.ctx.store.db, options);
  }

  wouldRefusalsSince(since: string | null): number {
    return countWouldRefusalsSince(this.ctx.store.db, since);
  }

  readonly recordWaiver: Bound<typeof recordWaiver> = (...args) =>
    recordWaiver(this.ctx, ...args);

  readonly recordHumanWaiver: Bound<typeof recordHumanWaiver> = (...args) =>
    recordHumanWaiver(this.ctx, ...args);

  readonly settleWaiver: Bound<typeof settleWaiver> = (...args) =>
    settleWaiver(this.ctx, ...args);

  waivers(): WaiverList {
    return listWaivers(this.ctx.store.db);
  }

  /** A person records a decision about the rule packs: approving a binding or pack, setting a rule aside, lowering the level. */
  readonly recordStandardsSignoff: Bound<typeof recordSignoff> = (...args) =>
    recordSignoff(this.ctx, ...args);

  /** A person takes a rule-pack sign-off back. */
  readonly revokeStandardsSignoff: Bound<typeof revokeSignoff> = (...args) =>
    revokeSignoff(this.ctx, ...args);

  /** The rule-pack sign-offs, newest first, revoked ones too. */
  standardsSignoffs(): ReturnType<typeof listSignoffs> {
    return listSignoffs(this.ctx);
  }

  /** The repository's root, where its rule-pack files are read from. */
  standardsRoot(): string {
    return this.ctx.root;
  }

  /** Resolves a run's obligations, or runs their checks, as its standards gate would; nothing is recorded. */
  readonly previewStandards: Bound<typeof previewStandards> = (...args) =>
    previewStandards(this.ctx, ...args);

  /** The waivers a judging of this run counts. */
  waiversInForce(runId: RunId | null): WaiverMatch[] {
    return waiversInForce(this.ctx.store.db, runId);
  }

  releaseWork(id: WorkId, note?: string, by?: string): WorkItem {
    return this.ctx.store.write(tx => {
      releaseWork(tx, id, {
        actor: this.ctx.actor,
        note,
        by,
        agent: callerAgent(this.ctx.actor),
      });
      return getWork(tx, id);
    });
  }

  finishWork(
    id: WorkId,
    options: {runId?: RunId; note?: string; by?: string} = {}
  ): WorkItem {
    if (options.runId === undefined)
      assertHuman('mark work done without a run');
    return this.ctx.store.write(tx => {
      closeWork(tx, id, {
        actor: this.ctx.actor,
        outcome: 'done',
        runId: options.runId,
        note: options.note,
        by: options.by,
        agent: callerAgent(this.ctx.actor),
      });
      return getWork(tx, id);
    });
  }

  dropWork(id: WorkId, note?: string): WorkItem {
    assertHuman('drop work from the queue');
    return this.ctx.store.write(tx => {
      closeWork(tx, id, {
        actor: this.ctx.actor,
        outcome: 'dropped',
        note,
        agent: null,
      });
      return getWork(tx, id);
    });
  }

  listMemories(options: ListOptions = {}): Memory[] {
    return listMemories(this.ctx.store.db, options);
  }

  retireMemory(id: MemoryId, reason: string): {id: MemoryId; seq: number} {
    assertHuman('retire a memory');
    if (reason.trim() === '') {
      throw new LilCaddieError('A memory is retired with a reason.', {
        code: 'E_INVALID_INPUT',
        hint: 'Say why it no longer holds, in a sentence: the next person to read the record will want to know.',
      });
    }
    return this.ctx.store.write(tx =>
      retireMemory(tx, id, {actor: this.ctx.actor, reason: reason.trim()})
    );
  }

  readonly requestRetirement: Bound<typeof requestRetirement> = (...args) =>
    requestRetirement(this.ctx, ...args);

  /** What waits for a person besides runs and the questions in them. */
  personRequests(): PersonRequest[] {
    return personRequests(this.ctx.store.db);
  }

  retirementRequests(): RetirementRequest[] {
    return retirementRequests(this.ctx.store.db);
  }

  recall(options: RecallOptions = {}): Memory[] {
    return recallMemories(this.ctx.store.db, options);
  }

  stillShown(memories: readonly Memory[], runId: RunId | null): Shown {
    const {decisionRuns} = this.ctx;
    const counted =
      decisionRuns !== ALWAYS_SHOWN &&
      memories.some(memory => isFromAnotherRun(memory, runId));
    return stillShown(
      memories,
      counted ? newestRuns(this.ctx.store.db) : [],
      runId,
      decisionRuns
    );
  }

  recallForPaths(files: readonly string[], limit?: number): Memory[] {
    return recallForPaths(
      this.ctx.store.db,
      files.map(file => mapPath(this.ctx.root, file)),
      limit
    );
  }

  recallForChangedFiles(limit?: number): Memory[] {
    if (!hasPathMemories(this.ctx.store.db)) return [];
    const changed = changedWorktreeFiles(this.ctx.root) ?? [];
    return recallForPaths(
      this.ctx.store.db,
      changed.slice(0, MAX_CHANGED_FILES),
      limit
    );
  }

  refreshCodeMap(options: RefreshOptions = {}): Promise<RefreshResult> {
    return refreshCodeMap(this.ctx, options);
  }

  searchSymbols(search: SymbolSearch): CodeSymbolRow[] {
    return searchSymbols(this.ctx.store.db, search);
  }

  fileOutline(file: string): FileOutline {
    return fileOutline(this.ctx.store.db, mapPath(this.ctx.root, file));
  }

  symbolsNamed(names: readonly string[], limit?: number): CodeSymbolRow[] {
    return symbolsNamed(this.ctx.store.db, names, limit);
  }

  changedFiles(): string[] {
    return (changedWorktreeFiles(this.ctx.root) ?? []).slice(
      0,
      MAX_CHANGED_FILES
    );
  }

  findReferences(name: string, limit?: number): CodeRefRow[] {
    return findReferences(this.ctx.store.db, name, limit);
  }

  affectedBy(file: string, options: AffectedOptions = {}): AffectedFile[] {
    return affectedBy(this.ctx.store.db, mapPath(this.ctx.root, file), options);
  }

  readonly architectureOf: Bound<typeof architectureOf> = (...args) =>
    architectureOf(this.ctx, ...args);

  readonly checkRules: Bound<typeof checkRules> = (...args) =>
    checkRules(this.ctx, ...args);

  readonly proposeForMap: Bound<typeof proposeForMap> = (...args) =>
    proposeForMap(this.ctx, ...args);

  mapProposals(): MapProposal[] {
    return mapProposals(this.ctx.store.db);
  }

  mapProposalsWaiting(): number {
    return countMapProposals(this.ctx.store.db);
  }

  appContext(): AppContext | null {
    return readAppContext(this.ctx.store.db);
  }

  codeMapStats(): CodeMapStats {
    return codeMapStats(this.ctx.store.db);
  }

  recordActivity(input: ActivityInput): {id: number; seq: number} {
    return this.ctx.store.write(tx =>
      recordActivity(tx, input, this.ctx.actor)
    );
  }

  activity(query: ActivityQuery = {}): ActivityRow[] {
    return queryActivity(this.ctx.store.db, query);
  }

  activitySummary(runId?: RunId): ActivityCount[] {
    return summarizeActivity(this.ctx.store.db, runId);
  }

  queryLedger(query: EventQuery = {}): EventPage {
    return queryEvents(this.ctx.store.db, query);
  }

  /** The last events, newest first. */
  latestEvents(query: LatestEventsQuery = {}): LedgerEvent[] {
    return latestEvents(this.ctx.store.db, query);
  }

  verifyLedger(): ChainVerdict {
    return verifyChain(this.ctx.store.db);
  }

  ledgerTip(): LedgerAnchor | null {
    return ledgerTip(this.ctx.store.db);
  }

  findAnchor(hash: string): LedgerAnchor | null {
    return findAnchor(this.ctx.store.db, hash);
  }

  runs(limit?: number): RunRow[] {
    return listRuns(this.ctx.store.db, limit);
  }

  gateResults(runId: RunId): LatestGateResult[] {
    return latestGateResults(this.ctx.store.db, runId);
  }

  gateHistory(runId: RunId, gate?: string): GateEvaluation[] {
    return gateHistory(this.ctx.store.db, runId, gate);
  }

  decisions(runId: RunId): DecisionRow[] {
    return listDecisions(this.ctx.store.db, runId);
  }

  ledgerHead(): number {
    return ledgerHead(this.ctx.store.db);
  }

  report(options: {readonly hours?: number | undefined} = {}): InsightsReport {
    return insightsReport(this.ctx, options);
  }

  runGraph(runId: RunId, options: RunGraphOptions = {}): RunGraph {
    return runGraph(this.ctx.store.db, this.ctx.root, runId, options);
  }

  tuneReport(): TuneReport {
    return tuneReport(this.ctx.store.db);
  }

  tuningWon(slug: string, digest: string): boolean {
    return tuningWon(this.ctx.store.db, slug, digest);
  }

  trackRecord(except?: RunId): TrackRecord {
    try {
      return trackRecord(this.ctx.store.db, except);
    } catch {
      return NO_TRACK_RECORD;
    }
  }

  loopNames(): string[] {
    return [...this.ctx.loops.keys()].sort();
  }
}
