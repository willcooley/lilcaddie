import {and, desc, eq, inArray, or, sql} from 'drizzle-orm';
import {z} from 'zod';

import {
  LilCaddieError,
  assertNever,
  newId,
  withoutSecrets,
} from '@lilcaddie/shared';

import {
  MAX_WAIVER_FIELD_CHARS,
  isWaivable,
  type WaiverMatch,
} from '../loop/waivers.js';
import {liveRun, type EventKind} from '../store/ledger.js';
import {
  LIVE_STATUSES,
  WAIVER_SCOPES,
  gateResults,
  runs,
  waivers,
  type WaiverRow,
  type WaiverScope,
  type WaiverState,
} from '../store/schema.js';
import type {Conn, Tx} from '../store/store.js';
import {
  assertHuman,
  emit,
  findRun,
  isAgentActor,
  parseInput,
  positionOf,
  type EngineContext,
} from './context.js';
import {assertTurn} from './roles.js';
import {emitHuman} from './signing.js';

export const MIN_WAIVER_REASON_CHARS = 20;
export const MAX_WAIVER_REASON_CHARS = 500;
/** The most waivers an agent may record in one run. */
export const MAX_AGENT_WAIVERS_PER_RUN = 20;
export const MAX_WAIVERS_LISTED = 200;
/** The most waivers a judging reads, newest first. */
const MAX_WAIVERS_IN_FORCE = 1_000;

/** The scopes an agent may record; wider ones are a person's. */
export const AGENT_WAIVER_SCOPES = [
  'finding',
  'file',
] as const satisfies readonly WaiverScope[];

const field = z.string().trim().min(1).max(MAX_WAIVER_FIELD_CHARS);

export const waiverInputSchema = z.object({
  gate: field,
  scope: z.enum(WAIVER_SCOPES),
  rule: field.optional(),
  file: field.optional(),
  text: field.optional(),
  path: field.optional(),
  reason: z
    .string()
    .trim()
    .min(MIN_WAIVER_REASON_CHARS)
    .max(MAX_WAIVER_REASON_CHARS),
});
export type WaiverInput = z.input<typeof waiverInputSchema>;
type CheckedWaiver = z.infer<typeof waiverInputSchema>;

export const WAIVER_ACTIONS = ['confirm', 'refuse', 'revoke'] as const;
export type WaiverAction = (typeof WAIVER_ACTIONS)[number];

export interface ListedWaiver extends WaiverRow {
  /** True when it is in force and the latest judging of its gate set nothing aside under it. */
  readonly unused: boolean;
}

export interface WaiverList {
  readonly waivers: readonly ListedWaiver[];
  readonly more: boolean;
}

const STATE_LABELS = {
  awaiting: 'awaiting a person',
  'in-force': 'in force',
  refused: 'refused',
  revoked: 'revoked',
} as const satisfies Record<WaiverState, string>;

/** A waiver's state in words a list shows. */
export function waiverStateLabel(state: WaiverState): string {
  return STATE_LABELS[state];
}

/** What a list says beside a waiver in force that the latest judging of its gate had no use for. */
export const UNUSED_WAIVER_NOTE =
  '(covered nothing the last time its gate was judged)';

/** What a waiver covers, in words: its scope and what the scope names. */
export function waiverTarget(
  waiver: Pick<WaiverRow, 'scope' | 'rule' | 'file' | 'text' | 'path'>
): string {
  switch (waiver.scope) {
    case 'finding':
      return `finding ${waiver.file ?? ''}: ${waiver.text ?? ''} (rule ${waiver.rule ?? ''})`;
    case 'file':
      return `file ${waiver.file ?? ''}`;
    case 'path':
      return `path ${waiver.path ?? ''}`;
    case 'everywhere':
      return 'everywhere';
    default:
      return assertNever(waiver.scope, 'waiver scope');
  }
}

interface Target {
  readonly rule: string | null;
  readonly file: string | null;
  readonly text: string | null;
  readonly path: string | null;
}

function invalid(message: string, hint: string): LilCaddieError {
  return new LilCaddieError(message, {code: 'E_INVALID_INPUT', hint});
}

