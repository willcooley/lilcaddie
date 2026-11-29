/**
 * What the viewer's server sends to its page. These schemas are the contract
 * between `server.ts` and `web/`: the server builds values of these types,
 * and the page parses what arrives with the same schemas (ENGINEERING.md D1:
 * what crosses a boundary is parsed, even when we wrote the other side).
 *
 * They are views, built for display. Nothing here is written back.
 */
import {z} from 'zod';

/** How a gate last came out in a run. `unknown`: not evaluated yet. */
export const GATE_STATES = ['pass', 'fail', 'unknown'] as const;
export type GateState = (typeof GATE_STATES)[number];

/**
 * Where a phase stands within its run:
 *
 *   done     the run has moved past it
 *   current  the run is here and working
 *   waiting  the run is here and waiting on a person
 *   stopped  the run ended here without completing
 *   ahead    the run has not reached it
 */
export const PHASE_STATES = [
  'done',
  'current',
  'waiting',
  'stopped',
  'ahead',
] as const;
export type PhaseState = (typeof PHASE_STATES)[number];

/** What a phase does once its retries are spent. */
export const ON_FAIL = ['escalate', 'abort', 'goto'] as const;

const gateSchema = z.object({
  id: z.string(),
  /** One line saying what the gate checks. */
  description: z.string(),
  state: z.enum(GATE_STATES),
  /** What the gate said when it was last evaluated; empty if never. */
  message: z.string(),
});
export type GateView = Readonly<z.infer<typeof gateSchema>>;

const phaseSchema = z.object({
  id: z.string(),
  title: z.string(),
  instructions: z.string(),
  state: z.enum(PHASE_STATES),
  gates: z.array(gateSchema),
  /** Failed evaluations allowed before the fallback applies. */
  retries: z.number(),
  onFail: z.enum(ON_FAIL),
  /** The phase work is sent back to, when `onFail` is `goto`. */
  goto: z.string().nullable(),
  /** When the run first entered this phase; null if it has not. */
  enteredAt: z.string().nullable(),
  /** When the run last left it; null if it has not, or is still here. */
  leftAt: z.string().nullable(),
  /** How many times the run entered it: more than 1 after being sent back. */
  visits: z.number(),
});
export type PhaseView = Readonly<z.infer<typeof phaseSchema>>;

const runSchema = z.object({
  id: z.string(),
  loop: z.string(),
  goal: z.string().nullable(),
  status: z.string(),
  /** True while the run still owns the cursor: active, paused or escalated. */
  live: z.boolean(),
  /** The id of the phase the run is in, or ended in. */
  phase: z.string(),
  phaseIndex: z.number(),
  /** Gate evaluations spent in the current phase. */
  attempt: z.number(),
  /** Gate evaluations spent in the whole run. */
  iteration: z.number(),
  harness: z.string().nullable(),
  reason: z.string().nullable(),
  startedAt: z.string(),
  updatedAt: z.string(),
  endedAt: z.string().nullable(),
  /**
   * The loop's phases with this run's progress, or null when the loop is no
   * longer defined in the project.
   */
  phases: z.array(phaseSchema).nullable(),
  /**
   * True when the loop was edited after this run started, so the phases
   * shown are the loop as it is now, not as the run saw it.
   */
  loopChanged: z.boolean(),
  /** Tokens recorded for the run, or null when none were. */
  tokens: z.number().nullable(),
  /** Questions the agent raised in it. */
  questions: z.number(),
  /** Of those, how many are waiting for a person. */
  questionsWaiting: z.number(),
});
export type RunView = Readonly<z.infer<typeof runSchema>>;

const workflowSchema = z.object({
  name: z.string(),
  description: z.string(),
  /**
   * The loop as it is defined, before any run: every phase `ahead`, every
   * gate `unknown`. Null for a loop that runs refer to but the project no
   * longer defines.
   */
  phases: z.array(phaseSchema).nullable(),
});
export type WorkflowView = Readonly<z.infer<typeof workflowSchema>>;

export const stateSchema = z.object({
  /** The repository's folder name. */
  project: z.string(),
  /** The newest ledger event's number; grows whenever anything happens. */
  head: z.number(),
  cursor: z.object({
    status: z.string(),
    epoch: z.number(),
    hops: z.number(),
    runId: z.string().nullable(),
    reason: z.string().nullable(),
  }),
  /** Most recently started first. */
  runs: z.array(runSchema),
  /**
   * Every workflow: the loops this project defines, then any that only a
   * past run remembers. Sorted by name.
   */
  workflows: z.array(workflowSchema),
  /** Questions waiting for a person, across every run. Oldest first. */
  waiting: z.array(
    z.object({
      id: z.string(),
      runId: z.string(),
      loop: z.string(),
      question: z.string(),
      chosen: z.string(),
      rule: z.string(),
      createdAt: z.string(),
    })
  ),
  /** The newest ledger events across every run, newest first. */
  recent: z.array(
    z.object({
      seq: z.number(),
      kind: z.string(),
      actor: z.string(),
      createdAt: z.string(),
      runId: z.string().nullable(),
      /** The run's workflow, when the event belongs to a run shown. */
      loop: z.string().nullable(),
    })
  ),
});
export type StateView = Readonly<z.infer<typeof stateSchema>>;

