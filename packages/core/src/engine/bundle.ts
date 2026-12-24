import {and, asc, eq, ne} from 'drizzle-orm';
import {z} from 'zod';

import {
  LilCaddieError,
  canonicalJson,
  errorChain,
  sha256,
  stripBom,
  type RunId,
} from '@lilcaddie/shared';

import {eventHash, ledgerTip, parsePayload} from '../store/ledger.js';
import {events, runs} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {
  SEALED_BUNDLE,
  originSealSchema,
  originStanding,
  sealDigest,
  type KnownOrigin,
} from './origin.js';
import {
  HUMAN_EVENT_KINDS,
  RUN_HISTORY_FIELD,
  runningHistory,
  signatureProblem,
  type Approver,
} from './signing.js';

export {HUMAN_EVENT_KINDS} from './signing.js';

export const BUNDLE_FORMAT = 'lilcaddie.bundle/1';
export const MAX_BUNDLE_EVENTS = 20_000;
/** {@link MAX_BUNDLE_EVENTS} as a refusal to a person writes it. */
export const MAX_BUNDLE_EVENTS_WRITTEN =
  MAX_BUNDLE_EVENTS.toLocaleString('en-US');
export const MAX_BUNDLE_BYTES = 32 * 1024 * 1024;
const MAX_PROBLEMS = 20;
/** How many values deep a bundle may go, the bundle itself being the first: its events' payloads are the only part without a fixed shape. */
const MAX_BUNDLE_DEPTH = 64;
/** A run's start is read from the clock just before its first event is written. */
const MAX_START_LEAD_MS = 60_000;
const PROTOTYPE_KEY = '__proto__';
/** What a bundle says of its run that the run's first event also records: the field of each, and what a problem calls it. */
const STARTED_WITH = [
  {described: 'loop', started: 'loop', name: 'loop'},
  {described: 'loopHash', started: 'hash', name: 'loop hash'},
  {described: 'goal', started: 'goal', name: 'goal'},
] as const;
/** The waiver kind an agent records too: a person's unless its payload says `agent: true`, so one that says neither is asked for a signature. */
const WAIVER_RECORDED = 'waiver.recorded';
const BUNDLE_PROOFS = ['consistency', 'approvals'] as const;
export type BundleProof = (typeof BUNDLE_PROOFS)[number];

export const bundledEventSchema = z.strictObject({
  seq: z.number().int().positive(),
  runId: z.string().nullable(),
  kind: z.string().min(1),
  actor: z.string(),
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.string().min(1),
  prevHash: z.string().min(1),
  hash: z.string().min(1),
});

type BundledEvent = z.infer<typeof bundledEventSchema>;

export const bundleSchema = z.strictObject({
  format: z.literal(BUNDLE_FORMAT),
  run: z.strictObject({
    id: z.string().min(1),
    loop: z.string().min(1),
    loopHash: z.string().min(1),
    status: z.string().min(1),
    goal: z.string().nullable(),
    startedAt: z.string().min(1),
    endedAt: z.string().nullable(),
  }),
  head: z.strictObject({seq: z.number().int().positive(), hash: z.string()}),
  events: z.array(bundledEventSchema).min(1).max(MAX_BUNDLE_EVENTS),
  origin: originSealSchema.optional(),
});
export type RunBundle = z.infer<typeof bundleSchema>;

export interface BundleOrigin {
  readonly checkout: string;
  /** The name this project enrolled that checkout under, or null. */
  readonly known: string | null;
}

export interface BundleRequirements {
  /** An action of a person that no enrolled key signed is a problem, also where no approver is enrolled. */
  readonly requireSigned?: boolean;
  /** A bundle that no checkout this project knows sealed is a problem. */
  readonly requireOrigin?: boolean;
}

export interface BundleChecks extends BundleRequirements {
  readonly origins?: readonly KnownOrigin[];
}

