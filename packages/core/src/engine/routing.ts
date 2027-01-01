import {and, asc, eq, sql} from 'drizzle-orm';
import {matchFiles} from '@lilcaddie/shared';
import {sendAfterRunMoved} from '../forward/send.js';
import {evaluateGates, gateExec, type GateContext} from '../loop/gates.js';
import {
  ROUTE_DONE,
  ROUTE_HALT,
  selectRoute,
  stateFingerprint,
  type RoutingFacts,
} from '../orchestrator/routes.js';
import {worktreeFingerprint} from '../orchestrator/worktree.js';
import {artifacts, events, runs, type CursorRow} from '../store/schema.js';
import {
  MAIN_CURSOR,
  assertTrusted,
  ROUTE_GATE_PHASE,
  fileMatches,
  findRun,
  isLive,
  keyedMemories,
  outputsFor,
  readCursor,
  requireLoop,
  type EngineContext,
  type RouteResult,
} from './context.js';
import {moveCursor} from './cursor.js';
import {beginRun} from './runs.js';

export async function routeNext(
  ctx: EngineContext,
  options: {cursorId?: string; dryRun?: boolean} = {}
): Promise<RouteResult> {
  const dryRun = options.dryRun === true;
  const cursor = readCursor(ctx, options.cursorId ?? MAIN_CURSOR);
  const current =
    cursor.runId === null
      ? null
      : (findRun(ctx.store.db, cursor.runId) ?? null);
  const unmoved = {to: null, route: null, traces: [], dryRun: true};
  const orchestrator = ctx.orchestrator;
  if (orchestrator === null) {
    return {
      ...unmoved,
      action: 'none',
      reason: 'No orchestrator is configured; loops are started explicitly.',
      run: current,
      cursor,
    };
  }
  if (cursor.status === 'done' || cursor.status === 'halted') {
    return {
      ...unmoved,
      action: cursor.status === 'done' ? 'done' : 'halt',
      route: cursor.route,
      reason: `${cursor.reason ?? `The cursor is ${cursor.status}.`} Reset the cursor to begin a new epoch.`,
      run: current,
      cursor,
    };
  }
  if (current !== null && isLive(current.status)) {
    return {
      ...unmoved,
      action: 'stay',
      reason: `Run ${current.id} (${current.loop}) is ${current.status}; the orchestrator routes only between runs.`,
      run: current,
      cursor,
    };
  }

  const unrun = {count: 0};
  if (!dryRun) assertTrusted(ctx);
  const facts = routingFacts(ctx, cursor, dryRun ? unrun : undefined);
  const {route, traces} = await selectRoute(orchestrator, facts);
  const fingerprint = stateFingerprint(facts);
  let target = route?.to ?? ROUTE_HALT;
  let reason =
    (route === null
      ? 'No route matched the current state.'
      : (route.reason ?? `Route "${route.id}" matched.`)) +
    (unrun.count === 0
      ? ''
      : ` (A dry run runs no command: ${unrun.count} condition(s) that need one were taken as not met, so the route really taken may differ.)`);
  if (route !== null && target !== ROUTE_DONE && target !== ROUTE_HALT) {
    if (cursor.hops >= orchestrator.maxHops) {
      target = ROUTE_HALT;
      reason = `Hop budget exhausted (${cursor.hops}/${orchestrator.maxHops}) before route "${route.id}".`;
    } else if (routeTakenFrom(ctx, cursor, route.id, fingerprint)) {
      target = ROUTE_HALT;
      reason = `No progress: route "${route.id}" was already taken from this exact state (${fingerprint}). Halting instead of looping.`;
    }
  }
  const routeId = route?.id ?? null;

  if (target === ROUTE_DONE || target === ROUTE_HALT) {
    const action: 'done' | 'halt' = target === ROUTE_DONE ? 'done' : 'halt';
    const decided = {action, to: null, route: routeId, reason, traces};
    if (dryRun) return {...decided, run: current, cursor, dryRun};
    const moved = ctx.store.write(tx =>
      moveCursor(
        ctx,
        tx,
        cursor,
        {
          status: action === 'done' ? 'done' : 'halted',
          reason,
          route: routeId,
        },
        {via: 'route', route: routeId, reason, fingerprint, traces}
      )
    );
    return {...decided, run: current, cursor: moved, dryRun};
  }

  const decided = {
    action: 'start',
    to: target,
    route: routeId,
    reason,
    traces,
  } as const;
  if (dryRun || route === null) {
    return {...decided, run: current, cursor, dryRun: true};
  }
  const run = beginRun(
    ctx,
    requireLoop(ctx, target),
    {cursorId: cursor.id, goal: route.goal},
    {
      routeId: route.id,
      reason,
      fingerprint,
      traces,
      expectVersion: cursor.version,
    }
  );
  const warnings = await sendAfterRunMoved(ctx);
  return {
    ...decided,
    run,
    cursor: readCursor(ctx, cursor.id),
    dryRun,
    ...(warnings.length === 0 ? {} : {warnings}),
  };
}

