/**
 * The orchestrator's routing rules.
 *
 * The orchestrator has one job: between runs, choose the next sequence from
 * what the store and the repository deterministically say. It never does
 * work, never asks a model, and never guesses.
 *
 * Routes are pure data: an ordered list where the first route whose condition
 * holds wins. A condition can read only recorded facts (see `RoutingFacts`),
 * so the same state always selects the same route, and a decision can be
 * explained without being taken.
 */
import {z} from 'zod';

import {
  LooprigError,
  NAME_PATTERN,
  canonicalJson,
  sha256,
} from '@looprig/shared';

import {
  statelessGateSchema,
  type Loop,
  type StatelessGateSpec,
} from '../loop/definition.js';
import {RUN_STATUSES, type RunStatus} from '../store/schema.js';

/** Route target meaning "the work is finished". */
export const ROUTE_DONE = '$done';
/** Route target meaning "stop; a human needs to look". */
export const ROUTE_HALT = '$halt';
/** Times the orchestrator may route within one epoch, unless overridden. */
export const DEFAULT_MAX_HOPS = 12;
export const MAX_MAX_HOPS = 100;

const nameSchema = z.string().regex(NAME_PATTERN);
const scalarSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const statusesSchema = z
  .union([z.enum(RUN_STATUSES), z.array(z.enum(RUN_STATUSES)).min(1)])
  .transform((value): RunStatus[] =>
    typeof value === 'string' ? [value] : value
  );

/** `{output: 'triage.kind', equals: 'bug'}` — a recorded output's value. */
const outputConditionSchema = z
  .strictObject({
    /** `<key>`, or `<loop>.<key>` to name the loop that recorded it. */
    output: z.string().min(1),
    equals: scalarSchema.optional(),
    in: z.array(scalarSchema).min(1).optional(),
    exists: z.boolean().optional(),
  })
  .refine(
    c =>
      [c.equals, c.in, c.exists].filter(test => test !== undefined).length <= 1,
    'use only one of equals, in, exists'
  );

/** `{artifact: 'run-report'}` — rendered this epoch and unedited on disk. */
const artifactConditionSchema = z.strictObject({
  artifact: nameSchema,
  exists: z.boolean().default(true),
});

/** `{file: 'docs/adr/*.md'}` — a file matching the glob exists. */
const fileConditionSchema = z.strictObject({
  file: z.string().min(1),
  exists: z.boolean().default(true),
});

/** `{run: 'bugfix', status: 'completed'}` — the latest run of a loop. */
const runConditionSchema = z
  .strictObject({
    run: nameSchema,
    status: statusesSchema.optional(),
    /** At least this many runs of the loop this epoch. */
    atLeast: z.number().int().min(1).optional(),
    exists: z.boolean().optional(),
  })
  .refine(
    c =>
      [c.status, c.atLeast, c.exists].filter(test => test !== undefined)
        .length <= 1,
    'use only one of status, atLeast, exists'
  );

/** `{last: 'bugfix', status: 'failed'}` — the most recent run of any loop. */
const lastConditionSchema = z.strictObject({
  last: nameSchema,
  status: statusesSchema.optional(),
});

/** `{gate: {type: 'command', run: 'npm test'}}` — a stateless check. */
const gateConditionSchema = z.strictObject({
  gate: statelessGateSchema,
  pass: z.boolean().default(true),
});

type LeafCondition =
  | boolean
  | z.infer<typeof outputConditionSchema>
  | z.infer<typeof artifactConditionSchema>
  | z.infer<typeof fileConditionSchema>
  | z.infer<typeof runConditionSchema>
  | z.infer<typeof lastConditionSchema>
  | z.infer<typeof gateConditionSchema>;

/**
 * A routing condition. The combinators make the type recursive, which zod
 * cannot infer, so this one type is written by hand; every leaf is still
 * derived from its schema, and `conditionSchema` is checked against it.
 */
export type Condition =
  | LeafCondition
  | {readonly all: readonly Condition[]}
  | {readonly any: readonly Condition[]}
  | {readonly not: Condition};

const conditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.boolean(),
    z.strictObject({all: z.array(conditionSchema).min(1)}),
    z.strictObject({any: z.array(conditionSchema).min(1)}),
    z.strictObject({not: conditionSchema}),
    outputConditionSchema,
    artifactConditionSchema,
    fileConditionSchema,
    runConditionSchema,
    lastConditionSchema,
    gateConditionSchema,
  ])
);

const routeSchema = z.strictObject({
  id: nameSchema,
  /** Omitted means "always": a catch-all, normally the last route. */
  when: conditionSchema.default(true),
  /** A loop name, `$done` or `$halt`. */
  to: z.string().min(1),
  /** Goal for the run this route starts. Defaults to the cursor's goal. */
  goal: z.string().min(1).optional(),
  /** Why this route exists; recorded with every move it causes. */
  reason: z.string().min(1).optional(),
});

