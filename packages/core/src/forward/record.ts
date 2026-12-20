import {z} from 'zod';

import {
  LilCaddieError,
  canonicalJson,
  sha256,
  truncate,
  type RunId,
} from '@lilcaddie/shared';

import {
  MAX_BUNDLE_BYTES,
  MAX_BUNDLE_EVENTS,
  MAX_BUNDLE_EVENTS_WRITTEN,
  TOO_MANY_EVENTS,
  bundleOf,
  bundleSchema,
  bundledEventSchema,
  isAsHashed,
  readJsonAs,
  startProblems,
  type RunBundle,
} from '../engine/bundle.js';
import {RUN_STATUS_EVENT} from '../engine/context.js';
import {isSealOf, sealDigest, type Sealed} from '../engine/origin.js';
import {RECORD_LEVELS, RUN_STATUSES, type RunStatus} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {KEPT_FIELDS} from './kept_fields.js';
import {readSentKey, sentKey, sentSignature} from './messages.js';

export const RECORD_FORMAT = 'lilcaddie.record/1';
const SEALED_RECORD: Sealed = {type: RECORD_FORMAT};
/** The one form lilcaddie writes a time in. `Date.parse` takes others, which a server in another language may not. */
const writtenTime = z.iso.datetime({precision: 3});
/** A record may be wrong in each of its events. */
const MAX_PROBLEM_CHARS = 2_000;
/** The hint for a record too large, where no other level would make it small enough. */
const KEPT_HERE = 'Nothing was sent. The run stays in the ledger here.';
/** The same, for a run this checkout holds only as the bundle it was taken in from. */
export const KEPT_AS_BUNDLE =
  'Nothing was sent. The run is kept only as the bundle it was taken in from.';

export type RecordLevel = (typeof RECORD_LEVELS)[number];
export const FORWARD_LEVELS = ['off', ...RECORD_LEVELS] as const;
export type ForwardLevel = (typeof FORWARD_LEVELS)[number];

const stretchSchema = z.strictObject({
  from: z.number().int().positive(),
  to: z.number().int().positive(),
});
type Stretch = z.infer<typeof stretchSchema>;

const recordSchema = z
  .strictObject({
    format: z.literal(RECORD_FORMAT),
    level: z.enum(RECORD_LEVELS),
    run: bundleSchema.shape.run.partial({goal: true}),
    events: z
      .array(bundledEventSchema.extend({kept: z.string().min(1).optional()}))
      .min(1),
    /** The stretches of ledger numbers left out between the first event and the last. */
    withheld: z.array(stretchSchema),
    seal: z
      .strictObject({key: z.string().min(1), value: z.string().min(1)})
      .optional(),
  })
  .refine(
    ({level, run, events}) => {
      const whole = level === 'full';
      return (
        (run.goal !== undefined) === whole &&
        events.every(event => (event.kept === undefined) === whole)
      );
    },
    {
      error:
        'a full record has its run’s goal and no "kept", and a results record the other way round',
    }
  );
/** A run as it leaves the machine. */
export type RunRecord = z.infer<typeof recordSchema>;
type RecordEvent = RunRecord['events'][number];

const MARKS = {
  full: 'verified',
  results: 'signed',
} as const satisfies Record<RecordLevel, string>;
export type RecordMark = (typeof MARKS)[RecordLevel];

/** Why a record is refused, as the status the server answers with. */
export const RECORD_REFUSALS = {
  form: 400,
  seal: 403,
  size: 413,
  disagreement: 422,
} as const;
export type RecordRefusal =
  (typeof RECORD_REFUSALS)[keyof typeof RECORD_REFUSALS];

export type RecordVerdict =
  | {readonly ok: true; readonly mark: RecordMark}
  | {
      readonly ok: false;
      readonly status: RecordRefusal;
      /** The ledger number of the first event that does not agree, or null where no event is the reason. */
      readonly event: number | null;
      readonly reason: string;
    };

const LIST = '[]';
type Paths = ReadonlyArray<readonly string[]>;
const KEPT_PATHS: ReadonlyMap<string, Paths> = new Map(
  Object.entries(KEPT_FIELDS).map(([kind, paths]) => [
    kind,
    paths.map(path => path.replaceAll(LIST, `.${LIST}`).split('.')),
  ])
);

function keptFields(fields: object, paths: Paths): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields)
      .map(
        ([name, value]) => [name, keptOf(value, below(name, paths))] as const
      )
      .filter(([, kept]) => kept !== undefined)
  );
}

