import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  LilCaddieError,
  assertNever,
  errorChain,
  inSandbox,
  isDirectory,
  isInside,
  stripBom,
} from '@lilcaddie/shared';

import {
  parseArtifactTemplate,
  type ArtifactTemplate,
} from '../artifact/artifact.js';
import {
  Engine,
  loadApprovers,
  loadSigner,
  type Approver,
  type Invariants,
  type Signer,
} from '../engine/engine.js';
import {loopJsonSchema, parseLoop, type Loop} from '../loop/definition.js';
import {
  ALWAYS_SHOWN,
  DECISION_RUNS,
  MAX_DECISION_RUNS,
  type DecisionRuns,
} from '../memory/decay.js';
import {sendWaiting} from '../forward/send.js';
import type {GateRegistry} from '../loop/gates.js';
import {DEFAULT_POLICY, type Policy} from '../loop/policy.js';
import {
  orchestratorJsonSchema,
  parseOrchestrator,
  type Orchestrator,
} from '../orchestrator/routes.js';
import {hashGateFiles, loadCustomGates} from './custom_gates.js';
import {openStore, type Store} from '../store/store.js';
import {PROJECT_DIR, findProjectRoot, resolveStoreFile} from './locate.js';
import {notify} from './notify.js';
import {sandboxTrustProblem, trustProblem} from './trust.js';
import {MAX_CLAIMED, MAX_CLAIMED_CEILING} from '../work/work.js';

export const GUARD_MODES = ['enforce', 'monitor'] as const;
export type GuardMode = (typeof GUARD_MODES)[number];

const DECISION_RUNS_ACCEPTED = `Expected a whole number from 0 to ${MAX_DECISION_RUNS}, or "${ALWAYS_SHOWN}".`;

const MAX_SETUP_COMMANDS = 10;
const MAX_SETUP_COMMAND_CHARS = 1_000;
const MAX_COPIED_FILES = 20;
const MIN_SETUP_MINUTES = 1;
const MAX_SETUP_MINUTES = 60;
const SETUP_MINUTES = 15;

/** A path that names a file inside the repository: relative, and never climbing out of it. */
function staysInside(file: string): boolean {
  const slashed = file.replaceAll('\\', '/');
  if (path.posix.isAbsolute(slashed) || path.win32.isAbsolute(file)) {
    return false;
  }
  const normal = path.posix.normalize(slashed);
  return normal !== '..' && !normal.startsWith('../');
}

const SETUP_MINUTES_ACCEPTED = `Expected a whole number from ${MIN_SETUP_MINUTES} to ${MAX_SETUP_MINUTES} minutes.`;

const preparationSchema = z.strictObject({
  setup: z
    .array(
      z
        .string()
        .min(1)
        .max(MAX_SETUP_COMMAND_CHARS, {
          error: `A command is at most ${MAX_SETUP_COMMAND_CHARS} characters.`,
        })
    )
    .max(MAX_SETUP_COMMANDS, {
      error: `There are at most ${MAX_SETUP_COMMANDS} commands.`,
    })
    .default([]),
  copy: z
    .array(
      z
        .string()
        .min(1)
        .superRefine((file, ctx) => {
          if (!staysInside(file)) {
            ctx.addIssue({
              code: 'custom',
              message: `"${file}" is not a path inside the repository.`,
            });
          }
        })
    )
    .max(MAX_COPIED_FILES, {
      error: `There are at most ${MAX_COPIED_FILES} files to copy.`,
    })
    .default([]),
  minutes: z
    .number({error: SETUP_MINUTES_ACCEPTED})
    .int({error: SETUP_MINUTES_ACCEPTED})
    .min(MIN_SETUP_MINUTES, {error: SETUP_MINUTES_ACCEPTED})
    .max(MAX_SETUP_MINUTES, {error: SETUP_MINUTES_ACCEPTED})
    .default(SETUP_MINUTES),
});

/** What makes a new checkout ready: commands run in it, and ignored files copied into it. */
export type Preparation = Readonly<z.infer<typeof preparationSchema>>;