export interface BundleVerdict {
  readonly ok: boolean;
  readonly problems: readonly string[];
  readonly events: number;
  readonly completed: boolean;
  readonly signed: number;
  readonly unsigned: number;
  readonly digest: string;
  /** What `ok` shows: that the events agree with each other, or also that an enrolled person signed every action of a person. Null where `ok` is false: nothing was proved. */
  readonly proved: BundleProof | null;
  /** The checkout whose seal verifies over the bundle; null where there is no seal, or it does not verify. */
  readonly origin: BundleOrigin | null;
}

/** What `bundleOf` gives for a run of more events than a bundle holds. */
export const TOO_MANY_EVENTS = 'too-many-events';

export function exportBundle(conn: Conn, runId: RunId): RunBundle {
  const bundle = bundleOf(conn, runId);
  if (bundle === TOO_MANY_EVENTS) {
    throw new LilCaddieError(
      `Run ${runId} has more than ${MAX_BUNDLE_EVENTS_WRITTEN} events, the most a bundle holds.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Nothing was exported: a part of a run would read as the whole. Its events stay in the ledger here, where `lilcaddie ledger query` reads them.',
      }
    );
  }
  return bundle;
}

/** The bundle of a run, unsealed; refused where there is no such run. */
export function bundleOf(
  conn: Conn,
  runId: RunId
): RunBundle | typeof TOO_MANY_EVENTS {
  const run = conn.select().from(runs).where(eq(runs.id, runId)).get();
  const tip = ledgerTip(conn);
  if (run === undefined || tip === null) {
    throw new LilCaddieError(`This record has no run ${runId}.`, {
      code: 'E_NOT_FOUND',
      hint: 'A bundle is made in the checkout the run was done in. `lilcaddie ledger query --kind run.started` lists the runs here.',
    });
  }
  const rows = conn
    .select()
    .from(events)
    .where(and(eq(events.runId, runId), ne(events.kind, 'activity.recorded')))
    .orderBy(asc(events.seq))
    .limit(MAX_BUNDLE_EVENTS + 1)
    .all();
  if (rows.length > MAX_BUNDLE_EVENTS) return TOO_MANY_EVENTS;
  return {
    format: BUNDLE_FORMAT,
    run: {
      id: run.id,
      loop: run.loop,
      loopHash: run.loopHash,
      status: run.status,
      goal: run.goal,
      startedAt: run.startedAt,
      endedAt: run.endedAt,
    },
    head: {seq: tip.seq, hash: tip.hash},
    events: rows.map(row => ({
      seq: row.seq,
      runId: row.runId,
      kind: row.kind,
      actor: row.actor,
      payload: {...parsePayload(row.payload)},
      createdAt: row.createdAt,
      prevHash: row.prevHash,
      hash: row.hash,
    })),
  };
}

/** What a seal signs: the bundle without its seal. */
function sealedDigest(bundle: RunBundle): string {
  return sha256(canonicalJson({...bundle, origin: undefined}));
}

/** The bundle with the seal of the checkout whose state folder is `stateDirectory` over everything else in it. */
export function sealBundle(
  stateDirectory: string,
  bundle: RunBundle
): RunBundle {
  return {
    ...bundle,
    origin: sealDigest(stateDirectory, sealedDigest(bundle), SEALED_BUNDLE),
  };
}

function valueProblem(json: unknown): string | null {
  const open: Array<Iterator<unknown>> = [[json].values()];
  for (let inner = open.at(-1); inner !== undefined; inner = open.at(-1)) {
    const next = inner.next();
    if (next.done === true) {
      open.pop();
      continue;
    }
    if (open.length > MAX_BUNDLE_DEPTH) {
      return `it holds a value more than ${MAX_BUNDLE_DEPTH} levels deep`;
    }
    const value: unknown = next.value;
    // JSON has no such number: a literal too large for one is read as infinity, which cannot be hashed.
    if (typeof value === 'number' && !Number.isFinite(value)) {
      return 'it holds a number too large to be one';
    }
    if (typeof value !== 'object' || value === null) continue;
    // Such a key is dropped when the value is copied, so two different files would read as one bundle.
    if (Object.hasOwn(value, PROTOTYPE_KEY)) {
      return `it holds a "${PROTOTYPE_KEY}" key`;
    }
    open.push(Object.values(value).values());
  }
  return null;
}

function notABundle(problem: string, cause?: unknown): LilCaddieError {
  return new LilCaddieError(`That is not a bundle: ${problem}.`, {
    code: 'E_INVALID_INPUT',
    hint: 'A bundle is the file `lilcaddie bundle export <run-id>` writes. Export it again where the run was done.',
    cause,
  });
}

export type JsonReading<T> =
  | {readonly state: 'read'; readonly data: T}
  | {
      readonly state: 'too-large' | 'unreadable';
      readonly problem: string;
      readonly cause?: unknown;
    }
  | {readonly state: 'other-form'; readonly error: z.ZodError};

/** Reads text from outside as what `schema` describes, within the size and depth a bundle may have. */
export function readJsonAs<S extends z.ZodType>(
  text: string,
  schema: S
): JsonReading<z.output<S>> {
  if (Buffer.byteLength(text, 'utf8') > MAX_BUNDLE_BYTES) {
    return {
      state: 'too-large',
      problem: `it is larger than ${MAX_BUNDLE_BYTES} bytes`,
    };
  }
  let json: unknown;
  try {
    json = JSON.parse(stripBom(text));
  } catch (error) {
    return {
      state: 'unreadable',
      problem: `it is not JSON (${errorChain(error)})`,
      cause: error,
    };
  }
  try {
    // The walk comes before anything that recurses reads the value.
    const problem = valueProblem(json);
    if (problem !== null) return {state: 'unreadable', problem};
    const parsed = schema.safeParse(json);
    return parsed.success
      ? {state: 'read', data: parsed.data}
      : {state: 'other-form', error: parsed.error};
  } catch (error) {
    return {
      state: 'unreadable',
      problem: `it could not be read (${errorChain(error)})`,
      cause: error,
    };
  }
}

export function parseBundle(text: string): RunBundle {
  const reading = readJsonAs(text, bundleSchema);
  if (reading.state === 'read') return reading.data;
  if (reading.state === 'other-form') {
    throw new LilCaddieError(
      `That is not a bundle this lilcaddie reads.\n${z.prettifyError(reading.error)}`,
      {
        code: 'E_INVALID_INPUT',
        hint: `A bundle is the file \`lilcaddie bundle export <run-id>\` writes, in the format ${BUNDLE_FORMAT}.`,
      }
    );
  }
  throw notABundle(reading.problem, reading.cause);
}

