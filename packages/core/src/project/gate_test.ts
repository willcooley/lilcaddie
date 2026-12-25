import * as path from 'node:path';
import {z} from 'zod';

import {
  LilCaddieError,
  NAME_PATTERN,
  errorChain,
  isDirectory,
  isInside,
  stripBom,
} from '@lilcaddie/shared';

import {parseLoop} from '../loop/definition.js';
import {
  evaluateGates,
  gateExec,
  type GateContext,
  type GateResult,
} from '../loop/gates.js';
import {worktreeFingerprint} from '../orchestrator/worktree.js';
import {PROJECT_DIR} from './locate.js';
import {loadProject} from './project.js';
import {
  assertLoadedAgreed,
  type AgreementOptions,
  type Definitions,
} from './trust.js';

export const GATE_TESTS_DIR = 'gate-tests';
const CASE_EXTENSION = '.json';
const MAX_CASES = 200;

const gateCaseSchema = z.strictObject({
  $schema: z.string().optional(),
  description: z.string().optional(),
  options: z.record(z.string(), z.unknown()).default({}),
  outputs: z.record(z.string(), z.unknown()).default({}),
  evidence: z.record(z.string(), z.number().int().min(0).max(100)).default({}),
  changes: z.array(z.string()).nullable().default(null),
  runChanges: z.array(z.string()).nullable().optional(),
  tree: z.string().min(1).optional(),
  expect: z
    .strictObject({
      pass: z.boolean(),
      message: z.string().min(1).optional(),
    })
    .optional(),
});
export type GateCase = z.infer<typeof gateCaseSchema>;

export interface GateCaseOutcome {
  readonly name: string;
  readonly description: string | null;
  readonly result: GateResult;
  readonly met: boolean | null;
  readonly why: string | null;
}

/** The cases of each gate that `testGate` tries it on, by the name of the case, with the path of its file. */
export function listGateCases(
  definitions: Definitions
): ReadonlyMap<string, ReadonlyMap<string, string>> {
  const cases = new Map<string, Map<string, string>>();
  for (const file of definitions.files) {
    const folder = path.posix.dirname(file);
    const name = path.posix.basename(file, CASE_EXTENSION);
    if (
      path.posix.dirname(folder) !== `${PROJECT_DIR}/${GATE_TESTS_DIR}` ||
      !file.endsWith(CASE_EXTENSION) ||
      !NAME_PATTERN.test(name)
    ) {
      continue;
    }
    const gate = path.posix.basename(folder);
    const ofGate = cases.get(gate) ?? new Map<string, string>();
    cases.set(gate, ofGate.set(name, file));
  }
  return new Map(
    [...cases].map(([gate, files]) => [
      gate,
      new Map(
        [...files]
          .sort(([one], [other]) => (one < other ? -1 : 1))
          .slice(0, MAX_CASES)
      ),
    ])
  );
}

/** A case as it was when the definitions were read, whatever its file holds since. */
export function readGateCase(definitions: Definitions, file: string): GateCase {
  const text = definitions.text(file);
  if (text === null) {
    throw new LilCaddieError(`${file}: cannot be read.`, {
      code: 'E_INVALID_DEFINITION',
      hint: 'Check that it is a file and is readable.',
    });
  }
  let parsed: ReturnType<typeof gateCaseSchema.safeParse>;
  try {
    parsed = gateCaseSchema.safeParse(JSON.parse(stripBom(text)) as unknown);
  } catch (error) {
    throw new LilCaddieError(
      `${file}: cannot be read as JSON (${errorChain(error)}).`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'A case is plain JSON, e.g. {"options": {"percent": 80}, "expect": {"pass": true}}.',
        cause: error,
      }
    );
  }
  if (!parsed.success) {
    throw new LilCaddieError(
      `${file}: is not a gate case.\n${z.prettifyError(parsed.error)}`,
      {
        code: 'E_INVALID_DEFINITION',
        hint: 'Its keys are options, outputs, evidence, changes, runChanges, tree, expect and description; all are optional.',
      }
    );
  }
  return parsed.data;
}