const NO_PREPARATION: Preparation = {
  setup: [],
  copy: [],
  minutes: SETUP_MINUTES,
};

/** Whether a preparation states any command to run or file to copy. */
export function hasPreparation(preparation: Preparation): boolean {
  return preparation.setup.length > 0 || preparation.copy.length > 0;
}

const configSchema = z.strictObject({
  $schema: z.string().optional(),
  policy: z
    .strictObject({
      retry: z.number().int().min(0).max(20),
      then: z.enum(['escalate', 'abort']),
      maxIterations: z.number().int().min(1).max(1_000),
      minConfidence: z.number().min(0).max(1),
      oneWayRequiresApproval: z.boolean(),
      decisionsRequireApproval: z.boolean(),
      stallAfter: z.number().int().min(0).max(20),
      maxTokens: z.number().int().min(0).max(10_000_000_000),
    })
    .partial()
    .default({}),
  invariants: z
    .strictObject({
      protect: z.array(z.string().min(1)).default([]),
    })
    .default({protect: []}),
  record: z
    .strictObject({
      prompts: z.boolean().default(true),
    })
    .default({prompts: true}),
  work: z
    .strictObject({
      maxClaimed: z
        .number()
        .int()
        .min(1)
        .max(MAX_CLAIMED_CEILING)
        .default(MAX_CLAIMED),
    })
    .default({maxClaimed: MAX_CLAIMED}),
  checkout: z
    .strictObject({
      oneWriter: z.boolean().default(false),
    })
    .default({oneWriter: false}),
  guard: z
    .strictObject({
      mode: z.enum(GUARD_MODES).default('enforce'),
    })
    .default({mode: 'enforce'}),
  memory: z
    .strictObject({
      decisionRuns: z
        .union(
          [
            z
              .number({error: DECISION_RUNS_ACCEPTED})
              .int({error: DECISION_RUNS_ACCEPTED})
              .min(0, {error: DECISION_RUNS_ACCEPTED})
              .max(MAX_DECISION_RUNS, {error: DECISION_RUNS_ACCEPTED}),
            z.literal(ALWAYS_SHOWN),
          ],
          {error: DECISION_RUNS_ACCEPTED}
        )
        .default(DECISION_RUNS),
    })
    .default({decisionRuns: DECISION_RUNS}),
  worktree: preparationSchema.default(NO_PREPARATION),
});

export interface RecordSettings {
  readonly prompts: boolean;
}

const artifactFileSchema = z.strictObject({
  $schema: z.string().optional(),
  output: z.string().min(1),
  template: z.string().min(1),
  description: z.string().optional(),
});

export const DEFINITION_KINDS = [
  'loop',
  'orchestrator',
  'artifact',
  'config',
] as const;
export type DefinitionKind = (typeof DEFINITION_KINDS)[number];

export function definitionJsonSchema(kind: DefinitionKind): unknown {
  switch (kind) {
    case 'loop':
      return loopJsonSchema();
    case 'orchestrator':
      return orchestratorJsonSchema();
    case 'artifact':
      return z.toJSONSchema(artifactFileSchema, {io: 'input'});
    case 'config':
      return z.toJSONSchema(configSchema, {io: 'input'});
    default:
      return assertNever(kind, 'definition kind');
  }
}

export interface Project {
  readonly root: string;
  readonly storeFile: string;
  readonly loops: ReadonlyMap<string, Loop>;
  readonly orchestrator: Orchestrator | null;
  readonly artifacts: ReadonlyMap<string, ArtifactTemplate>;
  readonly policy: Policy;
  readonly invariants: Invariants;
  readonly record: RecordSettings;
  readonly maxClaimed: number;
  readonly oneWriter: boolean;
  readonly guardMode: GuardMode;
  readonly decisionRuns: DecisionRuns;
  readonly preparation: Preparation;
  readonly approvers: readonly Approver[];
  readonly gates: GateRegistry;
  readonly gateFiles: Readonly<Record<string, string>>;
}

export interface OpenProject {
  readonly project: Project;
  readonly engine: Engine;
  close(): void;
}

