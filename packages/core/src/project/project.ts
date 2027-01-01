import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  LilCaddieError,
  assertNever,
  errorChain,
  inSandbox,
  isDirectory,
  linkOnTheWay,
  stripBom,
  toPosix,
} from '@lilcaddie/shared';

import {
  parseArtifactTemplate,
  type ArtifactTemplate,
} from '../artifact/artifact.js';
import {DESIGN_FORMATS, type DesignSettings} from '../design/index.js';
import {
  APPROVERS_FILE,
  Engine,
  loadSigner,
  parseApprovers,
  type Approver,
  type EngineOptions,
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
import type {CustomGate, GateRegistry} from '../loop/gates.js';
import {sendWaiting} from '../forward/send.js';
import {DEFAULT_POLICY, type Policy} from '../loop/policy.js';
import {
  orchestratorJsonSchema,
  parseOrchestrator,
  type Orchestrator,
} from '../orchestrator/routes.js';
import {loadCustomGates} from './custom_gates.js';
import {GATES_DIR, gateHashes, type GateFiles} from './gate_modules.js';
import {openStore, type Store} from '../store/store.js';
import {PROJECT_DIR, findProjectRoot, resolveStoreFile} from './locate.js';
import {notify} from './notify.js';
import {
  agreementProblem,
  linkRefused,
  loadedProblem,
  sandboxTrustProblem,
  takeDefinitions,
  trustProblem,
  type HashedDefinitions,
  type TakenDefinitions,
} from './trust.js';
import {MAX_CLAIMED, MAX_CLAIMED_CEILING} from '../work/work.js';

export const GUARD_MODES = ['enforce', 'monitor'] as const;
export type GuardMode = (typeof GUARD_MODES)[number];
const DEFAULT_GUARD_MODE: GuardMode = 'enforce';

const DECISION_RUNS_ACCEPTED = `Expected a whole number from 0 to ${MAX_DECISION_RUNS}, or "${ALWAYS_SHOWN}".`;

const MAX_SETUP_COMMANDS = 10;
const MAX_SETUP_COMMAND_CHARS = 1_000;
const MAX_COPIED_FILES = 20;
const MIN_SETUP_MINUTES = 1;
const MAX_SETUP_MINUTES = 60;
const SETUP_MINUTES = 15;

/** A path that names a file inside the folder it starts from: relative, and never climbing out of it. */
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
      mode: z.enum(GUARD_MODES).default(DEFAULT_GUARD_MODE),
    })
    .default({mode: DEFAULT_GUARD_MODE}),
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
  design: z
    .strictObject({
      file: z
        .string()
        .refine(file => staysInside(file) && /[^/\\]\.css$/i.test(file), {
          error: 'Name a .css file inside the repository, as src/theme.css.',
        }),
      format: z.enum(DESIGN_FORMATS).default('css'),
    })
    .optional(),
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
  /** What the project was made from, as an agreement knows it. */
  readonly definitions: HashedDefinitions;
}

type SessionGates = Pick<Project, 'gates' | 'gateFiles'>;

/** The gates of a project as they are on disk now. */
export function gatesOnDisk(root: string): SessionGates {
  const files = gateFilesOf(
    path.join(root, PROJECT_DIR),
    takeDefinitions(root)
  );
  return {gates: loadCustomGates(files), gateFiles: gateHashes(files)};
}

/**
 * The gates of a session. Where a person's agreement is asked for, they are
 * those that were loaded, and no others. Where none is, they are read again
 * each time their hashes are asked for, so that a gate whose change was
 * accepted is judged by as it was accepted.
 */
function gatesOfSession(
  project: Project,
  isAsked: boolean
): Pick<EngineOptions, 'gates' | 'gateFiles'> {
  if (isAsked) {
    return {gates: project.gates, gateFiles: () => project.gateFiles};
  }
  let current: SessionGates = project;
  const gates = Object.entries(project.gates).map(
    ([name, loaded]): [string, CustomGate] => [
      name,
      (context, gate) => (current.gates[name] ?? loaded)(context, gate),
    ]
  );
  return {
    gates: Object.fromEntries(gates),
    gateFiles: () => {
      current = gatesOnDisk(project.root);
      return current.gateFiles;
    },
  };
}

export interface OpenProject {
  readonly project: Project;
  readonly engine: Engine;
  close(): void;
}

const LOOPS_FOLDER = 'loops/';
const ARTIFACTS_FOLDER = 'artifacts/';
const CONFIG_FILE = 'config.json';
const ORCHESTRATOR_FILE = 'orchestrator.json';

function labelOf(file: string): string {
  return `${PROJECT_DIR}/${file}`;
}