export function routingFacts(
  ctx: EngineContext,
  cursor: CursorRow,
  unrun?: {count: number}
): RoutingFacts {
  const {db} = ctx.store;
  const root = ctx.root;
  const epochRuns = db
    .select({id: runs.id, loop: runs.loop, status: runs.status})
    .from(runs)
    .innerJoin(
      events,
      and(eq(events.runId, runs.id), eq(events.kind, 'run.started'))
    )
    .where(
      and(eq(runs.cursorId, cursor.id), eq(runs.cursorEpoch, cursor.epoch))
    )
    .orderBy(asc(events.seq))
    .all();
  const recorded: Record<string, unknown> = {};
  const rendered: Record<string, {sha256: string; valid: boolean}> = {};
  for (const run of epochRuns) {
    for (const [key, value] of Object.entries(outputsFor(ctx, run.id))) {
      recorded[`${run.loop}.${key}`] = value;
      recorded[key] = value;
    }
    const rows = db
      .select()
      .from(artifacts)
      .where(eq(artifacts.runId, run.id))
      .orderBy(asc(artifacts.id))
      .all();
    for (const row of rows) {
      rendered[row.name] = {
        sha256: row.sha256,
        valid: fileMatches(root, row.path, row.sha256),
      };
    }
  }
  const exec = gateExec(root, ctx.definitions);
  const context: GateContext = {
    root,
    phase: ROUTE_GATE_PHASE,
    exec: (command, options) => {
      if (unrun === undefined) return exec(command, options);
      unrun.count++;
      return Promise.resolve({
        code: 1,
        timedOut: false,
        ran: false,
        output: '[not run: a dry run runs no command]',
      });
    },
    evidence: () => [],
    outputs: () => recorded,
    approvals: () => [],
    approvalProblems: () => [],
    artifact: () => null,
    phaseSnapshot: () => ({}),
    fingerprint: () => worktreeFingerprint(root),
    changes: () => null,
    runChanges: () => null,
    memories: prefix => keyedMemories(ctx.store.db, prefix, null),
    instructions: () => null,
    wrote: () => undefined,
  };
  return {
    runs: epochRuns.map(run => ({loop: run.loop, status: run.status})),
    outputs: recorded,
    artifacts: rendered,
    worktree: worktreeFingerprint(root),
    files: glob => matchFiles(root, glob),
    gate: async gate => {
      const [result] = await evaluateGates(context, [
        {...gate, id: 'route-gate'},
      ]);
      return result?.pass === true;
    },
  };
}

export function routeTakenFrom(
  ctx: EngineContext,
  cursor: CursorRow,
  routeId: string,
  fingerprint: string
): boolean {
  const field = (name: string) =>
    sql`json_extract(${events.payload}, ${`$.${name}`})`;
  const earlier = ctx.store.db
    .select({seq: events.seq})
    .from(events)
    .where(
      and(
        eq(events.kind, 'cursor.moved'),
        sql`${field('cursor')} = ${cursor.id}`,
        sql`${field('epoch')} = ${cursor.epoch}`,
        sql`${field('via')} = 'route'`,
        sql`${field('route')} = ${routeId}`,
        sql`${field('fingerprint')} = ${fingerprint}`
      )
    )
    .limit(1)
    .get();
  return earlier !== undefined;
}
