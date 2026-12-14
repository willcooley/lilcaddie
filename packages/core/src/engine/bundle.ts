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

import {
  eventHash,
  ledgerTip,
  parsePayload,
  type EventKind,
} from '../store/ledger.js';
import {events, runs} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {signatureProblem, type Approver} from './signing.js';

export const BUNDLE_FORMAT = 'lilcaddie.bundle/1';
const MAX_BUNDLE_EVENTS = 20_000;
export const MAX_BUNDLE_BYTES = 32 * 1024 * 1024;
const MAX_PROBLEMS = 20;

export const HUMAN_EVENT_KINDS: readonly EventKind[] = [
  'approval.granted',
  'decision.approved',
  'decision.rejected',
  'invariant.break-glass',
  'run.repinned',
  'waiver.confirmed',
  'waiver.refused',
  'waiver.revoked',
];

const bundledEventSchema = z.strictObject({
  seq: z.number().int().positive(),
  runId: z.string().nullable(),
  kind: z.string().min(1),
  actor: z.string(),
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.string().min(1),
  prevHash: z.string().min(1),
  hash: z.string().min(1),
});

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
});
export type RunBundle = z.infer<typeof bundleSchema>;

export interface BundleVerdict {
  readonly ok: boolean;
  readonly problems: readonly string[];
  readonly events: number;
  readonly completed: boolean;
  readonly signed: number;
  readonly unsigned: number;
  readonly digest: string;
}

export function exportBundle(conn: Conn, runId: RunId): RunBundle {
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
    .limit(MAX_BUNDLE_EVENTS)
    .all();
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

export function parseBundle(text: string): RunBundle {
  let json: unknown;
  try {
    json = JSON.parse(stripBom(text));
  } catch (error) {
    throw new LilCaddieError(
      `That is not a bundle: it is not JSON (${errorChain(error)}).`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'A bundle is the file `lilcaddie bundle export <run-id>` writes.',
        cause: error,
      }
    );
  }
  const parsed = bundleSchema.safeParse(json);
  if (!parsed.success) {
    throw new LilCaddieError(
      `That is not a bundle this lilcaddie reads.\n${z.prettifyError(parsed.error)}`,
      {
        code: 'E_INVALID_INPUT',
        hint: `A bundle is the file \`lilcaddie bundle export <run-id>\` writes, in the format ${BUNDLE_FORMAT}.`,
      }
    );
  }
  return parsed.data;
}

export function verifyBundle(
  bundle: RunBundle,
  approvers: readonly Approver[]
): BundleVerdict {
  const problems: string[] = [];
  const note = (problem: string): void => {
    if (problems.length < MAX_PROBLEMS) problems.push(problem);
  };
  let signed = 0;
  let unsigned = 0;
  let previous: RunBundle['events'][number] | undefined;
  for (const event of bundle.events) {
    const at = `event #${event.seq} (${event.kind})`;
    const expected = eventHash(event.prevHash, {
      seq: event.seq,
      run_id: event.runId,
      kind: event.kind,
      actor: event.actor,
      payload: event.payload,
      created_at: event.createdAt,
    });
    if (expected !== event.hash) {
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
    if (HUMAN_EVENT_KINDS.some(kind => kind === event.kind)) {
      // A bundle holds every event of its run but activity, so the one before is the run's own anchor.
      const problem = signatureProblem(
        event,
        approvers,
        previous?.hash ?? null
      );
      if (problem === null) signed++;
      else {
        unsigned++;
        if (approvers.length > 0) note(`${at} ${problem}.`);
      }
    }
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
  const last = bundle.events.at(-1);
  if (last !== undefined && last.seq > bundle.head.seq) {
    note('The bundle holds an event newer than the ledger head it names.');
  }
  return {
    ok: problems.length === 0,
    problems,
    events: bundle.events.length,
    completed,
    signed,
    unsigned,
    digest: sha256(canonicalJson(bundle)),
  };
}