function judge(
  expected: GateCase['expect'],
  result: GateResult
): {met: boolean | null; why: string | null} {
  if (expected === undefined) return {met: null, why: null};
  if (result.pass !== expected.pass) {
    return {
      met: false,
      why: `expected the gate to ${expected.pass ? 'pass' : 'fail'}, and it ${result.pass ? 'passed' : 'failed'}.`,
    };
  }
  if (
    expected.message !== undefined &&
    !result.message.includes(expected.message)
  ) {
    return {
      met: false,
      why: `expected its message to contain "${expected.message}".`,
    };
  }
  return {met: true, why: null};
}

export async function testGate(
  start: string,
  gate: string,
  only?: string,
  {requireTrust}: AgreementOptions = {}
): Promise<GateCaseOutcome[]> {
  const project = loadProject(start);
  if (requireTrust === true) assertLoadedAgreed(project);
  if (!Object.hasOwn(project.gates, gate)) {
    throw new LilCaddieError(`There is no custom gate "${gate}".`, {
      code: 'E_NOT_FOUND',
      hint: `Custom gates here: ${Object.keys(project.gates).sort().join(', ') || 'none'}. One is a file, ${PROJECT_DIR}/gates/<name>.mjs.`,
    });
  }
  const directory = path.join(project.root, PROJECT_DIR, GATE_TESTS_DIR, gate);
  const label = `${PROJECT_DIR}/${GATE_TESTS_DIR}/${gate}`;
  const cases =
    listGateCases(project.definitions).get(gate) ?? new Map<string, string>();
  const names = [...cases.keys()];
  if (only !== undefined && !cases.has(only)) {
    throw new LilCaddieError(`The gate "${gate}" has no case "${only}".`, {
      code: 'E_NOT_FOUND',
      hint: `Its cases: ${names.join(', ') || 'none'}. A case is a file, ${label}/<case>.json.`,
    });
  }
  if (names.length === 0) {
    throw new LilCaddieError(`The gate "${gate}" has no cases to try it on.`, {
      code: 'E_INVALID_INPUT',
      hint: `Write one: ${label}/passes.json, holding {"options": {}, "expect": {"pass": true}}. Add "tree": "passes" and a folder of that name beside it to give the gate files to read.`,
    });
  }
  const outcomes: GateCaseOutcome[] = [];
  for (const [name, file] of cases) {
    if (only !== undefined && name !== only) continue;
    const stated = readGateCase(project.definitions, file);
    const root =
      stated.tree === undefined
        ? project.root
        : path.resolve(directory, stated.tree);
    if (
      stated.tree !== undefined &&
      (!isInside(directory, root) || !isDirectory(root))
    ) {
      throw new LilCaddieError(
        `${file}: "tree" must name a folder beside the case.`,
        {
          code: 'E_INVALID_DEFINITION',
          hint: `Create ${label}/${stated.tree}/ and put the files the gate should see in it.`,
        }
      );
    }
    const [phase] = parseLoop(
      {
        name: 'gate-test',
        phases: [
          {
            id: 'case',
            gates: [{type: 'custom', name: gate, options: stated.options}],
          },
        ],
      },
      label
    ).phases;
    const spec = phase?.gates.find(candidate => candidate.type === 'custom');
    if (phase === undefined || spec === undefined) continue;
    const context: GateContext = {
      root,
      phase,
      exec: gateExec(root, () => project.definitions.digest),
      evidence: kind =>
        Array.from({length: stated.evidence[kind] ?? 0}, (_unused, index) => ({
          id: index + 1,
        })),
      outputs: () => stated.outputs,
      approvals: () => [],
      approvalProblems: () => [],
      artifact: () => null,
      phaseSnapshot: () => ({}),
      fingerprint: () => worktreeFingerprint(root),
      changes: () => stated.changes,
      runChanges: () =>
        stated.runChanges === undefined ? stated.changes : stated.runChanges,
      memories: () => [],
      instructions: () => null,
      wrote: () => undefined,
    };
    const [result] = await evaluateGates(context, [spec], project.gates);
    if (result === undefined) continue;
    outcomes.push({
      name,
      description: stated.description ?? null,
      result,
      ...judge(stated.expect, result),
    });
  }
  return outcomes;
}