/** Whether an event's content still gives the ledger hash it carries. */
export function isAsHashed(event: BundledEvent): boolean {
  return (
    eventHash(event.prevHash, {
      seq: event.seq,
      run_id: event.runId,
      kind: event.kind,
      actor: event.actor,
      payload: event.payload,
      created_at: event.createdAt,
    }) === event.hash
  );
}

/** Where what is said of a run differs from its first event. A goal neither of them holds does not differ. */
export function startProblems(
  run: {
    readonly loop: string;
    readonly loopHash: string;
    readonly goal?: string | null | undefined;
    readonly startedAt: string;
  },
  first: BundledEvent
): string[] {
  const problems: string[] = [];
  if (first.kind === 'run.started') {
    for (const field of STARTED_WITH) {
      if (first.payload[field.started] !== run[field.described]) {
        problems.push(
          `The run’s ${field.name} is not the one the run was started with.`
        );
      }
    }
  }
  const lead = Date.parse(first.createdAt) - Date.parse(run.startedAt);
  if (!(lead >= 0 && lead <= MAX_START_LEAD_MS)) {
    problems.push('The run’s start time is not that of its first event.');
  }
  return problems;
}

function descriptionProblems(bundle: RunBundle): string[] {
  const first = bundle.events[0];
  const problems = first === undefined ? [] : startProblems(bundle.run, first);
  const last = bundle.events.at(-1);
  if (last !== undefined && last.seq > bundle.head.seq) {
    problems.push(
      'The bundle holds an event newer than the ledger head it names.'
    );
  }
  if (
    last !== undefined &&
    last.seq === bundle.head.seq &&
    last.hash !== bundle.head.hash
  ) {
    problems.push(
      'The ledger head the bundle names has the number of its last event and another hash: the head it names is not its last event.'
    );
  }
  return problems;
}

