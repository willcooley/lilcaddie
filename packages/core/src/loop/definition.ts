/**
 * Loop definitions: named, versioned, content-hashed sequences of phases with
 * exit gates.
 *
 * A definition is pure data. It arrives from outside (a file a developer or an
 * agent wrote), so it is parsed against the schemas below, never trusted or
 * cast. The schemas are the single source of truth: every type in this module
 * is derived from them.
 */
import {z} from 'zod';

import {
  LooprigError,
  NAME_PATTERN,
  canonicalJson,
  sha256,
} from '@looprig/shared';

/** Default and ceiling for how long one gate command may run. */
export const DEFAULT_GATE_TIMEOUT_MS = 10 * 60_000;
export const MAX_GATE_TIMEOUT_MS = 60 * 60_000;
/** Ceiling on a loop's own iteration budget. */
export const MAX_LOOP_ITERATIONS = 1_000;
/** Ceiling on retries a phase may ask for. */
export const MAX_PHASE_RETRIES = 20;

const OUTPUT_KEY_PATTERN = /^[a-z][a-zA-Z0-9_-]*$/;

function isValidRegExp(source: string): boolean {
  try {
    new RegExp(source);
    return true;
  } catch {
    // An invalid pattern is reported by the schema, with the field's path.
    return false;
  }
}

const nameSchema = z
  .string()
  .regex(
    NAME_PATTERN,
    'must be lowercase letters, digits and dashes, starting with a letter'
  );
const globSchema = z.string().min(1);
/** One glob or several; always normalized to an array. */
const globsSchema = z
  .union([globSchema, z.array(globSchema).min(1)])
  .transform(value => (typeof value === 'string' ? [value] : value));
const regexSourceSchema = z
  .string()
  .min(1)
  .refine(isValidRegExp, 'is not a valid regular expression');

/** Fields every gate accepts. */
const gateBase = {
  /** Stable id for results. Defaults to `<type>:<subject>`. */
  id: z.string().min(1).max(120).optional(),
  /** Replaces the default failure message sent to the agent. */
  message: z.string().min(1).optional(),
};

const commandGateSchema = z.strictObject({
  ...gateBase,
  type: z.literal('command'),
  run: z.string().min(1),
  expectExit: z.number().int().default(0),
  timeoutMs: z
    .number()
    .int()
    .positive()
    .max(MAX_GATE_TIMEOUT_MS)
    .default(DEFAULT_GATE_TIMEOUT_MS),
  /** Working directory, relative to the repository root. */
  cwd: z.string().min(1).optional(),
  tailLines: z.number().int().min(1).max(500).default(40),
});

const fileGateSchema = z.strictObject({
  ...gateBase,
  type: z.literal('file'),
  path: globsSchema,
  /** Pass when nothing matches, instead of when something does. */
  absent: z.boolean().default(false),
});

const grepGateSchema = z.strictObject({
  ...gateBase,
  type: z.literal('grep'),
  path: globsSchema,
  pattern: regexSourceSchema,
  flags: z
    .string()
    .regex(/^[imsu]*$/, 'may only contain the flags i, m, s and u')
    .default(''),
  absent: z.boolean().default(false),
});

/**
 * The gates that read only the repository, never a run's records. These are
 * the ones the orchestrator may use in a route condition.
 */
export const statelessGateSchema = z.discriminatedUnion('type', [
  commandGateSchema,
  fileGateSchema,
  grepGateSchema,
]);
export type StatelessGateSpec = z.infer<typeof statelessGateSchema>;

const gateSchema = z.discriminatedUnion('type', [
  commandGateSchema,
  fileGateSchema,
  grepGateSchema,
  z.strictObject({
    ...gateBase,
    type: z.literal('evidence'),
    kind: nameSchema,
    scope: z.enum(['phase', 'run']).default('phase'),
    min: z.number().int().min(1).default(1),
  }),
  z.strictObject({
    ...gateBase,
    type: z.literal('output'),
    key: z.string().regex(OUTPUT_KEY_PATTERN),
  }),
  z.strictObject({
    ...gateBase,
    type: z.literal('unchanged'),
    paths: globsSchema,
  }),
  z.strictObject({...gateBase, type: z.literal('approval')}),
  z.strictObject({
    ...gateBase,
    type: z.literal('artifact'),
    name: nameSchema,
  }),
  z.strictObject({
    ...gateBase,
    type: z.literal('custom'),
    /** Name of a gate registered with the engine. */
    name: nameSchema,
    options: z.record(z.string(), z.unknown()).default({}),
  }),
]);

