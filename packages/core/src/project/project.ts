/**
 * Loads a looprig project from disk and assembles an engine for it.
 *
 *   .looprig/
 *     config.json            optional: policy overrides and invariants
 *     approvers.json         optional: whose signatures count
 *     loops/<name>.json      loop definitions
 *     orchestrator.json      optional: routing rules
 *     artifacts/<name>.json  { "output": "...", "template": "<file>" }
 *     artifacts/<file>       the template body the JSON names
 *     gates/<name>.mjs       custom gates (code; see custom_gates.ts)
 *     state/looprig.db       the store (created on first use)
 *
 * Every definition is JSON: data, never code. Loading a project therefore
 * never executes anything from the repository. Custom gates are code, so
 * they are only listed here; a gate's module is imported when that gate is
 * judged, the same moment a command gate would run a shell command.
 *
 * FAILURE DIRECTION: CLOSED. Any file that cannot be read or parsed stops the
 * load with an error naming the file. A project is never half-loaded.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  LooprigError,
  assertNever,
  errorChain,
  isDirectory,
  isInside,
  stripBom,
} from '@looprig/shared';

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
import {trustProblem} from './trust.js';

const configSchema = z.strictObject({
  /** Lets an editor validate and complete the file. Ignored by looprig. */
  $schema: z.string().optional(),
  policy: z
    .strictObject({
      retry: z.number().int().min(0).max(20),
      then: z.enum(['escalate', 'abort']),
      maxIterations: z.number().int().min(1).max(1_000),
      minConfidence: z.number().min(0).max(1),
      oneWayRequiresApproval: z.boolean(),
      /** Escalate after this many identical failures running. 0: never. */
      stallAfter: z.number().int().min(0).max(20),
    })
    .partial()
    .default({}),
  /**
   * Rules that hold in every phase of every loop. No loop file can relax
   * them; only a human's break-glass can, for one run and a limited time.
   */
  invariants: z
    .strictObject({
      /** Globs of files no run may add, change or remove. */
      protect: z.array(z.string().min(1)).default([]),
    })
    .default({protect: []}),
});

/** An artifact's JSON file: where it is written and which file is its body. */
const artifactFileSchema = z.strictObject({
  /** Lets an editor validate and complete the file. Ignored by looprig. */
  $schema: z.string().optional(),
  output: z.string().min(1),
  /** Template body file, relative to `.looprig/artifacts/`. */
  template: z.string().min(1),
  description: z.string().optional(),
});

/** The kinds of definition file a project holds. */
export const DEFINITION_KINDS = [
  'loop',
  'orchestrator',
  'artifact',
  'config',
] as const;
export type DefinitionKind = (typeof DEFINITION_KINDS)[number];

/**
 * The JSON Schema of one kind of definition file, generated from the same
 * schema the loader parses with, so the two cannot disagree.
 */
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
  /** Absolute path of the repository root (the parent of `.looprig`). */
  readonly root: string;
  /** Absolute path of the state store file. */
  readonly storeFile: string;
  readonly loops: ReadonlyMap<string, Loop>;
  readonly orchestrator: Orchestrator | null;
  readonly artifacts: ReadonlyMap<string, ArtifactTemplate>;
  readonly policy: Policy;
  /** Project-wide rules from `config.json` that no loop can relax. */
  readonly invariants: Invariants;
  /** Whose signatures count, from `approvers.json`. Empty: none required. */
  readonly approvers: readonly Approver[];
  /** Custom gates from `.looprig/gates/`. Listed here; run only when judged. */
  readonly gates: GateRegistry;
  /** Every file under `.looprig/gates/`, with its hash, as loaded. */
  readonly gateFiles: Readonly<Record<string, string>>;
}

export interface OpenProject {
  readonly project: Project;
  readonly engine: Engine;
  /** Releases the store. Call it when done; safe to call twice. */
  close(): void;
}

/** Names of the `.json` files directly inside `directory`, sorted. */
function jsonFilesIn(directory: string): string[] {
  if (!isDirectory(directory)) return [];
  return fs
    .readdirSync(directory, {withFileTypes: true})
    .filter(entry => entry.isFile() && entry.name.endsWith('.json'))
    .map(entry => entry.name)
    .sort();
}

