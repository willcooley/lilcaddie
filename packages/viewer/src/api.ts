import type {
  ArchitectureAnswer as CoreArchitectureAnswer,
  PersonRequestKind,
  ResidueSent,
} from '@lilcaddie/core';

import {z} from 'zod';

/** `observed` did not pass and holds nothing up; `unjudged` could not be judged; `unknown` was not checked yet. */
export const GATE_STATES = [
  'pass',
  'fail',
  'observed',
  'unjudged',
  'unknown',
] as const;
export type GateState = (typeof GATE_STATES)[number];

export const PHASE_STATES = [
  'done',
  'current',
  'waiting',
  'stopped',
  'ahead',
] as const;
export type PhaseState = (typeof PHASE_STATES)[number];

export const ON_FAIL = ['escalate', 'abort', 'goto'] as const;

const gateSchema = z.object({
  id: z.string(),
  description: z.string(),
  state: z.enum(GATE_STATES),
  message: z.string(),
});
export type GateView = Readonly<z.infer<typeof gateSchema>>;

const visitSchema = z.object({
  enteredAt: z.string(),
  leftAt: z.string().nullable(),
});
export type VisitView = Readonly<z.infer<typeof visitSchema>>;

const phaseSchema = z.object({
  id: z.string(),
  title: z.string(),
  instructions: z.string(),
  state: z.enum(PHASE_STATES),
  gates: z.array(gateSchema),
  retries: z.number(),
  onFail: z.enum(ON_FAIL),
  goto: z.string().nullable(),
  visits: z.array(visitSchema),
});
export type PhaseView = Readonly<z.infer<typeof phaseSchema>>;

const runSchema = z.object({
  id: z.string(),
  loop: z.string(),
  goal: z.string().nullable(),
  status: z.string(),
  live: z.boolean(),
  phase: z.string(),
  phaseIndex: z.number(),
  attempt: z.number(),
  iteration: z.number(),
  harness: z.string().nullable(),
  reason: z.string().nullable(),
  startedAt: z.string(),
  updatedAt: z.string(),
  endedAt: z.string().nullable(),
  phases: z.array(phaseSchema).nullable(),
  loopChanged: z.boolean(),
  tokens: z.number().nullable(),
  questions: z.number(),
  questionsWaiting: z.number(),
});
export type RunView = Readonly<z.infer<typeof runSchema>>;

const workflowSchema = z.object({
  name: z.string(),
  description: z.string(),
  phases: z.array(phaseSchema).nullable(),
});
export type WorkflowView = Readonly<z.infer<typeof workflowSchema>>;

export const ACTIONS = ['approve', 'reject', 'abort', 'trust'] as const;
export type Action = (typeof ACTIONS)[number];

const MAX_NOTE_CHARS = 2_000;
const MAX_PASSPHRASE_CHARS = 1_000;
const MAX_ID_CHARS = 200;
const MAX_HELD_SHOWN = 500;

/** What a button on the page asks the viewer to do, as the person who started it. */
export const actSchema = z.strictObject({
  action: z.enum(ACTIONS),
  target: z.string().min(1).max(MAX_ID_CHARS).optional(),
  note: z.string().max(MAX_NOTE_CHARS).optional(),
  passphrase: z.string().max(MAX_PASSPHRASE_CHARS).optional(),
  digest: z.string().max(MAX_ID_CHARS).optional(),
  /** The held decisions the page showed with the run it approves: any other refuses the approval. */
  decisions: z
    .array(z.string().min(1).max(MAX_ID_CHARS))
    .max(MAX_HELD_SHOWN)
    .optional(),
});
export type ActRequest = Readonly<z.infer<typeof actSchema>>;

export const actedSchema = z.object({said: z.string()});
export type ActedView = Readonly<z.infer<typeof actedSchema>>;

const actingSchema = z.object({
  enabled: z.boolean(),
  passphrase: z.boolean(),
  trust: z
    .object({
      problem: z.string(),
      digest: z.string(),
      files: z.number(),
      wouldRun: z.array(z.string()),
    })
    .nullable(),
});
export type ActingView = Readonly<z.infer<typeof actingSchema>>;

/** Written out, since the page cannot import the engine; the type fails where the engine has another kind. */
const REQUEST_KINDS = [
  'retirement',
  'waiver',
  'lesson',
] as const satisfies readonly PersonRequestKind[];