/** What the paths name of a value, or undefined where they name nothing in it. */
function keptOf(value: unknown, paths: Paths): unknown {
  if (paths.length === 0) return undefined;
  if (Array.isArray(value)) {
    const inner = below(LIST, paths);
    const kept = value
      .map(item => keptOf(item, inner))
      .filter(item => item !== undefined);
    return kept.length === 0 ? undefined : kept;
  }
  if (typeof value === 'object' && value !== null) {
    const kept = keptFields(value, paths);
    return Object.keys(kept).length === 0 ? undefined : kept;
  }
  return paths.some(path => path.length === 0) ? value : undefined;
}

function below(step: string, paths: Paths): Paths {
  return paths.filter(([first]) => first === step).map(path => path.slice(1));
}

/** The fingerprint of what a reduced event holds, itself aside. */
function fingerprintOf(event: RecordEvent): string {
  return sha256(canonicalJson({...event, kept: undefined}));
}

function reduced(event: RecordEvent): RecordEvent {
  const kept = {
    ...event,
    // A kind this lilcaddie does not know keeps nothing.
    payload: keptFields(event.payload, KEPT_PATHS.get(event.kind) ?? []),
  };
  return {...kept, kept: fingerprintOf(kept)};
}

function stretchBetween(
  previous: RecordEvent | undefined,
  event: RecordEvent
): Stretch | null {
  return previous !== undefined && event.seq > previous.seq + 1
    ? {from: previous.seq + 1, to: event.seq - 1}
    : null;
}

function tooManyEvents(runId: string): LilCaddieError {
  return new LilCaddieError(
    `The record of run ${runId} is too large: it holds more than ${MAX_BUNDLE_EVENTS_WRITTEN} events, the most that is sent.`,
    {code: 'E_TOO_LARGE', hint: KEPT_HERE}
  );
}

/** The record of a run as it stands, without its seal. It depends on the run's own events only. */
export function buildRecord(
  conn: Conn,
  runId: RunId,
  level: RecordLevel
): RunRecord {
  // One transaction: a run that ends between two reads would give a state its events do not.
  const bundle = conn.transaction(tx => bundleOf(tx, runId));
  if (bundle === TOO_MANY_EVENTS) throw tooManyEvents(runId);
  return recordOfBundle(bundle, level);
}

/** The record of the run a bundle holds, without its seal; also for a run this checkout holds only as a bundle. */
export function recordOfBundle(
  bundle: RunBundle,
  level: RecordLevel
): RunRecord {
  const {goal, ...run} = bundle.run;
  const whole = level === 'full';
  return {
    format: RECORD_FORMAT,
    level,
    run: whole ? {...run, goal} : run,
    events: whole ? bundle.events : bundle.events.map(reduced),
    withheld: bundle.events.flatMap(
      (event, index) => stretchBetween(bundle.events[index - 1], event) ?? []
    ),
  };
}

/** What a seal signs: the record without its seal. */
function sealedDigest(record: RunRecord): string {
  return sha256(canonicalJson({...record, seal: undefined}));
}

/** The record with the seal of the checkout whose state folder is `stateDirectory` over everything else in it. */
export function sealRecord(
  stateDirectory: string,
  record: RunRecord
): RunRecord {
  const seal = sealDigest(stateDirectory, sealedDigest(record), SEALED_RECORD);
  return {
    ...record,
    seal: {key: sentKey(seal.key), value: sentSignature(seal.value)},
  };
}

/** The text a record travels as. Refused where it is larger than a server takes, with `kept` as the hint where no level would help. */
export function recordText(
  record: RunRecord,
  kept: string = KEPT_HERE
): string {
  const text = canonicalJson(record);
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > MAX_BUNDLE_BYTES) {
    throw new LilCaddieError(
      `The record of run ${record.run.id} is too large: it is ${bytes} bytes, and the most that is sent is ${MAX_BUNDLE_BYTES}.`,
      {
        code: 'E_TOO_LARGE',
        hint:
          record.level === 'full'
            ? 'Nothing was sent. A person can choose the level "results", which leaves out the long texts.'
            : kept,
      }
    );
  }
  return text;
}

interface Disagreement {
  readonly event: number;
  /** What follows the event's number, to the end of the sentence. */
  readonly problem: string;
}

function sameStretch(left: Stretch | null, right: Stretch | null): boolean {
  return left?.from === right?.from && left?.to === right?.to;
}