const outputSpecSchema = z.strictObject({
  type: z.enum(['string', 'number', 'boolean']).default('string'),
  enum: z
    .array(z.union([z.string(), z.number(), z.boolean()]))
    .min(1)
    .optional(),
  pattern: regexSourceSchema.optional(),
  /** A required output is an implicit exit gate of its phase. */
  required: z.boolean().default(true),
  description: z.string().optional(),
});

const onFailSchema = z.strictObject({
  /** Failed gate evaluations allowed before `then` applies. */
  retry: z.number().int().min(0).max(MAX_PHASE_RETRIES).optional(),
  then: z
    .union([z.enum(['escalate', 'abort']), z.strictObject({goto: nameSchema})])
    .optional(),
});

const phaseSchema = z.strictObject({
  id: nameSchema,
  title: z.string().min(1).optional(),
  instructions: z.string().default(''),
  skill: nameSchema.optional(),
  gates: z.array(gateSchema).default([]),
  onFail: onFailSchema.optional(),
  /** Paths that must be byte-identical at phase exit to phase entry. */
  protect: z.array(globSchema).default([]),
  /** Artifacts rendered before this phase's gates are evaluated. */
  artifacts: z.array(nameSchema).default([]),
  outputs: z
    .record(z.string().regex(OUTPUT_KEY_PATTERN), outputSpecSchema)
    .default({}),
});

const loopSchema = z.strictObject({
  /** Lets an editor validate and complete the file. Ignored by looprig. */
  $schema: z.string().optional(),
  name: nameSchema,
  version: z
    .union([z.string().min(1), z.number()])
    .transform(String)
    .default('1'),
  description: z.string().default(''),
  budget: z
    .strictObject({
      maxIterations: z
        .number()
        .int()
        .positive()
        .max(MAX_LOOP_ITERATIONS)
        .optional(),
    })
    .default({}),
  phases: z.array(phaseSchema).min(1),
});

/** The JSON Schema of a loop file, as an editor would use it. */
export function loopJsonSchema(): unknown {
  return z.toJSONSchema(loopSchema, {io: 'input'});
}

type GateSpec = z.infer<typeof gateSchema>;
type PhaseSpec = z.infer<typeof phaseSchema>;
type LoopSpec = z.infer<typeof loopSchema>;

/** A gate after normalization: its id is always present. */
export type Gate = GateSpec & {readonly id: string};
export type GateType = Gate['type'];
/** The gate variant for one `type`, e.g. `GateOf<'command'>`. */
export type GateOf<T extends GateType> = Extract<Gate, {type: T}>;

export type OutputSpec = z.infer<typeof outputSpecSchema>;
export type OnFail = z.infer<typeof onFailSchema>;

export interface Phase extends Readonly<Omit<PhaseSpec, 'gates' | 'title'>> {
  readonly title: string;
  /** Declared gates, then implicit ones for required outputs and `protect`. */
  readonly gates: readonly Gate[];
}

export interface Loop extends Readonly<Omit<LoopSpec, 'phases' | '$schema'>> {
  readonly phases: readonly Phase[];
  /** Hash of everything that affects behaviour. A run records it. */
  readonly hash: string;
  /** Where the definition came from, for error messages. */
  readonly source: string;
}

/** Id of the implicit gate that enforces a phase's `protect` paths. */
export const PROTECT_GATE_ID = 'protect';

function defaultGateId(gate: GateSpec): string {
  switch (gate.type) {
    case 'command':
      return `command:${gate.run}`.slice(0, 120);
    case 'file':
      return `file:${gate.path.join(',')}`.slice(0, 120);
    case 'grep':
      return `grep:${gate.pattern}`.slice(0, 120);
    case 'evidence':
      return `evidence:${gate.kind}`;
    case 'output':
      return `output:${gate.key}`;
    case 'unchanged':
      return `unchanged:${gate.paths.join(',')}`.slice(0, 120);
    case 'approval':
      return 'approval';
    case 'artifact':
      return `artifact:${gate.name}`;
    case 'custom':
      return `custom:${gate.name}`;
  }
}

function definitionError(source: string, problem: string, hint: string): never {
  throw new LooprigError(`${source}: ${problem}`, {
    code: 'E_INVALID_DEFINITION',
    hint,
  });
}