function jsonFilesIn(directory: string): string[] {
  if (!isDirectory(directory)) return [];
  return fs
    .readdirSync(directory, {withFileTypes: true})
    .filter(entry => entry.isFile() && entry.name.endsWith('.json'))
    .map(entry => entry.name)
    .sort();
}

function readJson(file: string, label: string): unknown {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw new LilCaddieError(
      `${label}: cannot be read (${errorChain(error)}).`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'Check that the file exists and is readable.',
        cause: error,
      }
    );
  }
  try {
    return JSON.parse(stripBom(text)) as unknown;
  } catch (error) {
    throw new LilCaddieError(
      `${label}: is not valid JSON (${errorChain(error)}).`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'Fix the syntax. Definitions are plain JSON: no comments, no trailing commas.',
        cause: error,
      }
    );
  }
}

function invalid(label: string, error: z.ZodError, hint: string): never {
  throw new LilCaddieError(`${label}: is invalid.\n${z.prettifyError(error)}`, {
    code: 'E_INVALID_DEFINITION',
    hint,
  });
}

function loadLoop(file: string, label: string): Loop {
  let text: string;
  try {
    text = stripBom(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new LilCaddieError(
      `${label}: cannot be read (${errorChain(error)}).`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'Check that the file exists and is readable.',
        cause: error,
      }
    );
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new LilCaddieError(
      `${label}: is not valid JSON (${errorChain(error)}).`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'Fix the syntax. Definitions are plain JSON: no comments, no trailing commas.',
        cause: error,
      }
    );
  }
  return parseLoop(value, label, text);
}

function loadLoops(directory: string): Map<string, Loop> {
  const loops = new Map<string, Loop>();
  const loopsDir = path.join(directory, 'loops');
  for (const name of jsonFilesIn(loopsDir)) {
    const label = `${PROJECT_DIR}/loops/${name}`;
    const loop = loadLoop(path.join(loopsDir, name), label);
    const existing = loops.get(loop.name);
    if (existing !== undefined) {
      throw new LilCaddieError(
        `${label}: defines loop "${loop.name}", which ${existing.source} already defines.`,
        {
          code: 'E_INVALID_DEFINITION',
          hint: 'Loop names must be unique across files. Rename one.',
        }
      );
    }
    loops.set(loop.name, loop);
  }
  return loops;
}

function loadArtifacts(directory: string): Map<string, ArtifactTemplate> {
  const templates = new Map<string, ArtifactTemplate>();
  const outputs = new Map<string, string>();
  const artifactsDir = path.join(directory, 'artifacts');
  for (const file of jsonFilesIn(artifactsDir)) {
    const label = `${PROJECT_DIR}/artifacts/${file}`;
    const parsed = artifactFileSchema.safeParse(
      readJson(path.join(artifactsDir, file), label)
    );
    if (!parsed.success) {
      invalid(
        label,
        parsed.error,
        'An artifact file is { "output": "docs/{{run.id}}.md", "template": "run-report.md" }.'
      );
    }
    const claimedBy = outputs.get(parsed.data.output);
    if (claimedBy !== undefined) {
      throw new LilCaddieError(
        `${label}: writes to "${parsed.data.output}", which ${claimedBy} already writes to.`,
        {
          code: 'E_INVALID_DEFINITION',
          hint: 'Give each artifact its own output path; one would silently replace the other.',
        }
      );
    }
    outputs.set(parsed.data.output, label);
    const bodyFile = path.resolve(artifactsDir, parsed.data.template);
    if (!isInside(artifactsDir, bodyFile)) {
      throw new LilCaddieError(
        `${label}: template "${parsed.data.template}" is outside ${PROJECT_DIR}/artifacts/.`,
        {
          code: 'E_INVALID_DEFINITION',
          hint: 'Keep the template body next to its JSON file.',
        }
      );
    }
    let body: string;
    try {
      body = stripBom(fs.readFileSync(bodyFile, 'utf8'));
    } catch (error) {
      throw new LilCaddieError(
        `${label}: template "${parsed.data.template}" cannot be read (${errorChain(error)}).`,
        {
          code: 'E_INVALID_DEFINITION',
          hint: `Create ${PROJECT_DIR}/artifacts/${parsed.data.template}.`,
          cause: error,
        }
      );
    }
    const template = parseArtifactTemplate(
      {
        name: file.slice(0, -'.json'.length),
        output: parsed.data.output,
        body,
        description: parsed.data.description,
      },
      label
    );
    templates.set(template.name, template);
  }
  return templates;
}