/** The first event that does not agree with itself, with the one before it or with the stretches named. */
function eventDisagreement(record: RunRecord): Disagreement | null {
  let previous: RecordEvent | undefined;
  let named = 0;
  for (const event of record.events) {
    const at = (problem: string): Disagreement => ({event: event.seq, problem});
    if (event.runId !== record.run.id) return at('belongs to another run.');
    if (previous !== undefined && event.seq <= previous.seq) {
      return at('is out of order.');
    }
    const stretch = stretchBetween(previous, event);
    if (stretch !== null) {
      if (!sameStretch(stretch, record.withheld[named] ?? null)) {
        return at('follows a break the record does not name as it is.');
      }
      named += 1;
    } else if (previous !== undefined && event.prevHash !== previous.hash) {
      return at('does not follow the event before it.');
    }
    const agrees =
      record.level === 'full'
        ? isAsHashed(event)
        : event.kept === fingerprintOf(event);
    if (!agrees) {
      return at('is not as it was recorded: its content was changed.');
    }
    previous = event;
  }
  return previous !== undefined && named < record.withheld.length
    ? {
        event: previous.seq,
        problem: 'is the last, and the record names a break it does not have.',
      }
    : null;
}

const STATUS_GIVEN: ReadonlyMap<string, RunStatus> = new Map([
  ['run.started', 'active'],
  ...RUN_STATUSES.map(status => [RUN_STATUS_EVENT[status], status] as const),
]);

/** Where what the record says of its run is not what its events give. */
function runDisagreement(record: RunRecord): Disagreement | null {
  const [first] = record.events;
  if (first === undefined) return null;
  if (first.kind !== 'run.started') {
    return {event: first.seq, problem: 'is the first, and starts no run.'};
  }
  for (const time of [record.run.startedAt, first.createdAt]) {
    if (!writtenTime.safeParse(time).success) {
      return {
        event: first.seq,
        problem:
          'does not agree. A time of the start is not written as lilcaddie writes one.',
      };
    }
  }
  const [start] = startProblems(record.run, first);
  if (start !== undefined) {
    return {event: first.seq, problem: `does not agree. ${start}`};
  }
  const last = record.events.findLast(event => STATUS_GIVEN.has(event.kind));
  return last === undefined || STATUS_GIVEN.get(last.kind) === record.run.status
    ? null
    : {
        event: last.seq,
        problem: `does not give the state the record says the run is in (${record.run.status}).`,
      };
}

function isSealedBy(record: RunRecord, key: string): boolean {
  const {seal} = record;
  if (seal?.key !== key) return false;
  const publicKey = readSentKey(key);
  const signature = Buffer.from(seal.value, 'base64url');
  return (
    publicKey !== null &&
    signature.toString('base64url') === seal.value &&
    isSealOf(publicKey, signature, sealedDigest(record), SEALED_RECORD)
  );
}

function refused(
  status: RecordRefusal,
  reason: string,
  event: number | null = null
): RecordVerdict {
  return {ok: false, status, event, reason};
}

/**
 * What a Clubhouse server answers to this text from the checkout whose key is `key`, as `sentKey` writes it.
 * The events are looked at before the seal, so that a changed one is named.
 */
export function checkRecord(text: string, key: string): RecordVerdict {
  const reading = readJsonAs(text, recordSchema);
  switch (reading.state) {
    case 'too-large':
      return refused(RECORD_REFUSALS.size, `Too large: ${reading.problem}.`);
    case 'unreadable':
      return refused(
        RECORD_REFUSALS.form,
        `That is not a record: ${reading.problem}.`
      );
    case 'other-form':
      return refused(
        RECORD_REFUSALS.form,
        `That is not a record in the format ${RECORD_FORMAT}.\n${truncate(z.prettifyError(reading.error), MAX_PROBLEM_CHARS)}`
      );
    case 'read':
      break;
  }
  const record = reading.data;
  // Parsing keeps only the last of two equal keys, so a text that held both differs here.
  if (canonicalJson(record) !== text) {
    return refused(
      RECORD_REFUSALS.form,
      'That is not a record as lilcaddie writes one: its text is not canonical JSON.'
    );
  }
  if (record.events.length > MAX_BUNDLE_EVENTS) {
    return refused(
      RECORD_REFUSALS.size,
      `Too large: it holds more than ${MAX_BUNDLE_EVENTS_WRITTEN} events.`
    );
  }
  const disagreement = eventDisagreement(record) ?? runDisagreement(record);
  if (disagreement !== null) {
    return refused(
      RECORD_REFUSALS.disagreement,
      `Event ${disagreement.event} ${disagreement.problem}`,
      disagreement.event
    );
  }
  if (!isSealedBy(record, key)) {
    return refused(
      RECORD_REFUSALS.seal,
      record.seal === undefined
        ? 'The record has no seal.'
        : 'The seal is not the one the linked checkout makes over this record.'
    );
  }
  return {ok: true, mark: MARKS[record.level]};
}
