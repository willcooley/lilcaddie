import {z} from 'zod';

import {explainIssues, schemaKeys} from './explain.js';

import {
  LilCaddieError,
  NAME_PATTERN,
  PROJECT_DIR,
  SKIP_DIRS,
  STATE_DIR,
  braceExpansions,
  canonicalJson,
  compileGlob,
  describeValue,
  hasGlobSyntax,
  isLilCaddieError,
  reachesOutsideRepository,
  sha256,
  withoutTrailing,
} from '@lilcaddie/shared';

import {STANDARDS_STAGES} from '../standards/schema.js';

export const DEFAULT_GATE_TIMEOUT_MS = 10 * 60_000;
/** The most of a gate's evidence its result row keeps whole; longer evidence is cut, and is then no longer JSON. */
export const MAX_GATE_EVIDENCE_CHARS = 16_000;
export const MAX_GATE_TIMEOUT_MS = 60 * 60_000;

/** The longest a Node timer waits. One set for longer goes off at once. */
export const LONGEST_TIMER_MS = 2 ** 31 - 1;

/**
 * The basis of a result whose gate judged nothing: it threw, was not registered, answered malformed, said it did not
 * evaluate, or passed because it does not apply.
 */
export const NOT_JUDGED = 'not-judged';

export const MAX_LOOP_ITERATIONS = 1_000;
export const MAX_PHASE_RETRIES = 20;

const OUTPUT_KEY_PATTERN = /^[a-z][a-zA-Z0-9_-]*$/;