const requestSchema = z.object({
  kind: z.enum(REQUEST_KINDS),
  id: z.string(),
  runId: z.string().nullable(),
  question: z.string(),
  why: z.string(),
  accept: z.string(),
  refuse: z.string(),
  createdAt: z.string(),
});
export type RequestView = Readonly<z.infer<typeof requestSchema>>;

export const stateSchema = z.object({
  acting: actingSchema,
  project: z.string(),
  now: z.string(),
  head: z.number(),
  cursor: z.object({
    status: z.string(),
    epoch: z.number(),
    hops: z.number(),
    runId: z.string().nullable(),
    reason: z.string().nullable(),
  }),
  runs: z.array(runSchema),
  workflows: z.array(workflowSchema),
  /** How many texts for the architecture map wait for a person. */
  mapProposals: z.number(),
  /** What waits for a person besides runs, the questions in them and the texts for the map. */
  requests: z.array(requestSchema),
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
  recent: z.array(
    z.object({
      seq: z.number(),
      kind: z.string(),
      actor: z.string(),
      createdAt: z.string(),
      runId: z.string().nullable(),
      loop: z.string().nullable(),
      payload: z.string(),
    })
  ),
});
export type StateView = Readonly<z.infer<typeof stateSchema>>;

const eventSchema = z.object({
  seq: z.number(),
  runId: z.string().nullable(),
  loop: z.string().nullable(),
  kind: z.string(),
  actor: z.string(),
  createdAt: z.string(),
  payload: z.string(),
});
export type EventView = Readonly<z.infer<typeof eventSchema>>;

const activitySchema = z.object({
  id: z.number(),
  runId: z.string().nullable(),
  loop: z.string().nullable(),
  source: z.string(),
  name: z.string(),
  ok: z.boolean(),
  errorMessage: z.string().nullable(),
  durationMs: z.number(),
  actor: z.string(),
  createdAt: z.string(),
  args: z.string(),
});
export type ActivityView = Readonly<z.infer<typeof activitySchema>>;

export const DECISION_STATUSES = [
  'applied',
  'pending-approval',
  'approved',
  'rejected',
] as const;

const decisionSchema = z.object({
  id: z.string(),
  runId: z.string().nullable(),
  loop: z.string().nullable(),
  phase: z.string().nullable(),
  question: z.string(),
  chosen: z.string(),
  options: z.array(z.string()),
  rationale: z.string(),
  reversibility: z.string(),
  confidence: z.number(),
  status: z.enum(DECISION_STATUSES),
  source: z.string(),
  rule: z.string(),
  note: z.string().nullable(),
  resolvedBy: z.string().nullable(),
  createdAt: z.string(),
});
export type DecisionView = Readonly<z.infer<typeof decisionSchema>>;

const promptSchema = z.object({
  id: z.number(),
  runId: z.string().nullable(),
  loop: z.string().nullable(),
  text: z.string(),
  chars: z.number(),
  actor: z.string(),
  createdAt: z.string(),
});
export type PromptView = Readonly<z.infer<typeof promptSchema>>;

const tokenReadingViewSchema = z.object({
  at: z.string(),
  runId: z.string().nullable(),
  loop: z.string().nullable(),
  delta: z.number(),
  total: z.number(),
  input: z.number(),
  output: z.number(),
  cacheRead: z.number(),
  cacheWrite: z.number(),
});
export type TokenReadingView = Readonly<z.infer<typeof tokenReadingViewSchema>>;

export const SCREENSHOT_SOURCES = ['check', 'review'] as const;
export type ScreenshotSource = (typeof SCREENSHOT_SOURCES)[number];

const screenshotSchema = z.object({
  file: z.string(),
  shows: z.string(),
  phase: z.string(),
  source: z.enum(SCREENSHOT_SOURCES),
  present: z.boolean(),
  at: z.string(),
});
export type ScreenshotView = Readonly<z.infer<typeof screenshotSchema>>;

export const DOCUMENT_SOURCES = ['rendered', 'folder'] as const;
export type DocumentSource = (typeof DOCUMENT_SOURCES)[number];

const documentSchema = z.object({
  file: z.string(),
  source: z.enum(DOCUMENT_SOURCES),
  artifact: z.string().nullable(),
  bytes: z.number().nullable(),
  changedAt: z.string().nullable(),
  readable: z.boolean(),
});
export type DocumentView = Readonly<z.infer<typeof documentSchema>>;