const orchestratorSchema = z.strictObject({
  /** Lets an editor validate and complete the file. Ignored by looprig. */
  $schema: z.string().optional(),
  routes: z.array(routeSchema).min(1),
  maxHops: z.number().int().min(1).max(MAX_MAX_HOPS).default(DEFAULT_MAX_HOPS),
});

/** The JSON Schema of `orchestrator.json`, as an editor would use it. */
export function orchestratorJsonSchema(): unknown {
  return z.toJSONSchema(orchestratorSchema, {io: 'input'});
}

export type Route = Readonly<z.infer<typeof routeSchema>>;

export interface Orchestrator {
  readonly routes: readonly Route[];
  readonly maxHops: number;
  /** Hash of the routing rules. Recorded with every move. */
  readonly hash: string;
  readonly source: string;
}

/** What routing may read. The engine fills it from the store and the repo. */
export interface RoutingFacts {
  /** Runs in the cursor's current epoch, oldest first. */
  readonly runs: ReadonlyArray<{loop: string; status: RunStatus}>;
  /**
   * Outputs recorded this epoch, as `<loop>.<key>` and as `<key>`. Where two
   * runs recorded the same key, the later run's value is the one kept.
   */
  readonly outputs: Readonly<Record<string, unknown>>;
  /** Artifacts rendered this epoch, and whether the file is still unedited. */
  readonly artifacts: Readonly<
    Record<string, {readonly sha256: string; readonly valid: boolean}>
  >;
  /** Fingerprint of the working tree, or null when it cannot be taken. */
  readonly worktree: string | null;
  files(glob: string): readonly string[];
  gate(gate: StatelessGateSpec): Promise<boolean>;
}

/** One route's evaluation, kept so a decision can be explained later. */
export interface RouteTrace {
  readonly route: string;
  readonly to: string;
  readonly matched: boolean;
  /** What the condition saw, e.g. `output triage.kind="bug"`. */
  readonly why: string;
}

function definitionError(source: string, problem: string, hint: string): never {
  throw new LooprigError(`${source}: ${problem}`, {
    code: 'E_INVALID_DEFINITION',
    hint,
  });
}

/** Every loop name a condition refers to, so typos are caught at load. */
function loopsNamedIn(condition: Condition): string[] {
  if (typeof condition === 'boolean') return [];
  if ('all' in condition) return condition.all.flatMap(loopsNamedIn);
  if ('any' in condition) return condition.any.flatMap(loopsNamedIn);
  if ('not' in condition) return loopsNamedIn(condition.not);
  if ('run' in condition) return [condition.run];
  if ('last' in condition) return [condition.last];
  return [];
}

/**
 * Parses untrusted routing rules and checks them against the known loops.
 *
 * @throws LooprigError `E_INVALID_DEFINITION` naming each problem and its fix.
 */
export function parseOrchestrator(
  input: unknown,
  loops: ReadonlyMap<string, Loop>,
  source: string
): Orchestrator {
  const parsed = orchestratorSchema.safeParse(input);
  if (!parsed.success) {
    definitionError(
      source,
      `the routing rules are invalid.\n${z.prettifyError(parsed.error)}`,
      'Fix the fields listed above. A minimal orchestrator is { routes: [{ id: "start", to: "<loop>" }] }.'
    );
  }
  const {routes, maxHops} = parsed.data;
  const known = [...loops.keys()].sort().join(', ') || '(none)';
  const ids = new Set<string>();
  for (const route of routes) {
    if (ids.has(route.id)) {
      definitionError(
        source,
        `two routes share the id "${route.id}".`,
        'Route ids must be unique; moves are recorded by route id.'
      );
    }
    ids.add(route.id);
    if (
      route.to !== ROUTE_DONE &&
      route.to !== ROUTE_HALT &&
      !loops.has(route.to)
    ) {
      definitionError(
        source,
        `route "${route.id}" goes to unknown loop "${route.to}".`,
        `Use a known loop (${known}), "${ROUTE_DONE}" or "${ROUTE_HALT}".`
      );
    }
    for (const name of loopsNamedIn(route.when)) {
      if (!loops.has(name)) {
        definitionError(
          source,
          `route "${route.id}" has a condition on unknown loop "${name}".`,
          `Known loops: ${known}. A condition on a loop that does not exist can never be true.`
        );
      }
    }
  }
  return {
    routes,
    maxHops,
    hash: sha256(canonicalJson({routes, maxHops})).slice(0, 16),
    source,
  };
}

interface Evaluation {
  readonly value: boolean;
  readonly why: string;
}