const eventSchema = z.object({
  seq: z.number(),
  /** The run it belongs to, if any, and that run's workflow. */
  runId: z.string().nullable(),
  loop: z.string().nullable(),
  kind: z.string(),
  actor: z.string(),
  createdAt: z.string(),
  /** The payload as compact JSON, cut short if long. */
  payload: z.string(),
});
export type EventView = Readonly<z.infer<typeof eventSchema>>;

const activitySchema = z.object({
  id: z.number(),
  /** The run that was live when it was made, and that run's workflow. */
  runId: z.string().nullable(),
  loop: z.string().nullable(),
  source: z.string(),
  name: z.string(),
  ok: z.boolean(),
  errorMessage: z.string().nullable(),
  durationMs: z.number(),
  actor: z.string(),
  createdAt: z.string(),
  /** The arguments as compact JSON, cut short if long. */
  args: z.string(),
});
export type ActivityView = Readonly<z.infer<typeof activitySchema>>;

/** How a decision was settled. */
export const DECISION_STATUSES = [
  /** It took effect at once, with no person asked. */
  'applied',
  /** It is waiting for a person, and holds the run from completing. */
  'pending-approval',
  'approved',
  'rejected',
] as const;

const decisionSchema = z.object({
  id: z.string(),
  /** The run it was raised in, and that run's workflow. */
  runId: z.string().nullable(),
  loop: z.string().nullable(),
  /** The phase it was raised in, if any. */
  phase: z.string().nullable(),
  /** What the agent asked itself. */
  question: z.string(),
  /** What it answered. */
  chosen: z.string(),
  /** The answers it considered, the chosen one among them. */
  options: z.array(z.string()),
  rationale: z.string(),
  /** `two-way`: cheap to undo. `one-way`: expensive or impossible to. */
  reversibility: z.string(),
  /** How sure the agent said it was, from 0 to 1. */
  confidence: z.number(),
  status: z.enum(DECISION_STATUSES),
  /** Who raised it: an agent, or the loop's own policy. */
  source: z.string(),
  /** The rule that settled it, e.g. why it was held for a person. */
  rule: z.string(),
  note: z.string().nullable(),
  resolvedBy: z.string().nullable(),
  createdAt: z.string(),
});
export type DecisionView = Readonly<z.infer<typeof decisionSchema>>;

const promptSchema = z.object({
  id: z.number(),
  /** The run that was live when it was sent, and that run's workflow. */
  runId: z.string().nullable(),
  loop: z.string().nullable(),
  /** What the person typed, cut short if long. */
  text: z.string(),
  /** How long it was before any cut. */
  chars: z.number(),
  actor: z.string(),
  createdAt: z.string(),
});
export type PromptView = Readonly<z.infer<typeof promptSchema>>;

const tokenReadingViewSchema = z.object({
  at: z.string(),
  /** The run that was live when it was taken, and that run's workflow. */
  runId: z.string().nullable(),
  loop: z.string().nullable(),
  /** Used since the reading before. */
  delta: z.number(),
  /** Used by the session so far, and what of. */
  total: z.number(),
  input: z.number(),
  output: z.number(),
  cacheRead: z.number(),
  cacheWrite: z.number(),
});
export type TokenReadingView = Readonly<z.infer<typeof tokenReadingViewSchema>>;

export const runDetailSchema = z.object({
  run: runSchema,
  /** The questions the agent raised and how each was answered. Oldest first. */
  decisions: z.array(decisionSchema),
  /** What the person typed during the run. Oldest first. */
  prompts: z.array(promptSchema),
  /** Token readings taken during the run. Oldest first. */
  tokens: z.array(tokenReadingViewSchema),
  /** Newest first. */
  events: z.array(eventSchema),
  /** Newest first. */
  activity: z.array(activitySchema),
  /** True when older events or activity exist beyond what is shown. */
  truncated: z.boolean(),
});
export type RunDetailView = Readonly<z.infer<typeof runDetailSchema>>;

/**
 * The project's records by category, across every run: what each category's
 * own page lists. Every list is newest first.
 */
export const recordsSchema = z.object({
  /** Questions agents raised, and how each was answered. */
  decisions: z.array(decisionSchema),
  /** What people typed into a harness. */
  prompts: z.array(promptSchema),
  /** Token readings. */
  tokens: z.array(tokenReadingViewSchema),
  /** Ledger events. */
  events: z.array(eventSchema),
  /** Tool calls and commands. */
  calls: z.array(activitySchema),
});
export type RecordsView = Readonly<z.infer<typeof recordsSchema>>;

/** What the server sends instead when it cannot answer. */
export const problemSchema = z.object({error: z.string()});
export type ProblemView = Readonly<z.infer<typeof problemSchema>>;

/** Where the page reads from. Stated once, for the server and the page. */
export const API = {
  state: '/api/state',
  /** Followed by a run id. */
  run: '/api/runs/',
  /** The project's records by category. */
  records: '/api/records',
  /** A server-sent event stream: one `change` event each time `head` grows. */
  changes: '/api/changes',
} as const;