const documentsSchema = z.object({
  folders: z.array(z.string()),
  documents: z.array(documentSchema),
  truncated: z.boolean(),
});
export type DocumentsView = Readonly<z.infer<typeof documentsSchema>>;

export const documentTextSchema = z.object({
  file: z.string(),
  text: z.string(),
  bytes: z.number(),
});
export type DocumentTextView = Readonly<z.infer<typeof documentTextSchema>>;

export const FINDING_SEVERITIES = ['critical', 'important', 'minor'] as const;
export type FindingSeverity = (typeof FINDING_SEVERITIES)[number];

const visualFindingSchema = z.object({
  id: z.string(),
  severity: z.enum(FINDING_SEVERITIES),
  file: z.string(),
  where: z.string(),
  rule: z.string(),
  problem: z.string(),
  fix: z.string(),
});
export type VisualFindingView = Readonly<z.infer<typeof visualFindingSchema>>;

export const REVIEW_VERDICTS = ['pass', 'fail', 'unknown'] as const;
export type ReviewVerdict = (typeof REVIEW_VERDICTS)[number];

const visualReviewSchema = z.object({
  phase: z.string(),
  at: z.string(),
  summary: z.string(),
  verdict: z.enum(REVIEW_VERDICTS),
  screenshots: z.number(),
  findings: z.array(visualFindingSchema),
  notChecked: z.array(z.string()),
});
export type VisualReviewView = Readonly<z.infer<typeof visualReviewSchema>>;

const visualsSchema = z.object({
  screenshots: z.array(screenshotSchema),
  reviews: z.array(visualReviewSchema),
});
export type VisualsView = Readonly<z.infer<typeof visualsSchema>>;

export const GRAPH_NODE_KINDS = ['tool', 'file', 'document', 'script'] as const;
export type GraphNodeKind = (typeof GRAPH_NODE_KINDS)[number];

const runGraphSchema = z.object({
  nodes: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(GRAPH_NODE_KINDS),
      label: z.string(),
      calls: z.number(),
      group: z.string().nullable(),
    })
  ),
  links: z.array(z.object({from: z.string(), to: z.string()})),
  steps: z.array(
    z.object({
      id: z.number(),
      at: z.string(),
      tool: z.string(),
      target: z.string().nullable(),
      ok: z.boolean(),
      actor: z.string(),
    })
  ),
  whole: z.boolean(),
  truncated: z.boolean(),
});
export type RunGraphView = Readonly<z.infer<typeof runGraphSchema>>;

/** What a run rested on, as core's `residueSent` gives it; typed from core so that this parse cannot drift from what is served. */
const residueSchema: z.ZodType<ResidueSent> = z.object({
  entries: z.array(z.string()).readonly(),
  readable: z.boolean(),
});
export type ResidueView = ResidueSent;

export const runDetailSchema = z.object({
  run: runSchema,
  visuals: visualsSchema,
  documents: documentsSchema,
  decisions: z.array(decisionSchema),
  prompts: z.array(promptSchema),
  tokens: z.array(tokenReadingViewSchema),
  events: z.array(eventSchema),
  activity: z.array(activitySchema),
  graph: runGraphSchema,
  residue: residueSchema,
  truncated: z.boolean(),
});
export type RunDetailView = Readonly<z.infer<typeof runDetailSchema>>;

export const recordsSchema = z.object({
  decisions: z.array(decisionSchema),
  prompts: z.array(promptSchema),
  tokens: z.array(tokenReadingViewSchema),
  events: z.array(eventSchema),
  calls: z.array(activitySchema),
});
export type RecordsView = Readonly<z.infer<typeof recordsSchema>>;

export const DIFF_KINDS = ['same', 'added', 'removed'] as const;

const diffLineSchema = z.object({
  kind: z.enum(DIFF_KINDS),
  text: z.string(),
  before: z.number().nullable(),
  after: z.number().nullable(),
});
export type DiffLineView = Readonly<z.infer<typeof diffLineSchema>>;

export const TEACH_ASSESSMENTS = [
  'meets',
  'behind',
  'baseline',
  'unmeasured',
] as const;
export type TeachAssessment = (typeof TEACH_ASSESSMENTS)[number];