/**
 * Checks a value against an output spec. Returns what is wrong, phrased to
 * follow the output's name ("must be a number, got …"), or null when valid.
 */
export function checkOutput(spec: OutputSpec, value: unknown): string | null {
  const shown = canonicalJson(value);
  if (typeof value !== spec.type) return `must be a ${spec.type}, got ${shown}`;
  if (spec.enum && !spec.enum.some(allowed => allowed === value)) {
    const allowed = spec.enum.map(v => canonicalJson(v)).join(', ');
    return `must be one of ${allowed}, got ${shown}`;
  }
  if (
    spec.pattern !== undefined &&
    typeof value === 'string' &&
    !new RegExp(spec.pattern).test(value)
  ) {
    return `must match /${spec.pattern}/, got ${shown}`;
  }
  return null;
}

function normalizePhase(spec: PhaseSpec, source: string): Phase {
  const where = `${source} phase "${spec.id}"`;
  const gates: Gate[] = spec.gates.map(gate => ({
    ...gate,
    id: gate.id ?? defaultGateId(gate),
  }));
  for (const [key, output] of Object.entries(spec.outputs)) {
    for (const allowed of output.enum ?? []) {
      if (typeof allowed !== output.type) {
        definitionError(
          where,
          `output "${key}" is declared as ${output.type} but its enum contains ${canonicalJson(allowed)}.`,
          `Make every enum value a ${output.type}, or change the output's type.`
        );
      }
    }
    if (output.pattern !== undefined && output.type !== 'string') {
      definitionError(
        where,
        `output "${key}" has a pattern but is a ${output.type}.`,
        'Patterns only apply to string outputs. Remove the pattern or set type: "string".'
      );
    }
    // Routing depends on required outputs, so their presence is a gate.
    if (output.required) {
      gates.push({type: 'output', key, id: `output:${key}`});
    }
  }
  if (spec.protect.length > 0) {
    gates.push({type: 'unchanged', paths: spec.protect, id: PROTECT_GATE_ID});
  }
  const seen = new Set<string>();
  for (const gate of gates) {
    if (seen.has(gate.id)) {
      definitionError(
        where,
        `two gates share the id "${gate.id}".`,
        'Give one of them an explicit, unique `id`. Gate results are recorded by id.'
      );
    }
    seen.add(gate.id);
    if (gate.type === 'output' && !(gate.key in spec.outputs)) {
      definitionError(
        where,
        `an output gate checks "${gate.key}", which the phase does not declare.`,
        `Declare it under outputs: { "${gate.key}": { type: "string" } }.`
      );
    }
  }
  return {...spec, title: spec.title ?? spec.id, gates};
}

/**
 * Parses and normalizes an untrusted loop definition.
 *
 * @param input The raw definition, e.g. the default export of a loop file.
 * @param source Where it came from, used to prefix every error.
 * @throws LooprigError `E_INVALID_DEFINITION` naming each problem and its fix.
 */
export function parseLoop(input: unknown, source: string): Loop {
  const parsed = loopSchema.safeParse(input);
  if (!parsed.success) {
    definitionError(
      source,
      `the loop definition is invalid.\n${z.prettifyError(parsed.error)}`,
      'Fix the fields listed above. A minimal loop is { name: "bugfix", phases: [{ id: "fix", gates: [{ type: "command", run: "npm test" }] }] }.'
    );
  }
  const spec = parsed.data;
  const phaseIds = new Set<string>();
  for (const phase of spec.phases) {
    if (phaseIds.has(phase.id)) {
      definitionError(
        source,
        `two phases share the id "${phase.id}".`,
        'Phase ids must be unique within a loop.'
      );
    }
    phaseIds.add(phase.id);
  }
  for (const phase of spec.phases) {
    const then = phase.onFail?.then;
    if (typeof then === 'object' && !phaseIds.has(then.goto)) {
      definitionError(
        source,
        `phase "${phase.id}" goes to unknown phase "${then.goto}" on failure.`,
        `Use one of: ${[...phaseIds].join(', ')}.`
      );
    }
  }
  const phases = spec.phases.map(phase => normalizePhase(phase, source));
  const behaviour = {
    name: spec.name,
    version: spec.version,
    description: spec.description,
    budget: spec.budget,
    phases,
  };
  return {
    ...behaviour,
    hash: sha256(canonicalJson(behaviour)).slice(0, 16),
    source,
  };
}