function sealOf(
  bundle: RunBundle,
  checks: BundleChecks
): {readonly origin: BundleOrigin | null; readonly problem: string | null} {
  const seal = bundle.origin;
  if (seal === undefined) {
    return {
      origin: null,
      problem:
        checks.requireOrigin === true
          ? 'The bundle is not sealed, so nothing says which checkout it came from. `lilcaddie bundle export` seals what it writes.'
          : null,
    };
  }
  const standing = originStanding(
    seal,
    sealedDigest(bundle),
    checks.origins ?? [],
    SEALED_BUNDLE
  );
  if (!standing.valid) {
    return {
      origin: null,
      problem:
        'The bundle was changed after it was sealed, or its seal is not one the checkout it names made.',
    };
  }
  return {
    origin: {checkout: seal.checkout, known: standing.known},
    problem:
      checks.requireOrigin === true && standing.known === null
        ? `The bundle is sealed by a checkout this project does not know (${seal.checkout}). A person enrolls one with \`lilcaddie bundle enroll\`.`
        : null,
  };
}

function isHumanAction(event: RunBundle['events'][number]): boolean {
  return (
    HUMAN_EVENT_KINDS.some(kind => kind === event.kind) &&
    (event.kind !== WAIVER_RECORDED || event.payload['agent'] !== true)
  );
}

export function verifyBundle(
  bundle: RunBundle,
  approvers: readonly Approver[],
  checks: BundleChecks = {}
): BundleVerdict {
  const problems: string[] = [];
  const note = (problem: string): void => {
    if (problems.length < MAX_PROBLEMS) problems.push(problem);
  };
  let signed = 0;
  let unsigned = 0;
  const before = runningHistory();
  let previous: RunBundle['events'][number] | undefined;
  for (const event of bundle.events) {
    const at = `event #${event.seq} (${event.kind})`;
    if (!isAsHashed(event)) {
      note(`${at} is not as it was hashed: its content was changed.`);
    }
    if (event.runId !== bundle.run.id) {
      note(`${at} belongs to another run.`);
    }
    if (previous !== undefined) {
      if (event.seq <= previous.seq) {
        note(`${at} is out of order.`);
      } else if (
        event.seq === previous.seq + 1 &&
        event.prevHash !== previous.hash
      ) {
        note(`${at} does not follow the event before it.`);
      }
    }
    if (isHumanAction(event)) {
      // A bundle holds every event of its run but activity, so the one before is the run's own anchor.
      const problem = signatureProblem(
        event,
        approvers,
        previous?.hash ?? null
      );
      if (problem === null) signed++;
      else {
        unsigned++;
        if (approvers.length > 0 || checks.requireSigned === true) {
          note(`${at} ${problem}.`);
        }
      }
      const recorded = event.payload[RUN_HISTORY_FIELD];
      if (recorded !== undefined && recorded !== before.digest()) {
        note(
          `${at} does not stand where it was made: an event before it is missing or changed.`
        );
      }
    }
    before.add(event.hash);
    previous = event;
  }
  const first = bundle.events[0];
  if (first?.kind !== 'run.started') {
    note('The bundle does not begin with the run being started.');
  }
  const completed = bundle.events.some(event => event.kind === 'run.completed');
  if ((bundle.run.status === 'completed') !== completed) {
    note(
      `The bundle says the run is ${bundle.run.status}, and its events say otherwise.`
    );
  }
  for (const problem of descriptionProblems(bundle)) note(problem);
  const {origin, problem: originNote} = sealOf(bundle, checks);
  if (originNote !== null) note(originNote);
  const ok = problems.length === 0;
  const allSigned = approvers.length > 0 && signed > 0 && unsigned === 0;
  return {
    ok,
    problems,
    events: bundle.events.length,
    completed,
    signed,
    unsigned,
    digest: sha256(canonicalJson(bundle)),
    proved: ok ? (allSigned ? 'approvals' : 'consistency') : null,
    origin,
  };
}