export function loadProject(start: string): Project {
  const root = findProjectRoot(start);
  const directory = path.join(root, PROJECT_DIR);

  let policy = DEFAULT_POLICY;
  let invariants: Invariants = {protect: []};
  let record: RecordSettings = {prompts: true};
  let maxClaimed: number = MAX_CLAIMED;
  let oneWriter = false;
  let guardMode: GuardMode = 'enforce';
  let decisionRuns: DecisionRuns = DECISION_RUNS;
  let preparation: Preparation = NO_PREPARATION;
  const configFile = path.join(directory, 'config.json');
  if (fs.existsSync(configFile)) {
    const label = `${PROJECT_DIR}/config.json`;
    const parsed = configSchema.safeParse(readJson(configFile, label));
    if (!parsed.success) {
      invalid(
        label,
        parsed.error,
        'config.json is { "policy": { "retry": 3 } }.'
      );
    }
    policy = {...DEFAULT_POLICY, ...parsed.data.policy};
    invariants = parsed.data.invariants;
    record = parsed.data.record;
    maxClaimed = parsed.data.work.maxClaimed;
    oneWriter = parsed.data.checkout.oneWriter;
    guardMode = parsed.data.guard.mode;
    decisionRuns = parsed.data.memory.decisionRuns;
    preparation = parsed.data.worktree;
  }

  const loops = loadLoops(directory);
  const orchestratorFile = path.join(directory, 'orchestrator.json');
  const orchestrator = fs.existsSync(orchestratorFile)
    ? parseOrchestrator(
        readJson(orchestratorFile, `${PROJECT_DIR}/orchestrator.json`),
        loops,
        `${PROJECT_DIR}/orchestrator.json`
      )
    : null;

  return {
    root,
    storeFile: resolveStoreFile(root),
    loops,
    orchestrator,
    artifacts: loadArtifacts(directory),
    policy,
    invariants,
    record,
    maxClaimed,
    oneWriter,
    guardMode,
    decisionRuns,
    preparation,
    approvers: loadApprovers(directory),
    gates: loadCustomGates(directory),
    gateFiles: hashGateFiles(directory),
  };
}

export function openProject(
  start: string,
  options: {
    readonly actor?: string | undefined;
    readonly gates?: GateRegistry | undefined;
    readonly signer?: (() => Signer | null) | undefined;
    readonly requireTrust?: boolean | undefined;
    readonly createStore?: boolean | undefined;
  } = {}
): OpenProject {
  const project = loadProject(start);
  const store: Store = openStore(
    options.createStore === false && !fs.existsSync(project.storeFile)
      ? ':memory:'
      : project.storeFile
  );
  try {
    const engine = new Engine({
      store,
      root: project.root,
      loops: project.loops,
      gates: {...project.gates, ...options.gates},
      policy: project.policy,
      maxClaimed: project.maxClaimed,
      decisionRuns: project.decisionRuns,
      invariants: project.invariants,
      approvers: project.approvers,
      signer: options.signer ?? (() => loadSigner()),
      gateFiles: () => hashGateFiles(path.join(project.root, PROJECT_DIR)),
      ...(options.requireTrust === true
        ? {untrusted: () => trustProblem(project.root), notify}
        : {}),
      // Handed in whether or not trust is required: nothing is sent until a person agreed to the files.
      trustProblem: () =>
        inSandbox()
          ? sandboxTrustProblem(project.root)
          : trustProblem(project.root),
      sendRecords: sendWaiting,
      actor: options.actor,
      orchestrator: project.orchestrator ?? undefined,
      artifacts: project.artifacts,
    });
    return {
      project,
      engine,
      close: () => {
        store.close();
      },
    };
  } catch (error) {
    store.close();
    throw error;
  }
}