function isValidRegExp(source: string, flags?: string): boolean {
  try {
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
    new RegExp(source, flags);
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

const MAX_MEANING_PATTERNS = 50;

const pathParts = (text: string): string[] => text.split(/[\\/]/);

/** Why the glob matcher would refuse a wildcard, or `undefined` where it reads it. */
function globRefusal(pattern: string): string | undefined {
  try {
    compileGlob(pattern);
    return undefined;
  } catch (error) {
    if (!isLilCaddieError(error)) throw error;
    return error.message;
  }
}

const REACHES_OUTSIDE =
  'reaches outside the repository: write a path or a pattern inside it, with no ".." part and no absolute path';

/** The folder lilcaddie keeps its state in, by its parts: its database changes with every call. */
const STATE_DIR_PARTS = STATE_DIR.split('/');

const UNDER_STATE = `names a file under "${STATE_DIR}", where lilcaddie keeps its state, which changes with every call: name a file of the project`;

/**
 * Whether a path, or one expansion of a wildcard, begins with the state
 * folder. A part holding `**` is not read here: it stands for any number of
 * folders, and the file walk passes over that one.
 */
function liesUnderState(text: string): boolean {
  const parts = pathParts(text).filter(part => part !== '.' && part !== '');
  return STATE_DIR_PARTS.every((name, index) => {
    const part = parts[index];
    if (part === undefined || part.includes('**')) return false;
    return hasGlobSyntax(part)
      ? compileGlob(part, {ignoreCase: true}).test(name)
      : part.toLowerCase() === name;
  });
}

const ODD_PART =
  'has a part that names a file in more than one way ("." or an empty part between two slashes, or a name ending in a dot or a space, or a short name such as "NAME~1"), which a match against it would miss: write each path once, as plainly as it is named';

// Windows reads `name.` and `name ` as `name`, and `NAME~1` as a long name: each would name a file the matcher never sees.
const SHORT_NAME = /~\d/;

/** Whether one expansion of a pattern names a part in a second way; a leading `./` is the one the matcher reads. */
function hasOddPart(text: string): boolean {
  const parts = pathParts(text.startsWith('./') ? text.slice(2) : text);
  return parts.some(
    part =>
      part === '' ||
      part === '.' ||
      ((part.endsWith('.') || part.endsWith(' ')) && part !== '..') ||
      SHORT_NAME.test(part)
  );
}

/** What is wrong with a pattern a loop names as files of the project, or `undefined` where nothing is. */
function projectPatternProblem(pattern: string): string | undefined {
  if (reachesOutsideRepository(pattern)) return REACHES_OUTSIDE;
  const expansions = hasGlobSyntax(pattern)
    ? braceExpansions(pattern)
    : [pattern];
  if (expansions.some(reachesOutsideRepository)) return REACHES_OUTSIDE;
  if (expansions.some(hasOddPart)) return ODD_PART;
  return undefined;
}

/** What is wrong with a pattern of the files an observed command writes, or `undefined` where nothing is. */
function writesPatternProblem(pattern: string): string | undefined {
  const problem = projectPatternProblem(pattern);
  if (problem !== undefined) return problem;
  if (hasGlobSyntax(pattern)) {
    const refused = globRefusal(pattern);
    if (refused !== undefined)
      return `is a wildcard that cannot be read: ${refused}`;
    if (braceExpansions(pattern).some(liesUnderState)) return UNDER_STATE;
  } else if (liesUnderState(pattern)) {
    return UNDER_STATE;
  }
  return undefined;
}

const writesSchema = globSchema.superRefine((pattern, ctx) => {
  const problem = writesPatternProblem(pattern);
  if (problem !== undefined) ctx.addIssue({code: 'custom', message: problem});
});

/** What is wrong with a meaning pattern, or `undefined` where nothing is. */
function meaningPatternProblem(pattern: string): string | undefined {
  const problem = projectPatternProblem(pattern);
  if (problem !== undefined) return problem;
  if (!hasGlobSyntax(pattern)) {
    return liesUnderState(pattern) ? UNDER_STATE : undefined;
  }
  const refused = globRefusal(pattern);
  if (refused !== undefined) {
    return `is a wildcard the file walk cannot read: ${refused}`;
  }
  const expansions = braceExpansions(pattern);
  if (expansions.some(liesUnderState)) return UNDER_STATE;
  const parts = expansions.map(pathParts);
  const skipped = parts.flat().find(part => SKIP_DIRS.has(part));
  if (skipped !== undefined) {
    return `has a wildcard under "${skipped}", a folder the file walk skips, so it would match nothing: name each file there by its path, with no wildcard`;
  }
  if (parts.some(each => each.find(part => part !== '.') === PROJECT_DIR)) {
    return `has a wildcard under "${PROJECT_DIR}", where lilcaddie keeps its own definitions, which already hold a run, and its state, which the file walk skips: name each file there by its path, with no wildcard`;
  }
  return undefined;
}

/** The project files a loop names because they decide what its gates mean. */
const meaningSchema = z
  .array(
    globSchema.superRefine((pattern, ctx) => {
      const problem = meaningPatternProblem(pattern);
      if (problem !== undefined)
        ctx.addIssue({code: 'custom', message: problem});
    })
  )
  .max(
    MAX_MEANING_PATTERNS,
    `may name at most ${MAX_MEANING_PATTERNS} patterns`
  )
  .default([]);

const regexSourceSchema = z
  .string()
  .min(1)
  .refine(source => isValidRegExp(source), 'is not a valid regular expression');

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

const grepGateSchema = z
  .strictObject({
    ...gateBase,
    type: z.literal('grep'),
    path: globsSchema,
    pattern: regexSourceSchema,
    flags: z
      .string()
      .regex(/^[imsu]*$/, 'may only contain the flags i, m, s and u')
      .default(''),
    absent: z.boolean().default(false),
  })
  .superRefine((gate, ctx) => {
    if (!isValidRegExp(gate.pattern, gate.flags)) {
      ctx.addIssue({
        code: 'custom',
        path: ['pattern'],
        message: `is not a valid regular expression with the flags "${gate.flags}"`,
      });
    }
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
    // The files a named command writes, which may change while it is observed: the loop's author names them, never the agent.
    writes: z.array(writesSchema).min(1).optional(),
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
  meaning: meaningSchema,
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
  return withoutTrailing(command, /[\s"')}]/);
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
      readonly writes: readonly string[];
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
        return {allowed: true, cwd: gate.cwd, writes: gate.writes ?? []};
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
  const order = [...phaseIds];
  spec.phases.forEach((phase, index) => {
    const then = phase.onFail?.then;
    if (typeof then !== 'object') return;
    if (!phaseIds.has(then.goto)) {
      definitionError(
        source,
        `phase "${phase.id}" goes to unknown phase "${then.goto}" on failure.`,
        `Use one of: ${order.join(', ')}.`
      );
    }
    // A failed phase sent forward would pass over the phases between, unjudged.
    if (order.indexOf(then.goto) > index) {
      definitionError(
        source,
        `phase "${phase.id}" goes to the later phase "${then.goto}" on failure.`,
        `A failed phase may go back to itself or to an earlier phase: ${order.slice(0, index + 1).join(', ')}.`
      );
    }
  });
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
    // Left out when empty, so a loop that names none keeps the hash its runs started with.
    ...(spec.meaning.length === 0 ? {} : {meaning: spec.meaning}),
    phases,
  };
  return {
    ...behaviour,
    meaning: spec.meaning,
    hash: sha256(canonicalJson(behaviour)).slice(0, 16),
    source,
  };
}
