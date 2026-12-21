import {z} from 'zod';

import {explainIssues, schemaKeys} from './explain.js';

import {
  LilCaddieError,
  NAME_PATTERN,
  canonicalJson,
  describeValue,
  sha256,
} from '@lilcaddie/shared';

import {STANDARDS_STAGES} from '../standards/schema.js';

export const DEFAULT_GATE_TIMEOUT_MS = 10 * 60_000;
/** The most of a gate's evidence its result row keeps whole; longer evidence is cut, and is then no longer JSON. */
export const MAX_GATE_EVIDENCE_CHARS = 16_000;
export const MAX_GATE_TIMEOUT_MS = 60 * 60_000;
export const MAX_LOOP_ITERATIONS = 1_000;
export const MAX_PHASE_RETRIES = 20;

const OUTPUT_KEY_PATTERN = /^[a-z][a-zA-Z0-9_-]*$/;

function isValidRegExp(source: string): boolean {
  try {
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
    new RegExp(source);
    return true;
  } catch {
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
const globsSchema = z
  .union([globSchema, z.array(globSchema).min(1)])
  .transform(value => (typeof value === 'string' ? [value] : value));
const regexSourceSchema = z
  .string()
  .min(1)
  .refine(isValidRegExp, 'is not a valid regular expression');

export const GATE_MODES = ['enforce', 'observe'] as const;
export type GateMode = (typeof GATE_MODES)[number];

const gateBase = {
  id: z.string().min(1).max(120).optional(),
  message: z.string().min(1).optional(),
  mode: z.enum(GATE_MODES).optional(),
  /** Run after an edit as well, on the files just changed; the gate is still judged in full when the phase is. */
  quick: z.boolean().optional(),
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
  cwd: z.string().min(1).optional(),
  tailLines: z.number().int().min(1).max(500).default(40),
});

const fileGateSchema = z.strictObject({
  ...gateBase,
  type: z.literal('file'),
  path: globsSchema,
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
    observed: z.boolean().optional(),
    expectExit: z.number().int().optional(),
    fresh: z.boolean().optional(),
    rejectWeak: z.boolean().optional(),
    needsMethod: z.boolean().optional(),
    commands: z.array(z.string().trim().min(1)).min(1).optional(),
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
    name: nameSchema,
    options: z.record(z.string(), z.unknown()).default({}),
  }),
  z.strictObject({...gateBase, type: z.literal('instructed')}),
  z.strictObject({
    ...gateBase,
    type: z.literal('standards'),
    /** resolve: fix the obligations from the specification; enforce: run their checks; bindings and approved: try a binding on its samples. */
    stage: z.enum(STANDARDS_STAGES),
    /** The specification whose Capabilities section is read; it may use `{{outputs.<key>}}`. Needed by resolve and enforce. */
    spec: z.string().trim().min(1).max(500).optional(),
    /** When false, a project with no `.lilcaddie/standards/profile.json` has not taken up rule packs, and the gate passes saying so. */
    requireSetup: z.boolean().default(true),
  }),
]);

/** A path a reviewer's instructions name; it may use `{{outputs.<key>}}`. */
const reviewerPathSchema = z.string().trim().min(1).max(500);

/** Who reviews a phase's work, and from what: lilcaddie writes their instructions. */
const reviewerSchema = z.strictObject({
  template: nameSchema,
  spec: reviewerPathSchema,
  document: reviewerPathSchema,
  exclude: z.array(reviewerPathSchema).max(50).default([]),
});

const outputSpecSchema = z.strictObject({
  type: z.enum(['string', 'number', 'boolean']).default('string'),
  enum: z
    .array(z.union([z.string(), z.number(), z.boolean()]))
    .min(1)
    .optional(),
  pattern: regexSourceSchema.optional(),
  required: z.boolean().default(true),
  description: z.string().optional(),
});

