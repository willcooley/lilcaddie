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

import {explainIssues, schemaKeys} from './explain.js';

import {
  LooprigError,
  NAME_PATTERN,
  canonicalJson,
  describeValue,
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
    // Compiled only to learn whether it is valid; it is never run here.
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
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

/**
 * How a gate's result is used. `enforce` (the default) blocks the phase when
 * the gate fails. `observe` evaluates and records the gate exactly the same
 * but never blocks: it is how a new gate's false-positive rate is measured
 * before it is trusted to stop work.
 */
export const GATE_MODES = ['enforce', 'observe'] as const;
export type GateMode = (typeof GATE_MODES)[number];

/**
 * Fields every gate accepts.
 *
 * A field added here must be optional and have no default. A default would
 * appear in every normalized gate, change every loop's hash, and so strand
 * every run in progress when looprig is upgraded.
 */
const gateBase = {
  /** Stable id for results. Defaults to `<type>:<subject>`. */
  id: z.string().min(1).max(120).optional(),
  /** Replaces the default failure message sent to the agent. */
  message: z.string().min(1).optional(),
  /** Absent means `enforce`. */
  mode: z.enum(GATE_MODES).optional(),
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
    /**
     * Count only evidence looprig observed itself: a command it ran, whose
     * exit code it saw. Evidence the agent merely reported does not count.
     */
    observed: z.boolean().optional(),
    /** With `observed`: the exit code a counted run must have. Absent: 0. */
    expectExit: z.number().int().optional(),
    /**
     * With `observed`: whether a counted run must be of the working tree as
     * it is now, so an edit after the run makes it stale. Absent: true.
     */
    fresh: z.boolean().optional(),
    /**
     * With `observed`: refuse a run that proves little, such as one that
     * executed no tests. Absent: such a run counts, with a caveat.
     */
    rejectWeak: z.boolean().optional(),
    /**
     * With `observed`, and required by it: the commands whose run this gate
     * asks for. They are the only commands looprig will observe for the
     * phase, and only a run of exactly one of them counts, so `true` exiting
     * 0 does not stand in for the tests. A person writes them here; an agent
     * never chooses what looprig runs. The pre-tool hook also sends an agent
     * that starts one of them in its own shell back to run it through
     * looprig.
     */
    commands: z.array(z.string().trim().min(1)).min(1).optional(),
    /**
     * With `observed`: the directory the commands are run in, relative to
     * the repository root. Absent: the root. Named here, and not by whoever
     * asks for the run, so that a command cannot be pointed at a directory
     * made to answer for it.
     */
    cwd: z.string().min(1).optional(),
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
  z.strictObject({
    ...gateBase,
    type: z.literal('scope'),
    /** The only paths that may change while the phase is worked on. */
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
  /**
   * The only paths that may change during the phase: the inverse of
   * `protect`. Optional with no default, so a loop that does not use it
   * hashes as it always did.
   */
  allow: z.array(globSchema).min(1).optional(),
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
/** Id of the implicit gate that enforces a phase's `allow` paths. */
export const ALLOW_GATE_ID = 'allow';
/**
 * Id of the gate result for the project's invariants. It is not a gate of any
 * loop: the engine judges it for every phase of every run, so a loop file
 * cannot leave it out. A loop may not use the id for a gate of its own.
 */
export const INVARIANT_GATE_ID = 'invariant';

/** A command line with its whitespace settled, for comparing two of them. */
export function normalizeCommand(command: string): string {
  return command.trim().replace(/\s+/g, ' ');
}

/** Where one command ends and the next begins in a shell line. */
const SHELL_SEPARATORS = /&&|\|\||[;|\n]/;

/** What may stand in front of a command without being it. */
const COMMAND_PREFIXES: readonly RegExp[] = [
  // An opening bracket or brace: `(npm test)`, `{ npm test; }`.
  /^[({]\s*/,
  // Variables set for this command only: `CI=1 npm test`.
  /^[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*)\s+/,
  // Words that run the command that follows them.
  /^(?:env|time|command|exec|nohup|sudo)\s+/,
  // A shell asked to run a line: `sh -c "npm test"`, `bash -lc 'npm test'`.
  /^(?:sh|bash|zsh|dash)(?:\.exe)?(?:\s+-[A-Za-z]+)*\s+-[A-Za-z]*c\s+["']?/,
  /^(?:cmd(?:\.exe)?\s+\/c|(?:pwsh|powershell)(?:\.exe)?(?:\s+-\w+)*\s+-Command)\s+["']?/i,
];

/** One part of a shell line, down to the command it runs. */
function bareCommand(part: string): string {
  let command = normalizeCommand(part);
  for (let stripped = true; stripped;) {
    stripped = false;
    for (const prefix of COMMAND_PREFIXES) {
      const rest = command.replace(prefix, '');
      if (rest !== command) {
        command = rest;
        stripped = true;
      }
    }
  }
  // What closed a quote or bracket opened in front of it.
  return command.replace(/[\s"')}]+$/, '');
}

/** A run a phase wants looprig to observe, found in a shell line. */
export interface WantedRun {
  /** The evidence kind the gate asks for. */
  readonly kind: string;
  /** The command exactly as the gate names it. */
  readonly command: string;
}

/**
 * Finds, in a shell line an agent is about to run, a command that a gate of
 * the phase wants looprig to observe (an evidence gate's `commands`).
 *
 * The line is not parsed as a shell would. It is split at `&&`, `||`, `;`,
 * `|` and newlines, and each part has what commonly stands in front of a
 * command taken off: variable assignments, `env`, `time` and the like, an
 * opening bracket, and a shell asked to run a quoted line (`sh -c "..."`).
 * A part that is then the command, or starts with it and goes on with
 * arguments, is a hit. A run already going through looprig starts with
 * `looprig`, so it is never one, and a command merely mentioned (`echo`,
 * a commit message) is not at the start of its part.
 *
 * This is a courtesy to the agent, not the check: a line written to get
 * past it only reaches the gate, which counts nothing looprig did not run.
 *
 * @returns null when no part of the line is a wanted run.
 */
export function wantedRunIn(
  phase: {readonly gates: readonly GateSpec[]},
  shellLine: string
): WantedRun | null {
  const parts = shellLine.split(SHELL_SEPARATORS).map(bareCommand);
  for (const gate of phase.gates) {
    if (gate.type !== 'evidence' || gate.observed !== true) continue;
    for (const declared of gate.commands ?? []) {
      const command = normalizeCommand(declared);
      if (
        parts.some(part => part === command || part.startsWith(`${command} `))
      ) {
        return {kind: gate.kind, command};
      }
    }
  }
  return null;
}

/** A run looprig may observe for a phase, or why it may not. */
export type ObservableRun =
  | {
      readonly allowed: true;
      /** Where the gate says the command runs; undefined is the root. */
      readonly cwd: string | undefined;
    }
  | {readonly allowed: false; readonly why: string; readonly hint: string};

/**
 * Says whether looprig may run `command` as observed evidence of `kind` for
 * a phase: only when a gate of the phase asks for observed evidence of that
 * kind and names that command. What looprig runs for an agent is therefore
 * always a command a person wrote into the loop, in the directory they
 * named, never one the agent composed.
 */
export function observableRun(
  phase: {readonly id: string; readonly gates: readonly GateSpec[]},
  kind: string,
  command: string
): ObservableRun {
  const wanted = normalizeCommand(command);
  const asked: string[] = [];
  for (const gate of phase.gates) {
    if (gate.type !== 'evidence' || gate.observed !== true) continue;
    for (const declared of gate.commands ?? []) {
      const named = normalizeCommand(declared);
      if (gate.kind === kind && named === wanted) {
        return {allowed: true, cwd: gate.cwd};
      }
      asked.push(`\`${named}\` (kind ${gate.kind})`);
    }
  }
  if (asked.length === 0) {
    return {
      allowed: false,
      why: `Phase "${phase.id}" has no gate that asks looprig to observe a command, so there is nothing for it to run.`,
      hint: 'Run the command yourself if you need its output, and record what you saw with evidence_add. looprig runs only the commands a gate of the current phase names.',
    };
  }
  return {
    allowed: false,
    why: `Phase "${phase.id}" does not ask for \`${wanted}\` as observed evidence of kind "${kind}".`,
    hint: `It asks for: ${asked.join(', ')}. Run one of those, exactly as written, with its kind. looprig runs only the commands a gate names; which commands those are is a person's decision, made in the loop file.`,
  };
}

/** Whether a failing result of this gate blocks its phase. */
export function isEnforced(gate: {
  readonly mode?: GateMode | undefined;
}): boolean {
  return gate.mode !== 'observe';
}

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
    case 'scope':
      return `scope:${gate.paths.join(',')}`.slice(0, 120);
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
  const shown = describeValue(value);
  if (typeof value !== spec.type) return `must be a ${spec.type}, got ${shown}`;
  if (typeof value === 'number' && !Number.isFinite(value)) {
    // NaN is a `number` to typeof, and would be stored as null.
    return `must be a finite number, got ${shown}`;
  }
  if (spec.enum && !spec.enum.some(allowed => allowed === value)) {
    const allowed = spec.enum.map(v => canonicalJson(v)).join(', ');
    return `must be one of ${allowed}, got ${shown}`;
  }
  if (
    spec.pattern !== undefined &&
    typeof value === 'string' &&
    // The pattern is the loop file's, which a person owns; it was checked to
    // be a valid expression when the file was loaded.
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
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
  if (spec.allow !== undefined) {
    gates.push({type: 'scope', paths: spec.allow, id: ALLOW_GATE_ID});
  }
  const seen = new Set<string>();
  for (const gate of gates) {
    if (gate.id === INVARIANT_GATE_ID) {
      definitionError(
        where,
        `a gate uses the id "${INVARIANT_GATE_ID}", which is reserved for the project's invariants.`,
        'Give the gate another `id`. Invariants are set in .looprig/config.json and apply to every phase.'
      );
    }
    if (gate.type === 'approval' && gate.mode === 'observe') {
      definitionError(
        where,
        'an approval gate is in observe mode, where it would never wait for anyone.',
        'Remove `mode` from the approval gate, or remove the gate.'
      );
    }
    if (
      gate.type === 'evidence' &&
      gate.observed !== true &&
      (gate.expectExit !== undefined ||
        gate.fresh !== undefined ||
        gate.rejectWeak !== undefined ||
        gate.commands !== undefined ||
        gate.cwd !== undefined)
    ) {
      definitionError(
        where,
        `evidence gate "${gate.id}" sets expectExit, fresh, rejectWeak, commands or cwd without "observed": true.`,
        'Those options describe a command looprig ran. Add "observed": true, or remove them.'
      );
    }
    if (
      gate.type === 'evidence' &&
      gate.observed === true &&
      gate.commands === undefined
    ) {
      definitionError(
        where,
        `evidence gate "${gate.id}" asks for observed evidence without naming the commands it wants run.`,
        'Add "commands": ["<the command>"], e.g. ["npm test"]. looprig runs only commands a gate names, so that what it runs is chosen by whoever wrote the loop and not by the agent being checked.'
      );
    }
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

let knownKeys: readonly string[] | undefined;

/** Every key a loop file may hold, anywhere in it: what a typo is near to. */
function loopKeys(): readonly string[] {
  knownKeys ??= schemaKeys(z.toJSONSchema(loopSchema, {io: 'input'}));
  return knownKeys;
}

/**
 * Parses and normalizes an untrusted loop definition.
 *
 * @param input The raw definition, e.g. the default export of a loop file.
 * @param source Where it came from, used to prefix every error.
 * @param text The file's text, when it came from one: with it each problem
 *     is given the line it is on.
 * @throws LooprigError `E_INVALID_DEFINITION` naming each problem and its fix.
 */
export function parseLoop(input: unknown, source: string, text?: string): Loop {
  const parsed = loopSchema.safeParse(input);
  if (!parsed.success) {
    definitionError(
      source,
      `the loop definition is invalid.\n${explainIssues(parsed.error, {input, text, keys: loopKeys()})}`,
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