export const TASK_VERDICTS = [
  'met',
  'behind',
  'withheld',
  'unmeasured',
] as const;
export type TaskVerdict = (typeof TASK_VERDICTS)[number];

const teachTaskSchema = z.object({
  id: z.string(),
  scoredBy: z.enum(['check', 'rubric']),
  holdout: z.boolean(),
  teacher: z.number().nullable(),
  student: z.number().nullable(),
  history: z.array(z.number().nullable()),
  verdict: z.enum(TASK_VERDICTS),
});
export type TeachTaskView = Readonly<z.infer<typeof teachTaskSchema>>;

const measurementSchema = z.object({
  seq: z.number(),
  at: z.string(),
  phase: z.string(),
  student: z.number(),
  teacher: z.number(),
  needed: z.number(),
  studentHeldOut: z.number().nullable(),
  teacherHeldOut: z.number().nullable(),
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
  slug: z.string().nullable(),
  folder: z.string().nullable(),
  target: z.string().nullable(),
  assessment: z.enum(TEACH_ASSESSMENTS),
  teacher: z
    .object({all: z.number(), heldOut: z.number().nullable()})
    .nullable(),
  measurements: z.array(measurementSchema),
  refusals: z.number(),
  tasks: z.array(teachTaskSchema),
  instructions: z
    .object({
      lines: z.array(diffLineSchema),
      added: z.number(),
      removed: z.number(),
      truncated: z.boolean(),
      asMeasured: z.boolean().nullable(),
    })
    .nullable(),
  lessons: z.string().nullable(),
});
export type TeachRunView = Readonly<z.infer<typeof teachRunSchema>>;

export const teachSchema = z.object({runs: z.array(teachRunSchema)});
export type TeachView = Readonly<z.infer<typeof teachSchema>>;

const agentMessageSchema = z.object({
  seq: z.number(),
  from: z.string(),
  to: z.string(),
  body: z.string(),
  chars: z.number(),
  contextId: z.string().nullable(),
  taskId: z.string().nullable(),
  replyTo: z.number().nullable(),
  sentBy: z.string(),
  createdAt: z.string(),
});
export type AgentMessageView = Readonly<z.infer<typeof agentMessageSchema>>;

const agentSchema = z.object({
  name: z.string(),
  sent: z.number(),
  received: z.number(),
  lastAt: z.string(),
});
export type AgentView = Readonly<z.infer<typeof agentSchema>>;

const agentLinkSchema = z.object({
  from: z.string(),
  to: z.string(),
  messages: z.number(),
  tasks: z.array(z.string()),
  lastSeq: z.number(),
  lastAt: z.string(),
});
export type AgentLinkView = Readonly<z.infer<typeof agentLinkSchema>>;

const agentTaskSchema = z.object({
  id: z.string(),
  contextId: z.string().nullable(),
  from: z.string(),
  to: z.string(),
  messages: z.number(),
  answered: z.boolean(),
  openedAt: z.string(),
  lastSeq: z.number(),
  lastAt: z.string(),
});
export type AgentTaskView = Readonly<z.infer<typeof agentTaskSchema>>;

export const agentsSchema = z.object({
  listening: z.number().nullable(),
  agents: z.array(agentSchema),
  links: z.array(agentLinkSchema),
  tasks: z.array(agentTaskSchema),
  messages: z.array(agentMessageSchema),
});
export type AgentsView = Readonly<z.infer<typeof agentsSchema>>;

export const WORK_STATES = ['ready', 'unused', 'absent', 'unreadable'] as const;
export type WorkState = (typeof WORK_STATES)[number];