/** What the scope needs named, and nothing else kept. */
function targetOf(input: CheckedWaiver): Target {
  const none: Target = {rule: null, file: null, text: null, path: null};
  switch (input.scope) {
    case 'finding':
      if (
        input.rule === undefined ||
        input.file === undefined ||
        input.text === undefined
      ) {
        throw invalid(
          'A waiver of one finding names its rule, its file and the text of its line.',
          'Copy them from the gate’s message: for a grep gate the rule is its pattern, and a finding reads `file:line: text`.'
        );
      }
      return {...none, rule: input.rule, file: input.file, text: input.text};
    case 'file':
      if (input.file === undefined) {
        throw invalid(
          'A waiver of one file names the file.',
          'Give the file as the gate’s message shows it, from the repository’s root.'
        );
      }
      return {...none, file: input.file};
    case 'path':
      if (input.path === undefined) {
        throw invalid(
          'A waiver of a path names the path.',
          'Give a pattern such as "src/legacy/**".'
        );
      }
      return {...none, path: input.path};
    case 'everywhere':
      return none;
    default:
      return assertNever(input.scope, 'waiver scope');
  }
}

function insertWaiver(
  ctx: EngineContext,
  tx: Tx,
  input: CheckedWaiver,
  target: Target,
  as: {
    readonly agent: boolean;
    readonly state: WaiverState;
    readonly runId: WaiverRow['runId'];
  }
): WaiverRow {
  const id = newId('waiver');
  const reason = withoutSecrets(input.reason);
  const payload = {
    id,
    gate: input.gate,
    scope: input.scope,
    ...target,
    reason,
    agent: as.agent,
    state: as.state,
  };
  const event = as.agent
    ? emit(ctx, tx, 'waiver.recorded', payload, as.runId)
    : emitHuman(ctx, tx, 'waiver.recorded', payload, as.runId);
  return tx
    .insert(waivers)
    .values({
      id,
      gate: input.gate,
      scope: input.scope,
      ...target,
      reason,
      by: ctx.actor,
      agent: as.agent,
      runId: as.runId,
      state: as.state,
      settledBy: null,
      settledAt: null,
      eventSeq: event.seq,
      createdAt: event.createdAt,
    })
    .returning()
    .get();
}

/**
 * Records a waiver for the live run, as an agent may: one finding or one file of a gate of the run's phase that
 * reports findings. It counts in that run only, and holds the run where its gates next pass, until a person confirms
 * or refuses it.
 */
export function recordWaiver(
  ctx: EngineContext,
  input: WaiverInput
): WaiverRow {
  const checked = parseInput(waiverInputSchema, input, 'waiver');
  if (!AGENT_WAIVER_SCOPES.some(scope => scope === checked.scope)) {
    throw new LilCaddieError(
      `A waiver of scope "${checked.scope}" is a person’s to record.`,
      {
        code: 'E_HUMAN_ONLY',
        hint: `Record a waiver of one finding or one file (${AGENT_WAIVER_SCOPES.join(', ')}), or tell the user to run \`lilcaddie waive ${checked.gate} --scope ${checked.scope} --reason "…"\` in their own terminal. Nothing was recorded.`,
      }
    );
  }
  const target = targetOf(checked);
  return ctx.store.write(tx => {
    const live = liveRun(tx);
    const run = live === null ? undefined : findRun(tx, live.id);
    if (run === undefined) {
      throw new LilCaddieError('There is no live run to record a waiver in.', {
        code: 'E_NOT_ACTIVE',
        hint: 'A waiver an agent records belongs to a run. Start one first. Nothing was recorded.',
      });
    }
    if (run.status !== 'active') {
      throw new LilCaddieError(`Run ${run.id} is ${run.status}, not active.`, {
        code: 'E_NOT_ACTIVE',
        hint: 'A waiver is recorded while the run is being worked on. It waits for a person now: end your turn. Nothing was recorded.',
      });
    }
    const {phase} = positionOf(ctx, run);
    assertTurn(ctx, run, phase);
    const waivable = phase.gates.filter(isWaivable).map(gate => gate.id);
    if (!waivable.includes(checked.gate)) {
      throw invalid(
        `The gate "${checked.gate}" of phase "${phase.id}" cannot have a finding waived.`,
        waivable.length === 0
          ? 'No gate of this phase reports its findings one by one. Fix what the gate reports. Nothing was recorded.'
          : `The gates of this phase that can: ${waivable.join(', ')}. Nothing was recorded.`
      );
    }
    const already = tx
      .select({id: waivers.id})
      .from(waivers)
      .where(and(eq(waivers.runId, run.id), eq(waivers.agent, true)))
      .limit(MAX_AGENT_WAIVERS_PER_RUN)
      .all().length;
    if (already >= MAX_AGENT_WAIVERS_PER_RUN) {
      throw invalid(
        `Run ${run.id} already holds ${MAX_AGENT_WAIVERS_PER_RUN} waivers recorded by an agent, which is the most a run may.`,
        'Fix the findings, or tell the user: a person can record a wider waiver. Nothing was recorded.'
      );
    }
    return insertWaiver(ctx, tx, checked, target, {
      agent: true,
      state: 'awaiting',
      runId: run.id,
    });
  });
}