/**
 * Reads a JSON file as untrusted data.
 *
 * @param label Repository-relative name used in errors.
 * @throws LooprigError `E_INVALID_DEFINITION` if it cannot be read or parsed.
 */
function readJson(file: string, label: string): unknown {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw new LooprigError(`${label}: cannot be read (${errorChain(error)}).`, {
      code: 'E_INVALID_DEFINITION',
      hint: 'Check that the file exists and is readable.',
      cause: error,
    });
  }
  try {
    return JSON.parse(stripBom(text)) as unknown;
  } catch (error) {
    throw new LooprigError(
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
  throw new LooprigError(`${label}: is invalid.\n${z.prettifyError(error)}`, {
    code: 'E_INVALID_DEFINITION',
    hint,
  });
}

/**
 * One loop file, read and parsed. Its text goes to the parser with it, so
 * that each problem found is given the line it is on.
 */
function loadLoop(file: string, label: string): Loop {
  let text: string;
  try {
    text = stripBom(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new LooprigError(`${label}: cannot be read (${errorChain(error)}).`, {
      code: 'E_INVALID_DEFINITION',
      hint: 'Check that the file exists and is readable.',
      cause: error,
    });
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new LooprigError(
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
      throw new LooprigError(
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
  /** Output path as written in the file → the file that claimed it. */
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
      throw new LooprigError(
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
      throw new LooprigError(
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
      throw new LooprigError(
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

/**
 * Loads and validates every definition of the project at or above `start`.
 * Reads files only; does not open the store.
 *
 * @throws LooprigError `E_NOT_INITIALIZED` or `E_INVALID_DEFINITION`.
 */
export function loadProject(start: string): Project {
  const root = findProjectRoot(start);
  const directory = path.join(root, PROJECT_DIR);

  let policy = DEFAULT_POLICY;
  let invariants: Invariants = {protect: []};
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
    // The schema leaves unset keys absent, so only what the file states
    // replaces a default.
    policy = {...DEFAULT_POLICY, ...parsed.data.policy};
    invariants = parsed.data.invariants;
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
    approvers: loadApprovers(directory),
    gates: loadCustomGates(directory),
    gateFiles: hashGateFiles(directory),
  };
}

/**
 * Loads the project, opens its store and assembles an engine.
 *
 * Everything is validated before the store is opened, and the store is
 * released if assembling the engine fails (ENGINEERING.md D2).
 */
export function openProject(
  start: string,
  options: {
    readonly actor?: string | undefined;
    readonly gates?: GateRegistry | undefined;
    /**
     * Supplies the acting user's signing key, in place of reading it from
     * its file when a person acts. A command line passes one it unlocked
     * with a passphrase the person typed.
     */
    readonly signer?: (() => Signer | null) | undefined;
    /**
     * Run what the repository defines (a gate's command, a custom gate, a
     * route's command) only if a person has agreed to exactly these
     * definitions on this machine: see `trust.ts`. What serves an agent or
     * a command line sets it. Left out, nothing is asked: the caller is
     * code that made the definitions itself, as a test does.
     */
    readonly requireTrust?: boolean | undefined;
    /**
     * False for a caller that only looks: where the project has no store
     * yet, none is made, and what is asked is answered from an empty one
     * held in memory. A viewer passes it, so that asking to see a project
     * never writes a file into it.
     */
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
      // A gate passed in code replaces a file of the same name.
      gates: {...project.gates, ...options.gates},
      policy: project.policy,
      invariants: project.invariants,
      approvers: project.approvers,
      // Called with nothing: a key that has a passphrase then refuses, which
      // is right wherever nobody was asked for it.
      signer: options.signer ?? (() => loadSigner()),
      // Read when asked, not now: a gate file may be edited while this
      // engine is held, and the pin must see what the gate runner will.
      gateFiles: () => hashGateFiles(path.join(project.root, PROJECT_DIR)),
      // Asked each time something is about to be run, not once now: the
      // definitions may be edited while this engine is held.
      ...(options.requireTrust === true
        ? {untrusted: () => trustProblem(project.root)}
        : {}),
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