const workItemSchema = z.object({
  id: z.string(),
  path: z.string(),
  branch: z.string().nullable(),
  main: z.boolean(),
  here: z.boolean(),
  viewing: z.boolean(),
  locked: z.boolean(),
  missing: z.boolean(),
  changes: z.number().nullable(),
  project: z.enum(WORK_STATES),
  problem: z.string().nullable(),
  run: runSchema.nullable(),
  runs: z.number(),
  waiting: z.number(),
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

export const QUEUE_STATES = [
  'proposed',
  'ready',
  'waiting',
  'claimed',
] as const;
export type QueueState = (typeof QUEUE_STATES)[number];

const queueItemSchema = z.object({
  id: z.string(),
  goal: z.string(),
  loop: z.string().nullable(),
  state: z.enum(QUEUE_STATES),
  blockedBy: z.array(z.string()),
  addedBy: z.string(),
  external: z.string().nullable(),
  claimedBy: z.string().nullable(),
  claimExpires: z.string().nullable(),
  createdAt: z.string(),
});
export type QueueItemView = Readonly<z.infer<typeof queueItemSchema>>;

export const workSchema = z.object({
  application: z.string(),
  git: z.boolean(),
  worktrunk: z.boolean(),
  items: z.array(workItemSchema),
  queue: z.array(queueItemSchema),
});
export type WorkView = Readonly<z.infer<typeof workSchema>>;

const applicationSchema = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),
  here: z.boolean(),
  problem: z.string().nullable(),
  items: z.array(workItemSchema),
});
export type ApplicationView = Readonly<z.infer<typeof applicationSchema>>;

export const applicationsSchema = z.object({
  file: z.string(),
  problem: z.string().nullable(),
  applications: z.array(applicationSchema),
});
export type ApplicationsView = Readonly<z.infer<typeof applicationsSchema>>;

const liveRunSchema = z.object({
  application: z.string(),
  checkout: z.string(),
  path: z.string(),
  branch: z.string().nullable(),
  here: z.boolean(),
  waiting: z.boolean(),
  run: runSchema,
});
export type LiveRunView = Readonly<z.infer<typeof liveRunSchema>>;

const unreadCheckoutSchema = z.object({
  application: z.string(),
  path: z.string(),
  problem: z.string(),
});
export type UnreadCheckoutView = Readonly<z.infer<typeof unreadCheckoutSchema>>;

export const liveRunsSchema = z.object({
  runs: z.array(liveRunSchema),
  more: z.number(),
  unread: z.array(unreadCheckoutSchema),
});
export type LiveRunsView = Readonly<z.infer<typeof liveRunsSchema>>;

export const USAGE_HOURS = 24 * 7;

export const usageSchema = z.object({
  until: z.string(),
  harnesses: z.array(
    z.object({
      harness: z.string(),
      hours: z.array(z.number()),
    })
  ),
  limits: z.array(
    z.object({
      harness: z.string(),
      window: z.enum(['five_hour', 'seven_day']),
      hours: z.number(),
      used: z.number(),
      at: z.string(),
      resetsAt: z.string(),
      history: z.array(z.object({at: z.string(), used: z.number()})),
    })
  ),
  transcripts: z.number(),
  records: z.number(),
  unread: z.array(z.string()),
  truncated: z.boolean(),
});
export type UsageView = Readonly<z.infer<typeof usageSchema>>;

export const FLEET_HOURS = 24;
export const FLEET_WORKING_MINUTES = 10;

export const FLEET_STATES = ['waiting', 'working', 'quiet'] as const;
export type FleetState = (typeof FLEET_STATES)[number];

const fleetAgentSchema = z.object({
  application: z.string(),
  checkout: z.string(),
  here: z.boolean(),
  branch: z.string().nullable(),
  harness: z.string(),
  session: z.string(),
  firstAt: z.string(),
  lastAt: z.string(),
  prompts: z.number(),
  tokens: z.number(),
  holdsCheckout: z.boolean(),
  run: runSchema.nullable(),
  state: z.enum(FLEET_STATES),
});
export type FleetAgentView = Readonly<z.infer<typeof fleetAgentSchema>>;

export const fleetSchema = z.object({
  now: z.string(),
  agents: z.array(fleetAgentSchema),
  records: z.number(),
  unread: z.array(z.string()),
  truncated: z.boolean(),
});
export type FleetView = Readonly<z.infer<typeof fleetSchema>>;

export const SANDBOX_CONTAINER_KINDS = ['run', 'proxy', 'helper'] as const;
export type SandboxContainerKind = (typeof SANDBOX_CONTAINER_KINDS)[number];

const sandboxContainerSchema = z.object({
  name: z.string(),
  kind: z.enum(SANDBOX_CONTAINER_KINDS),
  running: z.boolean(),
  repository: z.string().nullable(),
  startedAt: z.string().nullable(),
  memoryBytes: z.number().nullable(),
  memoryLimitBytes: z.number().nullable(),
  cpuPercent: z.number().nullable(),
  diskBytes: z.number().nullable(),
});
export type SandboxContainerView = Readonly<
  z.infer<typeof sandboxContainerSchema>