export function gateTypeDeclarations(): string {
  return `// Written by \`lilcaddie schema --write\`. Do not edit: write it again.
//
// The types a custom gate (.lilcaddie/gates/<name>.mjs) is written against:
//
//   /** @type {import('../schema/gate').Gate} */
//   export default async (context, gate) => ({pass: true, message: 'why'});

/** What \`context.exec\` resolves to. */
export interface ExecResult {
  /** The command's exit code. */
  readonly code: number;
  readonly timedOut: boolean;
  /** stdout and stderr in arrival order, cut to its tail. */
  readonly output: string;
  /** False when the command did not run: its program is not there, or the machine that runs commands did not answer. Its code then says nothing. Absent means it ran. */
  readonly ran?: boolean;
  /** True when the start of the output was dropped: what is not in \`output\` may have been printed. */
  readonly cut?: boolean;
}

/** One evidence record. Everything but \`id\` is absent for evidence an agent reported itself. */
export interface EvidenceRecord {
  readonly id: number;
  readonly source?: string;
  readonly command?: string | null;
  readonly exitCode?: number | null;
  readonly [key: string]: unknown;
}

/** A repository memory, as a gate sees it. */
export interface KeyedMemory {
  readonly key: string;
  readonly kind: string;
  readonly content: string;
  readonly createdAt: string;
  /** Written during the run being judged. */
  readonly thisRun: boolean;
}

/** What a gate is given to read. It reads through this, never the database. */
export interface GateContext {
  /** Absolute path of the repository. */
  readonly root: string;
  /** The current phase's definition. */
  readonly phase: {
    readonly id: string;
    readonly title: string;
    readonly instructions: string;
    readonly [key: string]: unknown;
  };
  /**
   * Runs a shell command in the repository. It rejects where the command may
   * not be run for want of a person's agreement: the phase is then not judged,
   * whatever the gate makes of it.
   */
  exec(
    command: string,
    options?: {readonly cwd?: string; readonly timeoutMs?: number}
  ): Promise<ExecResult>;
  /** Evidence records of a kind, in this phase or the whole run. */
  evidence(kind: string, scope: 'phase' | 'run'): readonly EvidenceRecord[];
  /** Outputs recorded so far in this run, by key. */
  outputs(): Readonly<Record<string, unknown>>;
  /** Human approvals granted in this phase. */
  approvals(): ReadonlyArray<{readonly id: number; readonly by: string}>;
  /** Why approvals recorded for the phase were not counted. */
  approvalProblems(): readonly string[];
  /** The latest render of an artifact in this run, or null. */
  artifact(name: string): {readonly path: string; readonly sha256: string} | null;
  /** The hashes taken when the phase began, by \`unchanged\` gate id. */
  phaseSnapshot(): Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** The working tree's fingerprint now, or null outside git: "cannot tell". */
  fingerprint(): string | null;
  /** Files changed since the phase began, or null when that cannot be told. */
  changes(): readonly string[] | null;
  /** Files changed since the run began, in every phase, or null when that cannot be told. */
  runChanges(): readonly string[] | null;
  /** Active repository memories whose key starts with \`prefix\`. */
  memories(prefix: string): readonly KeyedMemory[];
}

/** The gate as the loop file wrote it. */
export interface GateSpec {
  readonly type: 'custom';
  readonly name: string;
  readonly id: string;
  /** The \`options\` object from the loop file. */
  readonly options: Readonly<Record<string, unknown>>;
  readonly message?: string;
  readonly mode?: 'observe';
}

/** What a gate returns. Anything else is a failed gate. */
export interface GateOutcome {
  readonly pass: boolean;
  /** Shown to the agent as its next prompt: say what is wrong and what to do. */
  readonly message: string;
  /** Stored with the result. */
  readonly evidence?: Readonly<Record<string, unknown>>;
  /** False when the gate could not judge at all (a tool is missing). It still fails. */
  readonly evaluated?: boolean;
}

/** A custom gate: the default export of .lilcaddie/gates/<name>.mjs. */
export type Gate = (
  context: GateContext,
  gate: GateSpec
) => GateOutcome | Promise<GateOutcome>;
`;
}