function assertPerson(ctx: EngineContext, action: string): void {
  assertHuman(action);
  if (isAgentActor(ctx.actor)) {
    throw new LilCaddieError(`Refusing to ${action} as ${ctx.actor}.`, {
      code: 'E_HUMAN_ONLY',
      hint: 'This is a person’s to do, in their own terminal. Say what you would have waived and why, and end your turn. Nothing was recorded.',
    });
  }
}

/** Records a waiver as a person may: any scope, in force at once, in every run. */
export function recordHumanWaiver(
  ctx: EngineContext,
  input: WaiverInput
): WaiverRow {
  assertPerson(ctx, 'record a waiver that is in force at once');
  const checked = parseInput(waiverInputSchema, input, 'waiver');
  const target = targetOf(checked);
  const known = [...ctx.loops.values()].some(loop =>
    loop.phases.some(phase =>
      phase.gates.some(gate => gate.id === checked.gate)
    )
  );
  if (!known) {
    throw invalid(
      `No loop here has a gate "${checked.gate}".`,
      'Give the gate’s id as `lilcaddie status` or the loop file shows it. Nothing was recorded.'
    );
  }
  return ctx.store.write(tx =>
    insertWaiver(ctx, tx, checked, target, {
      agent: false,
      state: 'in-force',
      runId: null,
    })
  );
}

const SETTLEMENTS = {
  confirm: {
    from: 'awaiting',
    to: 'in-force',
    kind: 'waiver.confirmed',
    done: 'confirmed',
  },
  refuse: {
    from: 'awaiting',
    to: 'refused',
    kind: 'waiver.refused',
    done: 'refused',
  },
  revoke: {
    from: 'in-force',
    to: 'revoked',
    kind: 'waiver.revoked',
    done: 'revoked',
  },
} as const satisfies Record<
  WaiverAction,
  {
    readonly from: WaiverState;
    readonly to: WaiverState;
    readonly kind: EventKind;
    readonly done: string;
  }
>;

/** A person confirms or refuses a waiver an agent recorded, or revokes one in force. */
export function settleWaiver(
  ctx: EngineContext,
  id: string,
  action: WaiverAction
): WaiverRow {
  assertPerson(ctx, `${action} a waiver`);
  const {from, to, kind, done} = SETTLEMENTS[action];
  return ctx.store.write(tx => {
    const waiver = tx
      .select()
      .from(waivers)
      .where(sql`${waivers.id} = ${id}`)
      .get();
    if (waiver === undefined) {
      throw new LilCaddieError(`There is no waiver "${id}".`, {
        code: 'E_NOT_FOUND',
        hint: '`lilcaddie waivers` lists them with their ids.',
      });
    }
    if (waiver.state !== from) {
      throw invalid(
        `Waiver ${waiver.id} is ${waiver.state}, and only one that is ${from} can be ${done}.`,
        '`lilcaddie waivers` shows the state of each. Nothing was changed.'
      );
    }
    const event = emitHuman(
      ctx,
      tx,
      kind,
      {id: waiver.id, gate: waiver.gate, from, to},
      waiver.runId
    );
    return tx
      .update(waivers)
      .set({state: to, settledBy: ctx.actor, settledAt: event.createdAt})
      .where(eq(waivers.id, waiver.id))
      .returning()
      .get();
  });
}