/** Refuses a project where a folder or a file of settings it is made from is a link, which was not looked into. */
function assertNoneLinked({
  linkedFolders,
  linkedFiles,
}: TakenDefinitions): void {
  const [folder] = linkedFolders;
  if (folder !== undefined) throw linkRefused(labelOf(folder), 'folder');
  const [file] = linkedFiles;
  if (file !== undefined) throw linkRefused(labelOf(file), 'file');
}

/** Refuses a definition that is a link: it is no part of what was taken, and would be passed over without a word. */
function assertNoLinks(
  directory: string,
  folder: string,
  extension: string
): void {
  const absolute = path.join(directory, folder);
  if (!isDirectory(absolute)) return;
  const link = fs
    .readdirSync(absolute, {withFileTypes: true})
    .find(entry => entry.isSymbolicLink() && entry.name.endsWith(extension));
  if (link !== undefined) {
    throw linkRefused(labelOf(`${folder}${link.name}`), 'file');
  }
}

/** The files of this kind directly in a folder, those that could not be read included. */
function definedIn(
  {bytes, failures}: TakenDefinitions,
  folder: string,
  extension: string
): string[] {
  return [...bytes.keys(), ...failures.keys()]
    .filter(
      file =>
        file.startsWith(folder) &&
        file.endsWith(extension) &&
        !file.slice(folder.length).includes('/')
    )
    .sort();
}

function textOf(taken: TakenDefinitions, file: string): string {
  const content = taken.bytes.get(file);
  if (content !== undefined) return stripBom(content.toString('utf8'));
  const cause = taken.failures.get(file);
  throw new LilCaddieError(
    `${labelOf(file)}: cannot be read (${errorChain(cause)}).`,
    {
      code: 'E_INVALID_DEFINITION',
      hint: 'Check that the file exists and is readable.',
      cause,
    }
  );
}