>;

const sandboxHeldSchema = z.object({
  kind: z.string(),
  name: z.string(),
  bytes: z.number().nullable(),
  at: z.string().nullable(),
  note: z.string(),
  inUse: z.boolean(),
  complete: z.boolean(),
});
export type SandboxHeldView = Readonly<z.infer<typeof sandboxHeldSchema>>;

/** The sandbox's containers, the memory they use, and what it holds on disk. */
export const sandboxSchema = z.object({
  available: z.boolean(),
  problem: z.string().nullable(),
  now: z.string(),
  containers: z.array(sandboxContainerSchema),
  memory: z.object({
    usedBytes: z.number(),
    totalBytes: z.number().nullable(),
    others: z.number(),
    othersBytes: z.number(),
  }),
  held: z.array(sandboxHeldSchema),
  diskBytes: z.number(),
});
export type SandboxView = Readonly<z.infer<typeof sandboxSchema>>;

const MAX_STOPPED_AT_ONCE = 64;
const MAX_CLEAR_HOURS = 24 * 365;

/** What a button on the Sandbox page asks for: containers stopped, or leftovers removed. */
export const sandboxAskSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('stop'),
    names: z
      .array(z.string().min(1).max(MAX_ID_CHARS))
      .min(1)
      .max(MAX_STOPPED_AT_ONCE),
  }),
  z.strictObject({
    action: z.literal('clear'),
    olderThanHours: z.number().int().min(1).max(MAX_CLEAR_HOURS),
    copies: z.boolean(),
    buildCache: z.boolean(),
  }),
]);
export type SandboxAsk = Readonly<z.infer<typeof sandboxAskSchema>>;

/** The ask again, with the digest of the plan the page showed for it. */
export const sandboxActSchema = z.strictObject({
  ask: sandboxAskSchema,
  digest: z.string().min(1).max(MAX_ID_CHARS),
});
export type SandboxActRequest = Readonly<z.infer<typeof sandboxActSchema>>;

export const sandboxPlanSchema = z.object({
  steps: z.array(z.object({what: z.string(), bytes: z.number().nullable()})),
  kept: z.array(z.string()),
  digest: z.string(),
});
export type SandboxPlanView = Readonly<z.infer<typeof sandboxPlanSchema>>;

const PART_KINDS = ['app', 'package', 'module', 'file', 'feature'] as const;
const STATEMENT_BASES = ['measured', 'written'] as const;
const TOPICS = [
  'entry-points',
  'layers',
  'most-depended-on',
  'stored-data',
  'outside-services',
  'trust-boundaries',
  'tests',
  'rules',
] as const;
const ADVICE_CHECKS = ['circle', 'hub', 'long-file', 'untested'] as const;
const RULE_STATES = ['broken', 'met', 'not-checked'] as const;
const CODE_LANGUAGES = [
  'typescript',
  'tsx',
  'javascript',
  'java',
  'kotlin',
  'csharp',
  'rust',
  'zig',
  'html',
  'python',
  'go',
] as const;
const RULE_COMMANDS = ['lint', 'typecheck'] as const;
const RULE_JUDGES = [...RULE_COMMANDS, 'rule-pack', 'agent'] as const;

const textsSchema = z.array(z.string()).readonly();

const partSchema = z.object({
  id: z.string(),
  kind: z.enum(PART_KINDS),
  name: z.string(),
  files: z.number(),
  dependsOn: z.number(),
  dependedOnBy: z.number(),
  drawn: z.boolean(),
  certain: z.boolean(),
  broken: z.number(),
  brokenByReading: z.number(),
});
const partsSchema = z.array(partSchema).readonly();

const statementsSchema = z
  .array(z.object({basis: z.enum(STATEMENT_BASES), text: z.string()}))
  .readonly();