const onFailSchema = z.strictObject({
  retry: z.number().int().min(0).max(MAX_PHASE_RETRIES).optional(),
  then: z
    .union([z.enum(['escalate', 'abort']), z.strictObject({goto: nameSchema})])
    .optional(),
});

const roleSchema = z.string().regex(/^[a-z0-9][a-z0-9._:-]{0,63}$/, {
  error:
    'must be an agent name or a part of one: lower-case letters, digits, ".", "_", ":" and "-", starting with a letter or a digit',
});

const phaseSchema = z.strictObject({
  id: nameSchema,
  title: z.string().min(1).optional(),
  instructions: z.string().default(''),
  skill: nameSchema.optional(),
  gates: z.array(gateSchema).default([]),
  onFail: onFailSchema.optional(),
  decisionsRequireApproval: z.boolean().optional(),
  protect: z.array(globSchema).default([]),
  allow: z.array(globSchema).min(1).optional(),
  by: roleSchema.optional(),
  apartFrom: z.array(nameSchema).min(1).optional(),
  artifacts: z.array(nameSchema).default([]),
  reviewer: reviewerSchema.optional(),
  outputs: z
    .record(z.string().regex(OUTPUT_KEY_PATTERN), outputSpecSchema)
    .default({}),
});

const loopSchema = z.strictObject({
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

export function loopJsonSchema(): unknown {
  return z.toJSONSchema(loopSchema, {io: 'input'});
}

type GateSpec = z.infer<typeof gateSchema>;
type PhaseSpec = z.infer<typeof phaseSchema>;
type LoopSpec = z.infer<typeof loopSchema>;

export type Gate = GateSpec & {readonly id: string};
export type GateType = Gate['type'];
export type GateOf<T extends GateType> = Extract<Gate, {type: T}>;

export type OutputSpec = z.infer<typeof outputSpecSchema>;
export type OnFail = z.infer<typeof onFailSchema>;
export type Reviewer = z.infer<typeof reviewerSchema>;

export interface Phase extends Readonly<Omit<PhaseSpec, 'gates' | 'title'>> {
  readonly title: string;
  readonly gates: readonly Gate[];
}

export interface Loop extends Readonly<Omit<LoopSpec, 'phases' | '$schema'>> {
  readonly phases: readonly Phase[];
  readonly hash: string;
  readonly source: string;
}

/** Whether a gate is run after an edit, on the files just changed. */
export function isQuickCheck(gate: Gate): gate is GateOf<'grep'> {
  return gate.quick === true && gate.type === 'grep' && gate.absent;
}

export const PROTECT_GATE_ID = 'protect';
export const ALLOW_GATE_ID = 'allow';
export const INVARIANT_GATE_ID = 'invariant';

export function normalizeCommand(command: string): string {
  return command.trim().replace(/\s+/g, ' ');
}

const SHELL_SEPARATORS = /&&|\|\||[;|\n]/;

const COMMAND_PREFIXES: readonly RegExp[] = [
  /^[({]\s*/,
  /^[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*)\s+/,
  /^(?:env|time|command|exec|nohup|sudo)\s+/,
  /^(?:sh|bash|zsh|dash)(?:\.exe)?(?:\s+-[A-Za-z]+)*\s+-[A-Za-z]*c\s+["']?/,
  /^(?:cmd(?:\.exe)?\s+\/c|(?:pwsh|powershell)(?:\.exe)?(?:\s+-\w+)*\s+-Command)\s+["']?/i,
];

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
  return command.replace(/[\s"')}]+$/, '');
}

export interface WantedRun {
  readonly kind: string;
  readonly command: string;
}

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

export type ObservableRun =
  | {
      readonly allowed: true;
      readonly cwd: string | undefined;
    }
  | {readonly allowed: false; readonly why: string; readonly hint: string};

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
      why: `Phase "${phase.id}" has no gate that asks lilcaddie to observe a command, so there is nothing for it to run.`,
      hint: 'Run the command yourself if you need its output, and record what you saw with evidence_add. lilcaddie runs only the commands a gate of the current phase names.',
    };
  }
  return {
    allowed: false,
    why: `Phase "${phase.id}" does not ask for \`${wanted}\` as observed evidence of kind "${kind}".`,
    hint: `It asks for: ${asked.join(', ')}. Run one of those, exactly as written, with its kind. lilcaddie runs only the commands a gate names; which commands those are is a person's decision, made in the loop file.`,
  };
}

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
    case 'instructed':
      return 'instructed';
    case 'standards':
      return `standards:${gate.stage}`;
  }
}

function definitionError(source: string, problem: string, hint: string): never {
  throw new LilCaddieError(`${source}: ${problem}`, {
    code: 'E_INVALID_DEFINITION',
    hint,
  });
}

export function checkOutput(spec: OutputSpec, value: unknown): string | null {
  const shown = describeValue(value);
  if (typeof value !== spec.type) return `must be a ${spec.type}, got ${shown}`;
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return `must be a finite number, got ${shown}`;
  }
  if (spec.enum && !spec.enum.some(allowed => allowed === value)) {
    const allowed = spec.enum.map(v => canonicalJson(v)).join(', ');
    return `must be one of ${allowed}, got ${shown}`;
  }
  if (
    spec.pattern !== undefined &&
    typeof value === 'string' &&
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
        'Give the gate another `id`. Invariants are set in .lilcaddie/config.json and apply to every phase.'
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
        gate.commands !== undefined ||
        gate.cwd !== undefined)
    ) {
      definitionError(
        where,
        `evidence gate "${gate.id}" sets expectExit, fresh, commands or cwd without "observed": true.`,
        'Those options describe a command lilcaddie ran. Add "observed": true, or remove them.'
      );
    }
    if (
      gate.type === 'evidence' &&
      gate.observed === true &&
      gate.needsMethod !== undefined
    ) {
      definitionError(
        where,
        `evidence gate "${gate.id}" sets needsMethod with "observed": true.`,
        'needsMethod asks how a record an agent reports was made: by a separate session, or by the one that wrote the work. A command lilcaddie ran itself has no such method. Remove needsMethod, or remove "observed": true.'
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
        'Add "commands": ["<the command>"], e.g. ["npm test"]. lilcaddie runs only commands a gate names, so that what it runs is chosen by whoever wrote the loop and not by the agent being checked.'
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

function loopKeys(): readonly string[] {
  knownKeys ??= schemaKeys(z.toJSONSchema(loopSchema, {io: 'input'}));
  return knownKeys;
}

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
  for (const phase of spec.phases) {
    if (
      phase.reviewer === undefined &&
      phase.gates.some(gate => gate.type === 'instructed')
    ) {
      definitionError(
        source,
        `phase "${phase.id}" has an "instructed" gate and no reviewer.`,
        'Give the phase a `reviewer` ({ template, spec, document }) saying what its instructions are written from, or remove the gate.'
      );
    }
  }
  for (const phase of spec.phases) {
    for (const other of phase.apartFrom ?? []) {
      if (other === phase.id || !phaseIds.has(other)) {
        definitionError(
          source,
          other === phase.id
            ? `phase "${phase.id}" is to be done apart from itself.`
            : `phase "${phase.id}" is to be done apart from unknown phase "${other}".`,
          `\`apartFrom\` names other phases of the loop: ${[...phaseIds].filter(id => id !== phase.id).join(', ')}.`
        );
      }
    }
  }
  const phases = spec.phases.map(phase => normalizePhase(phase, source));
  for (const phase of phases) {
    for (const gate of phase.gates) {
      if (gate.quick === true && !isQuickCheck(gate)) {
        definitionError(
          source,
          `gate "${gate.id}" of phase "${phase.id}" is marked quick, but only a grep gate with "absent": true can be judged from a list of files.`,
          'Remove `quick` from this gate, or make it a grep gate that wants its pattern absent.'
        );
      }
    }
  }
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