function parseJson(text: string, label: string): unknown {
  try {
    return JSON.parse(text) as unknown;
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

/** The JSON of a file directly under `.lilcaddie/`, or null where it is not there. */
function settingsIn(
  taken: TakenDefinitions,
  file: string
): {readonly json: unknown} | null {
  return taken.bytes.has(file) || taken.failures.has(file)
    ? {json: parseJson(textOf(taken, file), labelOf(file))}
    : null;
}

function invalid(label: string, error: z.ZodError, hint: string): never {
  throw new LilCaddieError(`${label}: is invalid.\n${z.prettifyError(error)}`, {
    code: 'E_INVALID_DEFINITION',
    hint,
  });
}

/** The settings in `config.json`, or the defaults where it is not among what was taken. */
function configIn(taken: TakenDefinitions): z.infer<typeof configSchema> {
  const settings = settingsIn(taken, CONFIG_FILE);
  const parsed = configSchema.safeParse(settings === null ? {} : settings.json);
  if (!parsed.success) {
    invalid(
      labelOf(CONFIG_FILE),
      parsed.error,
      'config.json is { "policy": { "retry": 3 } }.'
    );
  }
  return parsed.data;
}

/**
 * The mode `config.json` gives the guard, also where the rest of the project cannot be loaded: `enforce` where that
 * file is missing, a link, unreadable or invalid.
 */
export function guardModeOf(root: string): GuardMode {
  try {
    return configIn(takeDefinitions(root)).guard.mode;
  } catch {
    // Whoever loads the project is told of the fault; until it is mended the guard is as strict as it can be.
    return DEFAULT_GUARD_MODE;
  }
}

/** Where a project wants the CSS of its theme, or null where its `config.json` does not say. */
export function designSettingsOf(root: string): DesignSettings | null {
  return configIn(takeDefinitions(root)).design ?? null;
}

function loadLoops(taken: TakenDefinitions): Map<string, Loop> {
  const loops = new Map<string, Loop>();
  for (const file of definedIn(taken, LOOPS_FOLDER, '.json')) {
    const label = labelOf(file);
    const text = textOf(taken, file);
    const loop = parseLoop(parseJson(text, label), label, text);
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

/** The text of an artifact's template, from the file its `template` names. */
function templateText(
  directory: string,
  taken: TakenDefinitions,
  template: string,
  label: string
): string {
  const artifactsDir = path.join(directory, ARTIFACTS_FOLDER);
  const absolute = path.resolve(artifactsDir, template);
  const relative = path.relative(artifactsDir, absolute);
  if (relative === '' || !staysInside(relative)) {
    throw new LilCaddieError(
      `${label}: template "${template}" is outside ${labelOf(ARTIFACTS_FOLDER)}.`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'Keep the template body next to its JSON file.',
      }
    );
  }
  const inFolder = (file: string): string =>
    `${ARTIFACTS_FOLDER}${toPosix(file)}`;
  const named = inFolder(relative);
  let link: string | null;
  let found = named;
  try {
    link = linkOnTheWay(artifactsDir, relative);
    if (link === null && !taken.bytes.has(named)) {
      // Windows finds a file by its name in other letters too.
      found = inFolder(
        path.relative(
          fs.realpathSync.native(artifactsDir),
          fs.realpathSync.native(absolute)
        )
      );
      if (taken.failures.has(found)) throw taken.failures.get(found);
    }
  } catch (error) {
    throw new LilCaddieError(
      `${label}: template "${template}" cannot be read (${errorChain(error)}).`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: `Create ${labelOf(`${ARTIFACTS_FOLDER}${template}`)}.`,
        cause: error,
      }
    );
  }
  if (link !== null) {
    const what = `${label}: template "${template}"`;
    const linked = inFolder(link);
    throw linked === named
      ? linkRefused(what, 'file')
      : linkRefused(`${what}: ${labelOf(linked)}`, 'folder');
  }
  if (taken.bytes.has(found)) return textOf(taken, found);
  throw new LilCaddieError(
    `${label}: template "${template}" is not among the files a person agrees to.`,
    {
      code: 'E_INVALID_DEFINITION',
      hint: 'Keep the template body next to its JSON file.',
    }
  );
}

function loadArtifacts(
  directory: string,
  taken: TakenDefinitions
): Map<string, ArtifactTemplate> {
  const templates = new Map<string, ArtifactTemplate>();
  const outputs = new Map<string, string>();
  for (const file of definedIn(taken, ARTIFACTS_FOLDER, '.json')) {
    const label = labelOf(file);
    const parsed = artifactFileSchema.safeParse(
      parseJson(textOf(taken, file), label)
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
    const body = templateText(directory, taken, parsed.data.template, label);
    const template = parseArtifactTemplate(
      {
        name: file.slice(ARTIFACTS_FOLDER.length, -'.json'.length),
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

/** The files of the gates folder among what was taken. */
function gateFilesOf(directory: string, taken: TakenDefinitions): GateFiles {
  const folder = `${GATES_DIR}/`;
  for (const file of taken.failures.keys()) {
    if (file.startsWith(folder)) textOf(taken, file);
  }
  return {
    directory: path.join(directory, GATES_DIR),
    bytes: new Map(
      [...taken.bytes]
        .filter(([file]) => file.startsWith(folder))
        .map(([file, content]) => [file.slice(folder.length), content])
    ),
  };
}

/** Makes a project from its definitions, each file of which is read once: what an agreement is asked for is what was loaded. */
export function loadProject(start: string): Project {
  const root = findProjectRoot(start);
  const directory = path.join(root, PROJECT_DIR);
  const taken = takeDefinitions(root);
  assertNoneLinked(taken);
  assertNoLinks(directory, LOOPS_FOLDER, '.json');
  assertNoLinks(directory, ARTIFACTS_FOLDER, '.json');
  assertNoLinks(directory, `${GATES_DIR}/`, '.mjs');

  const config = configIn(taken);
  const loops = loadLoops(taken);
  const routes = settingsIn(taken, ORCHESTRATOR_FILE);
  const orchestrator =
    routes === null
      ? null
      : parseOrchestrator(routes.json, loops, labelOf(ORCHESTRATOR_FILE));
  const approversText = taken.bytes.get(APPROVERS_FILE)?.toString('utf8');
  const gateFiles = gateFilesOf(directory, taken);

  return {
    root,
    storeFile: resolveStoreFile(root),
    loops,
    orchestrator,
    artifacts: loadArtifacts(directory, taken),
    policy: {...DEFAULT_POLICY, ...config.policy},
    invariants: config.invariants,
    record: config.record,
    maxClaimed: config.work.maxClaimed,
    oneWriter: config.checkout.oneWriter,
    guardMode: config.guard.mode,
    decisionRuns: config.memory.decisionRuns,
    preparation: config.worktree,
    approvers: approversText === undefined ? [] : parseApprovers(approversText),
    gates: loadCustomGates(gateFiles),
    gateFiles: gateHashes(gateFiles),
    definitions: taken.definitions,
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
  const isAsked = options.requireTrust === true || inSandbox();
  const {gates, gateFiles} = gatesOfSession(project, isAsked);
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
      gates: {...gates, ...options.gates},
      policy: project.policy,
      maxClaimed: project.maxClaimed,
      decisionRuns: project.decisionRuns,
      invariants: project.invariants,
      approvers: project.approvers,
      signer: options.signer ?? (() => loadSigner()),
      gateFiles,
      definitions: () => project.definitions.digest,
      ...(options.requireTrust === true
        ? {
            untrusted: () => loadedProblem(project),
            unagreed: () => agreementProblem(project.root),
            notify,
          }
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
