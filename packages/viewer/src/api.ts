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
  /**
   * The server's clock when this was read. The page has none of its own, and
   * says "today" and "yesterday" against this one.
   */
  now: z.string(),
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
      /** The payload as compact JSON, cut short if long. */
      payload: z.string(),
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

/** Who vouches that a screenshot shows the work. */
export const SCREENSHOT_SOURCES = [
  /** looprig opened it itself when a check ran. */
  'check',
  /** The agent listed it in a visual review. */
  'review',
] as const;
export type ScreenshotSource = (typeof SCREENSHOT_SOURCES)[number];

const screenshotSchema = z.object({
  /** Where it is, from the repository's root: also what its address names. */
  file: z.string(),
  /** What the agent said it shows; empty when it said nothing. */
  shows: z.string(),
  /** The phase it was taken in. */
  phase: z.string(),
  source: z.enum(SCREENSHOT_SOURCES),
  /** False when the file is gone, or is not one the viewer will show. */
  present: z.boolean(),
  at: z.string(),
});
export type ScreenshotView = Readonly<z.infer<typeof screenshotSchema>>;

/** How much a finding of a visual review matters, most serious first. */
export const FINDING_SEVERITIES = ['critical', 'important', 'minor'] as const;
export type FindingSeverity = (typeof FINDING_SEVERITIES)[number];

const visualFindingSchema = z.object({
  id: z.string(),
  severity: z.enum(FINDING_SEVERITIES),
  /** The screenshot it was found in, or empty. */
  file: z.string(),
  where: z.string(),
  rule: z.string(),
  problem: z.string(),
  fix: z.string(),
});
export type VisualFindingView = Readonly<z.infer<typeof visualFindingSchema>>;

/** What a visual review concluded; `unknown` when it did not say. */
export const REVIEW_VERDICTS = ['pass', 'fail', 'unknown'] as const;
export type ReviewVerdict = (typeof REVIEW_VERDICTS)[number];

const visualReviewSchema = z.object({
  phase: z.string(),
  at: z.string(),
  /** The agent's one line on it. */
  summary: z.string(),
  verdict: z.enum(REVIEW_VERDICTS),
  /** How many screenshots it looked at. */
  screenshots: z.number(),
  findings: z.array(visualFindingSchema),
  /** Rules it says it could not check, each with its reason. */
  notChecked: z.array(z.string()),
});
export type VisualReviewView = Readonly<z.infer<typeof visualReviewSchema>>;

const visualsSchema = z.object({
  /** Oldest first. */
  screenshots: z.array(screenshotSchema),
  /** Oldest first. */
  reviews: z.array(visualReviewSchema),
});
export type VisualsView = Readonly<z.infer<typeof visualsSchema>>;

