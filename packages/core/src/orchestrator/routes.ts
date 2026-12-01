import {z} from 'zod';

import {
  LilCaddieError,
  NAME_PATTERN,
  canonicalJson,
  sha256,
} from '@lilcaddie/shared';

import {
  statelessGateSchema,
  type Loop,
  type StatelessGateSpec,
} from '../loop/definition.js';
import {RUN_STATUSES, type RunStatus} from '../store/schema.js';

export const ROUTE_DONE = '$done';
export const ROUTE_HALT = '$halt';
export const DEFAULT_MAX_HOPS = 12;
export const MAX_MAX_HOPS = 100;

const nameSchema = z.string().regex(NAME_PATTERN);
const scalarSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const statusesSchema = z
  .union([z.enum(RUN_STATUSES), z.array(z.enum(RUN_STATUSES)).min(1)])
  .transform((value): RunStatus[] =>
    typeof value === 'string' ? [value] : value
  );

const outputConditionSchema = z
  .strictObject({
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

const artifactConditionSchema = z.strictObject({
  artifact: nameSchema,
  exists: z.boolean().default(true),
});

const fileConditionSchema = z.strictObject({
  file: z.string().min(1),
  exists: z.boolean().default(true),
});

const runConditionSchema = z
  .strictObject({
    run: nameSchema,
    status: statusesSchema.optional(),
    atLeast: z.number().int().min(1).optional(),
    exists: z.boolean().optional(),
  })
  .refine(
    c =>
      [c.status, c.atLeast, c.exists].filter(test => test !== undefined)
        .length <= 1,
    'use only one of status, atLeast, exists'
  );

const lastConditionSchema = z.strictObject({
  last: nameSchema,
  status: statusesSchema.optional(),
});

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
  when: conditionSchema.default(true),
  to: z.string().min(1),
  goal: z.string().min(1).optional(),
  reason: z.string().min(1).optional(),
});

const orchestratorSchema = z.strictObject({
  $schema: z.string().optional(),
  routes: z.array(routeSchema).min(1),
  maxHops: z.number().int().min(1).max(MAX_MAX_HOPS).default(DEFAULT_MAX_HOPS),
});

export function orchestratorJsonSchema(): unknown {
  return z.toJSONSchema(orchestratorSchema, {io: 'input'});
}

export type Route = Readonly<z.infer<typeof routeSchema>>;

export interface Orchestrator {
  readonly routes: readonly Route[];
  readonly maxHops: number;
  readonly hash: string;
  readonly source: string;
}

export interface RoutingFacts {
  readonly runs: ReadonlyArray<{loop: string; status: RunStatus}>;
  readonly outputs: Readonly<Record<string, unknown>>;
  readonly artifacts: Readonly<
    Record<string, {readonly sha256: string; readonly valid: boolean}>
  >;
  readonly worktree: string | null;
  files(glob: string): readonly string[];
  gate(gate: StatelessGateSpec): Promise<boolean>;
}

export interface RouteTrace {
  readonly route: string;
  readonly to: string;
  readonly matched: boolean;
  readonly why: string;
}

function definitionError(source: string, problem: string, hint: string): never {
  throw new LilCaddieError(`${source}: ${problem}`, {
    code: 'E_INVALID_DEFINITION',
    hint,
  });
}

function loopsNamedIn(condition: Condition): string[] {
  if (typeof condition === 'boolean') return [];
  if ('all' in condition) return condition.all.flatMap(loopsNamedIn);
  if ('any' in condition) return condition.any.flatMap(loopsNamedIn);
  if ('not' in condition) return loopsNamedIn(condition.not);
  if ('run' in condition) return [condition.run];
  if ('last' in condition) return [condition.last];
  return [];
}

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