const architectureViewSchema = z.object({
  state: z.literal('part'),
  application: z.string(),
  indexedAt: z.string().nullable(),
  part: partSchema,
  path: z.array(z.object({id: z.string(), name: z.string()})).readonly(),
  parts: partsSchema,
  outside: partsSchema,
  connections: z
    .array(z.object({from: z.string(), to: z.string(), files: z.number()}))
    .readonly(),
  leftOut: z.number(),
  doubt: z.object({
    imports: z.number(),
    languages: z.array(z.enum(CODE_LANGUAGES)).readonly(),
    unread: textsSchema,
  }),
  outgoing: z.number(),
  packaged: z.boolean(),
  facts: statementsSchema,
  explanation: z
    .object({
      basis: z.literal('written'),
      text: z.string(),
      by: z.string().nullable(),
      approvedAt: z.string(),
      outdated: z.boolean(),
    })
    .nullable(),
  writeWith: z.string(),
  features: partsSchema,
  topics: z
    .array(z.object({topic: z.enum(TOPICS), statements: statementsSchema}))
    .readonly(),
  walkthrough: z
    .object({
      steps: z.array(z.object({part: z.string(), text: z.string()})).readonly(),
      outdated: z.boolean(),
    })
    .nullable(),
  advice: z
    .array(
      z.object({
        check: z.enum(ADVICE_CHECKS),
        part: z.string(),
        measured: z.string(),
        action: z.string(),
        dependents: z.number(),
      })
    )
    .readonly(),
  clear: z.array(z.enum(ADVICE_CHECKS)).readonly(),
  notJudged: z.array(z.enum(ADVICE_CHECKS)).readonly(),
  rules: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        file: z.string(),
        line: z.number().nullable(),
        state: z.enum(RULE_STATES),
        judgedBy: z.enum(RULE_JUDGES).nullable(),
        named: z.literal(true).optional(),
        unseenTools: z
          .array(z.object({command: z.enum(RULE_COMMANDS), name: z.string()}))
          .readonly()
          .optional(),
        outdated: z.boolean(),
        places: z
          .array(
            z.object({
              file: z.string().nullable(),
              line: z.number().nullable(),
            })
          )
          .readonly(),
        restates: textsSchema,
        applies: z.boolean(),
        reading: z.string().nullable(),
      })
    )
    .readonly(),
  rulesFiles: z.object({
    files: textsSchema,
    lookedFor: textsSchema,
    unread: z
      .array(z.object({file: z.string(), problem: z.string()}))
      .readonly(),
  }),
  checkedAt: z.string().nullable(),
  ranNoCommand: z.boolean().optional(),
  waiting: z.number(),
  /** What waits, unchecked by anyone: only on the application's own page, for the person who decides. */
  proposals: z
    .array(
      z.object({
        id: z.string(),
        subject: z.string(),
        text: z.string(),
        createdAt: z.string(),
      })
    )
    .readonly()
    .optional(),
});
export type ArchitectureView = Readonly<z.infer<typeof architectureViewSchema>>;

/**
 * One part of the application, or why there is none to show. A field core has
 * and this lacks fails to compile here, unless core leaves it optional; a value
 * of a list, in `architectureAnswer`.
 */
export const architectureSchema = z.discriminatedUnion('state', [
  architectureViewSchema,
  z.object({state: z.literal('unindexed'), command: z.string()}),
  z.object({
    state: z.literal('missing'),
    asked: z.string(),
    closest: textsSchema,
  }),
]) satisfies z.ZodType<CoreArchitectureAnswer>;
export type ArchitectureAnswer = Readonly<z.infer<typeof architectureSchema>>;

export const CHECKOUT_PARAM = 'w';
export const SCREENSHOT_PARAM = 'f';
export const DOCUMENT_PARAM = 'f';
export const PART_PARAM = 'part';

export const problemSchema = z.object({error: z.string()});
export type ProblemView = Readonly<z.infer<typeof problemSchema>>;

export const reportSchema = z.object({
  generatedAt: z.string(),
  hours: z.number(),
  text: z.string(),
});
export type ReportView = Readonly<z.infer<typeof reportSchema>>;

export const API = {
  state: '/api/state',
  run: '/api/runs/',
  records: '/api/records',
  teach: '/api/teach',
  applications: '/api/applications',
  live: '/api/live',
  usage: '/api/usage',
  fleet: '/api/fleet',
  architecture: '/api/architecture',
  report: '/api/report',
  work: '/api/work',
  agents: '/api/agents',
  screenshot: '/api/screenshots/',
  document: '/api/documents/',
  changes: '/api/changes',
  act: '/api/act',
  sandbox: '/api/sandbox',
  sandboxPlan: '/api/sandbox/plan',
  sandboxAct: '/api/sandbox/act',
} as const;