export const runDetailSchema = z.object({
  run: runSchema,
  /** The screenshots taken during the run, and what reviewing them found. */
  visuals: visualsSchema,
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

/** How one line of a file stands between two versions of it. */
export const DIFF_KINDS = ['same', 'added', 'removed'] as const;

const diffLineSchema = z.object({
  kind: z.enum(DIFF_KINDS),
  text: z.string(),
  /** Its line number in the earlier version; null for an added line. */
  before: z.number().nullable(),
  /** Its line number in the later version; null for a removed line. */
  after: z.number().nullable(),
});
export type DiffLineView = Readonly<z.infer<typeof diffLineSchema>>;

/**
 * How the student stands against the teacher in a teach run:
 *
 *   meets       its last measurement reached the teacher's score
 *   behind      its last measurement fell short
 *   baseline    the teacher is measured; the student is not yet
 *   unmeasured  no model has been run
 */
export const TEACH_ASSESSMENTS = [
  'meets',
  'behind',
  'baseline',
  'unmeasured',
] as const;
export type TeachAssessment = (typeof TEACH_ASSESSMENTS)[number];

/**
 * How the student did on one task, at its last measurement:
 *
 *   met         it scored at least what the teacher scored
 *   behind      it scored less
 *   withheld    the task is held out: its score is in the totals only
 *   unmeasured  the student has not been measured
 */
export const TASK_VERDICTS = [
  'met',
  'behind',
  'withheld',
  'unmeasured',
] as const;
export type TaskVerdict = (typeof TASK_VERDICTS)[number];

const teachTaskSchema = z.object({
  id: z.string(),
  /** `check`: a command decides. `rubric`: a judge model grades. */
  scoredBy: z.enum(['check', 'rubric']),
  holdout: z.boolean(),
  /** Scores from 0 to 1; null where there is none to show. */
  teacher: z.number().nullable(),
  student: z.number().nullable(),
  /**
   * The student's score at each measurement, in the order of the run's
   * measurements; null where that measurement did not record it.
   */
  history: z.array(z.number().nullable()),
  verdict: z.enum(TASK_VERDICTS),
});
export type TeachTaskView = Readonly<z.infer<typeof teachTaskSchema>>;

const measurementSchema = z.object({
  /** The ledger event that recorded it. */
  seq: z.number(),
  at: z.string(),
  /** The phase it was made in: the teaching one, or the confirming one. */
  phase: z.string(),
  /** Scores from 0 to 1, over every task. */
  student: z.number(),
  teacher: z.number(),
  /** What the student had to reach: the teacher's score less the margin. */
  needed: z.number(),
  /** The same over the held-out tasks alone; null when none is held out. */
  studentHeldOut: z.number().nullable(),
  teacherHeldOut: z.number().nullable(),
  /** What the student had to reach over the held-out tasks. */
  neededHeldOut: z.number().nullable(),
  pass: z.boolean(),
});
export type MeasurementView = Readonly<z.infer<typeof measurementSchema>>;

const teachRunSchema = z.object({
  runId: z.string(),
  loop: z.string(),
  goal: z.string().nullable(),
  status: z.string(),
  live: z.boolean(),
  phase: z.string(),
  startedAt: z.string(),
  /** The run's own name for what is taught; null before it has chosen one. */
  slug: z.string().nullable(),
  /** Where the run keeps its records, relative to the repository. */
  folder: z.string().nullable(),
  /** The instruction file being taught, relative to the repository. */
  target: z.string().nullable(),
  assessment: z.enum(TEACH_ASSESSMENTS),
  /** The teacher's scores, from 0 to 1; null until it is measured. */
  teacher: z
    .object({all: z.number(), heldOut: z.number().nullable()})
    .nullable(),
  /** Every time the student was measured, oldest first. */
  measurements: z.array(measurementSchema),
  /** Times the measuring gate was asked and ran no model. */
  refusals: z.number(),
  /** The benchmark's tasks, those the student is furthest behind on first. */
  tasks: z.array(teachTaskSchema),
  /**
   * The instruction file now, against how it was before the teaching. Null
   * until the teacher has been measured, which is when the original is kept.
   */
  instructions: z
    .object({
      lines: z.array(diffLineSchema),
      added: z.number(),
      removed: z.number(),
      /** True when the file is longer than what is compared. */
      truncated: z.boolean(),
      /**
       * Whether the file on disk is the one the student was last measured
       * with; null when it has not been measured.
       */
      asMeasured: z.boolean().nullable(),
    })
    .nullable(),
  /** The notes kept round by round, cut short if long; null when none. */
  lessons: z.string().nullable(),
});
export type TeachRunView = Readonly<z.infer<typeof teachRunSchema>>;

/** Every run that teaches a student model, most recently started first. */
export const teachSchema = z.object({runs: z.array(teachRunSchema)});
export type TeachView = Readonly<z.infer<typeof teachSchema>>;

const agentMessageSchema = z.object({
  /** Its number in the ledger: the order messages were sent in. */
  seq: z.number(),
  from: z.string(),
  to: z.string(),
  /** What was said, cut short if long. */
  body: z.string(),
  /** How long it was before any cut. */
  chars: z.number(),
  /** The piece of work it belongs to, if it said. */
  contextId: z.string().nullable(),
  /** The task it is about, if it said. */
  taskId: z.string().nullable(),
  /** The number of the message it answers, if it said. */
  replyTo: z.number().nullable(),
  /** The interface that recorded it and the caller it knew. */
  sentBy: z.string(),
  createdAt: z.string(),
});
export type AgentMessageView = Readonly<z.infer<typeof agentMessageSchema>>;

const agentSchema = z.object({
  name: z.string(),
  sent: z.number(),
  received: z.number(),
  /** When it last sent or was sent something. */
  lastAt: z.string(),
});
export type AgentView = Readonly<z.infer<typeof agentSchema>>;

/** One direction between two agents: everything `from` sent `to`. */
const agentLinkSchema = z.object({
  from: z.string(),
  to: z.string(),
  messages: z.number(),
  /** The tasks those messages were about. */
  tasks: z.array(z.string()),
  lastSeq: z.number(),
  lastAt: z.string(),
});
export type AgentLinkView = Readonly<z.infer<typeof agentLinkSchema>>;

/** A task one agent handed another: the messages that share a task id. */
const agentTaskSchema = z.object({
  id: z.string(),
  contextId: z.string().nullable(),
  /** Who sent the first message about it: the one that handed it over. */
  from: z.string(),
  /** Who it was handed to. */
  to: z.string(),
  messages: z.number(),
  /**
   * Whether the agent it was handed to has sent anything back about it.
   * Answered is not done: only a gate says that.
   */
  answered: z.boolean(),
  openedAt: z.string(),
  lastSeq: z.number(),
  lastAt: z.string(),
});
export type AgentTaskView = Readonly<z.infer<typeof agentTaskSchema>>;

/**
 * The agents and what they have said to each other, read from the newest
 * messages in the ledger. Counts are over the messages sent here.
 */
export const agentsSchema = z.object({
  /** How many are subscribed to the hub; null when no hub is running. */
  listening: z.number().nullable(),
  /** By name. */
  agents: z.array(agentSchema),
  /** Most recently used first. */
  links: z.array(agentLinkSchema),
  /** Most recently mentioned first. */
  tasks: z.array(agentTaskSchema),
  /** Newest first. */
  messages: z.array(agentMessageSchema),
});
export type AgentsView = Readonly<z.infer<typeof agentsSchema>>;

/**
 * Whether a checkout holds a looprig project:
 *
 *   ready       it does, and has a record to read
 *   unused      it does, and nothing has been run in it yet
 *   absent      it does not, or its folder is gone
 *   unreadable  it does, and its definitions or record could not be read
 */
export const WORK_STATES = ['ready', 'unused', 'absent', 'unreadable'] as const;
export type WorkState = (typeof WORK_STATES)[number];

const workItemSchema = z.object({
  /** What the page names this checkout by when it asks about it. */
  id: z.string(),
  /** Where it is on disk. */
  path: z.string(),
  /** The branch checked out; null when detached. */
  branch: z.string().nullable(),
  /** True for the repository's main checkout. */
  main: z.boolean(),
  /** True for the checkout the viewer was started in. */
  here: z.boolean(),
  /** True for the checkout this answer was asked about. */
  viewing: z.boolean(),
  locked: z.boolean(),
  /** True when its folder is gone and git would prune it. */
  missing: z.boolean(),
  /** Files that differ from the last commit; null when that cannot be told. */
  changes: z.number().nullable(),
  project: z.enum(WORK_STATES),
  /** Why it could not be read, when it could not. */
  problem: z.string().nullable(),
  /** The run that says how the work stands: the live one, else the newest. */
  run: runSchema.nullable(),
  /** How many runs its record holds. */
  runs: z.number(),
  /** Questions and held runs waiting on a person there. */
  waiting: z.number(),
  /** What Worktrunk adds about its branch; null without Worktrunk. */
  forge: z
    .object({
      pr: z.object({number: z.number(), url: z.string().nullable()}).nullable(),
      checks: z.string().nullable(),
      marker: z.string().nullable(),
      ahead: z.number().nullable(),
      behind: z.number().nullable(),
    })
    .nullable(),
});
export type WorkItemView = Readonly<z.infer<typeof workItemSchema>>;

/** Every checkout of the repository and the work going on in each. */
export const workSchema = z.object({
  /** The repository's name: its main checkout's folder. */
  application: z.string(),
  /** False when the folder is not in a git repository. */
  git: z.boolean(),
  /** True when Worktrunk answered, so pull requests and checks are known. */
  worktrunk: z.boolean(),
  /** The main checkout first. */
  items: z.array(workItemSchema),
});
export type WorkView = Readonly<z.infer<typeof workSchema>>;

const applicationSchema = z.object({
  /** What the page names its main checkout by. */
  id: z.string(),
  /** The repository's name: its main checkout's folder. */
  name: z.string(),
  /** Where its main checkout is. */
  path: z.string(),
  /** True for the repository the viewer was started in. */
  here: z.boolean(),
  /** Why it could not be read, when it could not. */
  problem: z.string().nullable(),
  /** Its checkouts and the work in each, the main one first. */
  items: z.array(workItemSchema),
});
export type ApplicationView = Readonly<z.infer<typeof applicationSchema>>;

/**
 * The applications a person works on: the repository the viewer was started
 * in, then those they added to their list.
 */
export const applicationsSchema = z.object({
  /** Where the list is kept. */
  file: z.string(),
  /** Why the list could not be read, when it could not. */
  problem: z.string().nullable(),
  applications: z.array(applicationSchema),
});
export type ApplicationsView = Readonly<z.infer<typeof applicationsSchema>>;

/**
 * The name of the query parameter that says which checkout a request is
 * about. Without it, a request is about the one the viewer was started in.
 */
export const CHECKOUT_PARAM = 'w';
/** The name of the query parameter that says which screenshot is asked for. */
export const SCREENSHOT_PARAM = 'f';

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
  /** The runs that teach a student model, with their scores. */
  teach: '/api/teach',
  /** The applications on a person's list and the work in each. */
  applications: '/api/applications',
  /** Every checkout of the repository and the work in each. */
  work: '/api/work',
  /** The agents, who sent what to whom, and the tasks handed over. */
  agents: '/api/agents',
  /**
   * Followed by a run id, with the screenshot's file as the `f` parameter.
   * Answers with the image itself, and only for a file that run recorded.
   */
  screenshot: '/api/screenshots/',
  /** A server-sent event stream: one `change` event each time `head` grows. */
  changes: '/api/changes',
} as const;