/** Evaluates one condition against the facts. Combinators short-circuit. */
export async function evaluateCondition(
  condition: Condition,
  facts: RoutingFacts
): Promise<Evaluation> {
  if (typeof condition === 'boolean') {
    return {value: condition, why: condition ? 'always' : 'never'};
  }
  if ('all' in condition) {
    const seen: string[] = [];
    for (const part of condition.all) {
      const result = await evaluateCondition(part, facts);
      seen.push(result.why);
      if (!result.value) return {value: false, why: `all(${seen.join(' & ')})`};
    }
    return {value: true, why: `all(${seen.join(' & ')})`};
  }
  if ('any' in condition) {
    const seen: string[] = [];
    for (const part of condition.any) {
      const result = await evaluateCondition(part, facts);
      seen.push(result.why);
      if (result.value) return {value: true, why: `any(${seen.join(' | ')})`};
    }
    return {value: false, why: `any(${seen.join(' | ')})`};
  }
  if ('not' in condition) {
    const result = await evaluateCondition(condition.not, facts);
    return {value: !result.value, why: `not(${result.why})`};
  }
  if ('output' in condition) {
    const isSet = Object.hasOwn(facts.outputs, condition.output);
    const actual: unknown = isSet ? facts.outputs[condition.output] : undefined;
    const shown = isSet ? canonicalJson(actual) : 'unset';
    const same = (expected: unknown): boolean =>
      isSet && canonicalJson(actual) === canonicalJson(expected);
    let value: boolean;
    if (condition.equals !== undefined) value = same(condition.equals);
    else if (condition.in !== undefined) value = condition.in.some(same);
    else value = isSet === (condition.exists ?? true);
    return {value, why: `output ${condition.output}=${shown}`};
  }
  if ('artifact' in condition) {
    const record = Object.hasOwn(facts.artifacts, condition.artifact)
      ? facts.artifacts[condition.artifact]
      : undefined;
    const present = record?.valid === true;
    const state =
      record === undefined ? 'absent' : record.valid ? 'present' : 'edited';
    return {
      value: present === condition.exists,
      why: `artifact ${condition.artifact} ${state}`,
    };
  }
  if ('file' in condition) {
    const count = facts.files(condition.file).length;
    return {
      value: count > 0 === condition.exists,
      why: `file ${condition.file} ×${count}`,
    };
  }
  if ('run' in condition) {
    const runs = facts.runs.filter(run => run.loop === condition.run);
    const latest = runs.at(-1);
    let value: boolean;
    if (condition.status !== undefined) {
      value = latest !== undefined && condition.status.includes(latest.status);
    } else if (condition.atLeast !== undefined) {
      value = runs.length >= condition.atLeast;
    } else {
      value = (latest !== undefined) === (condition.exists ?? true);
    }
    return {
      value,
      why:
        latest === undefined
          ? `run ${condition.run} never`
          : `run ${condition.run} ${latest.status} ×${runs.length}`,
    };
  }
  if ('last' in condition) {
    const latest = facts.runs.at(-1);
    const value =
      latest?.loop === condition.last &&
      (condition.status === undefined ||
        condition.status.includes(latest.status));
    return {
      value,
      why:
        latest === undefined
          ? 'last none'
          : `last ${latest.loop}:${latest.status}`,
    };
  }
  const passed = await facts.gate(condition.gate);
  return {
    value: passed === condition.pass,
    why: `gate ${condition.gate.type} ${passed ? 'passed' : 'failed'}`,
  };
}

/**
 * Picks the first route whose condition holds. Routes after it are not
 * evaluated, so a later route's gate command never runs needlessly.
 */
export async function selectRoute(
  orchestrator: Orchestrator,
  facts: RoutingFacts
): Promise<{route: Route | null; traces: RouteTrace[]}> {
  const traces: RouteTrace[] = [];
  for (const route of orchestrator.routes) {
    const result = await evaluateCondition(route.when, facts);
    traces.push({
      route: route.id,
      to: route.to,
      matched: result.value,
      why: result.why,
    });
    if (result.value) return {route, traces};
  }
  return {route: null, traces};
}

/**
 * Fingerprint of everything routing depends on except run history: outputs,
 * artifacts and the working tree. Taking the same route from the same
 * fingerprint twice means nothing changed in between — a no-progress cycle.
 */
export function stateFingerprint(facts: RoutingFacts): string {
  const artifacts = Object.fromEntries(
    Object.entries(facts.artifacts).map(([name, record]) => [
      name,
      record.valid ? record.sha256 : null,
    ])
  );
  return sha256(
    canonicalJson({
      outputs: facts.outputs,
      artifacts,
      worktree: facts.worktree,
    })
  ).slice(0, 16);
}