/** The waivers a judging of this run counts: every one in force, and the run's own that still wait for a person. */
export function waiversInForce(
  conn: Conn,
  runId: WaiverRow['runId']
): WaiverMatch[] {
  return conn
    .select({
      id: waivers.id,
      gate: waivers.gate,
      scope: waivers.scope,
      rule: waivers.rule,
      file: waivers.file,
      text: waivers.text,
      path: waivers.path,
    })
    .from(waivers)
    .where(
      or(
        eq(waivers.state, 'in-force'),
        runId === null
          ? undefined
          : and(eq(waivers.state, 'awaiting'), eq(waivers.runId, runId))
      )
    )
    .orderBy(desc(waivers.eventSeq))
    .limit(MAX_WAIVERS_IN_FORCE)
    .all();
}

/** The ids of the waivers an agent recorded in this run that no person has settled. */
export function unconfirmedWaivers(
  conn: Conn,
  runId: NonNullable<WaiverRow['runId']>
): string[] {
  return conn
    .select({id: waivers.id})
    .from(waivers)
    .where(and(eq(waivers.state, 'awaiting'), eq(waivers.runId, runId)))
    .orderBy(waivers.eventSeq)
    .limit(MAX_AGENT_WAIVERS_PER_RUN)
    .all()
    .map(row => row.id);
}

/** The waivers agents recorded in runs still under way that no person has settled, oldest first. */
export function awaitingWaivers(conn: Conn): WaiverRow[] {
  return conn
    .select({waiver: waivers})
    .from(waivers)
    .innerJoin(runs, eq(runs.id, waivers.runId))
    .where(
      and(
        eq(waivers.state, 'awaiting'),
        inArray(runs.status, [...LIVE_STATUSES])
      )
    )
    .orderBy(waivers.eventSeq)
    .limit(MAX_WAIVERS_LISTED)
    .all()
    .map(row => row.waiver);
}

const usedSchema = z.object({waivers: z.array(z.string()).optional()});

/**
 * The ids of the waivers a gate result's kept evidence says its judging set findings aside under. None where it
 * names no waivers, or is not JSON: only evidence an earlier version cut to fit is not.
 */
export function usedWaivers(evidence: string): string[] {
  let stored: unknown;
  try {
    stored = JSON.parse(evidence);
  } catch {
    // Evidence is stored as JSON, its waivers kept before any text is cut; only an earlier version cut it mid-text, losing the ids.
    return [];
  }
  const parsed = usedSchema.safeParse(stored);
  return parsed.success ? (parsed.data.waivers ?? []) : [];
}

/** The latest judging of each gate named: when it was, and the waivers it set findings aside under. */
function latestUse(
  conn: Conn,
  gates: readonly string[]
): Map<string, {readonly seq: number; readonly used: ReadonlySet<string>}> {
  const latest = new Map<
    string,
    {readonly seq: number; readonly used: ReadonlySet<string>}
  >();
  for (const gate of new Set(gates)) {
    const row = conn
      .select({seq: gateResults.eventSeq, evidence: gateResults.evidence})
      .from(gateResults)
      .where(eq(gateResults.gate, gate))
      .orderBy(desc(gateResults.eventSeq), desc(gateResults.id))
      .limit(1)
      .get();
    if (row === undefined) continue;
    latest.set(gate, {seq: row.seq, used: new Set(usedWaivers(row.evidence))});
  }
  return latest;
}

/** Every waiver, newest first, each in force marked when the latest judging of its gate had no use for it. */
export function listWaivers(conn: Conn): WaiverList {
  const rows = conn
    .select()
    .from(waivers)
    .orderBy(desc(waivers.eventSeq))
    .limit(MAX_WAIVERS_LISTED + 1)
    .all();
  const shown = rows.slice(0, MAX_WAIVERS_LISTED);
  const latest = latestUse(
    conn,
    shown.map(waiver => waiver.gate)
  );
  return {
    waivers: shown.map(waiver => {
      const judged = latest.get(waiver.gate);
      return {
        ...waiver,
        unused:
          waiver.state === 'in-force' &&
          judged !== undefined &&
          judged.seq > waiver.eventSeq &&
          !judged.used.has(waiver.id),
      };
    }),
    more: rows.length > MAX_WAIVERS_LISTED,
  };
}
