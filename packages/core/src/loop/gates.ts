/**
 * Gates: deterministic exit criteria for a phase.
 *
 * FAILURE DIRECTION: CLOSED. A gate that throws, times out, returns something
 * malformed, or names an unregistered custom gate is a FAILED gate. An
 * unevaluated gate never counts as passed. `evaluateGates` never throws.
 *
 * A failure message is sent to the agent verbatim, so it is written as a
 * prompt: what is wrong and what to do next.
 */
import {spawn, spawnSync, type ChildProcess} from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  ENV,
  LooprigError,
  assertNever,
  canonicalJson,
  childEnv,
  errorChain,
  hashFiles,
  hashTextFile,
  isDirectory,
  isInside,
  matchFiles,
  tailLines,
  truncate,
} from '@looprig/shared';

import {
  DEFAULT_GATE_TIMEOUT_MS,
  checkOutput,
  type Gate,
  type GateOf,
  type GateType,
  type Phase,
} from './definition.js';

/** Most matches or paths a gate reports; bounds what is stored and sent. */
const MAX_REPORTED = 50;
/** Files larger than this are skipped by the grep gate. */
const MAX_GREP_FILE_BYTES = 2 * 1024 * 1024;
/** Captured output kept from one command (its tail). */
const MAX_COMMAND_OUTPUT_CHARS = 64_000;
const OUTPUT_DROPPED_NOTE = '… [earlier output truncated]';
/** Leaves room for the note above and for a trailing status note. */
const OUTPUT_KEEP_CHARS = MAX_COMMAND_OUTPUT_CHARS - 200;
/** How long to wait for a killed command's streams to close. */
const KILL_GRACE_MS = 5_000;
/** Exit code reported for a command that was killed for running too long. */
export const TIMEOUT_EXIT_CODE = 124;

export interface ExecOptions {
  /** Working directory relative to the repository root. */
  readonly cwd?: string | undefined;
  readonly timeoutMs?: number | undefined;
}

export interface ExecResult {
  readonly code: number;
  readonly timedOut: boolean;
  /** stdout and stderr in arrival order, bounded to its tail. */
  readonly output: string;
}

/** What a gate reports. */
export interface GateOutcome {
  readonly pass: boolean;
  readonly message: string;
  readonly evidence?: Readonly<Record<string, unknown>> | undefined;
}

export interface GateResult {
  readonly gate: string;
  readonly type: GateType;
  readonly pass: boolean;
  readonly message: string;
  readonly evidence: Readonly<Record<string, unknown>>;
}

/** File hashes by path, as recorded when a phase was entered. */
export type FileHashes = Readonly<Record<string, string>>;

/**
 * Everything a gate may read. The engine supplies it from the store; gates
 * never touch the database themselves.
 */
export interface GateContext {
  /** Absolute path of the repository root. */
  readonly root: string;
  readonly phase: Phase;
  exec(command: string, options?: ExecOptions): Promise<ExecResult>;
  /** Evidence records of `kind` in the current phase or the whole run. */
  evidence(kind: string, scope: 'phase' | 'run'): ReadonlyArray<{id: number}>;
  /** Outputs recorded so far in this run, by key. */
  outputs(): Readonly<Record<string, unknown>>;
  /** Human approvals granted during the current phase. */
  approvals(): ReadonlyArray<{id: number; by: string}>;
  /** The latest render of an artifact in this run, if any. */
  artifact(name: string): {path: string; sha256: string} | null;
  /** Hashes taken at phase entry, by `unchanged` gate id. */
  phaseSnapshot(): Readonly<Record<string, FileHashes>>;
}

/** A gate type supplied by the developer and referenced by name. */
export type CustomGate = (
  context: GateContext,
  gate: GateOf<'custom'>
) => unknown;
export type GateRegistry = Readonly<Record<string, CustomGate>>;

/** A custom gate is outside code: its return value is parsed, not trusted. */
const gateOutcomeSchema = z.object({
  pass: z.boolean(),
  message: z.string().min(1),
  evidence: z.record(z.string(), z.unknown()).optional(),
});

/** Kills a child and everything it started. Never throws. */
function killProcessTree(child: ChildProcess): void {
  const pid = child.pid;
  if (pid === undefined) return;
  if (process.platform === 'win32') {
    // The command runs under a shell. Killing only the shell orphans the real
    // process, so ask Windows to end the whole tree while the shell is alive.
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], {
      windowsHide: true,
    });
    return;
  }
  try {
    // The child leads its own process group (spawned detached), so a negative
    // pid signals every process in it.
    process.kill(-pid, 'SIGKILL');
  } catch {
    // The group is already gone, or was never created: fall back to the child.
    child.kill('SIGKILL');
  }
}

/**
 * Runs a shell command inside the repository, bounded in time and output.
 * Resolves for a failing command; a non-zero exit is a result, not an error.
 * On timeout the command's whole process tree is killed before resolving.
 *
 * @throws LooprigError `E_INVALID_INPUT` if `cwd` escapes the repository or
 *     is not a directory.
 */
export async function execCommand(
  root: string,
  command: string,
  options: ExecOptions = {}
): Promise<ExecResult> {
  // Validate before spawning anything (ENGINEERING.md D2).
  const cwd = path.resolve(root, options.cwd ?? '.');
  if (cwd !== path.resolve(root) && !isInside(root, cwd)) {
    throw new LooprigError(
      `Command working directory "${options.cwd}" is outside the repository.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Use a `cwd` relative to the repository root, such as "packages/core".',
      }
    );
  }
  if (!isDirectory(cwd)) {
    // Spawning there fails with an error that blames the shell, not the path.
    throw new LooprigError(
      `Command working directory "${options.cwd ?? '.'}" does not exist.`,
      {
        code: 'E_INVALID_INPUT',
        hint: "Create the directory, or correct the gate's `cwd`.",
      }
    );
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_GATE_TIMEOUT_MS;
  return new Promise<ExecResult>(resolve => {
    const child = spawn(command, {
      cwd,
      shell: true,
      env: childEnv({[ENV.gate]: '1'}),
      windowsHide: true,
      // Own process group on POSIX, so the tree can be killed as one.
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let dropped = false;
    let timedOut = false;
    let settled = false;
    let graceTimer: NodeJS.Timeout | undefined;
    const timeoutNote = `[timed out after ${timeoutMs}ms]`;

    // Keep the END of the output: that is where a failing run says why.
    const capture = (chunk: Buffer): void => {
      output += chunk.toString('utf8');
      if (output.length > MAX_COMMAND_OUTPUT_CHARS * 2) {
        output = output.slice(-MAX_COMMAND_OUTPUT_CHARS);
        dropped = true;
      }
    };
    child.stdout.on('data', capture);
    child.stderr.on('data', capture);

    const finish = (code: number, note?: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutTimer);
      clearTimeout(graceTimer);
      let text = output;
      if (dropped || text.length > OUTPUT_KEEP_CHARS) {
        text = `${OUTPUT_DROPPED_NOTE}\n${text.slice(-OUTPUT_KEEP_CHARS)}`;
      }
      if (note !== undefined) text = text === '' ? note : `${text}\n${note}`;
      resolve({code, timedOut, output: text});
    };

    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
      // If the streams never close (a process survived the kill), stop
      // waiting rather than hang the loop.
      graceTimer = setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
        finish(TIMEOUT_EXIT_CODE, timeoutNote);
      }, KILL_GRACE_MS);
    }, timeoutMs);

    child.on('error', error => {
      finish(1, `[could not run: ${errorChain(error)}]`);
    });
    child.on('close', code => {
      if (timedOut) {
        finish(TIMEOUT_EXIT_CODE, timeoutNote);
      } else {
        // A null code means the process was ended by a signal.
        finish(code ?? 1);
      }
    });
  });
}

async function commandGate(
  ctx: GateContext,
  gate: GateOf<'command'>
): Promise<GateOutcome> {
  const result = await ctx.exec(gate.run, {
    cwd: gate.cwd,
    timeoutMs: gate.timeoutMs,
  });
  // A killed command proves nothing, whatever exit code was expected.
  const pass = !result.timedOut && result.code === gate.expectExit;
  const output = tailLines(result.output, gate.tailLines);
  const evidence = {exit: result.code, timedOut: result.timedOut, output};
  if (pass) {
    return {pass, message: `\`${gate.run}\` exited ${result.code}.`, evidence};
  }
  const lead =
    gate.message ??
    `\`${gate.run}\` exited ${result.code} (expected ${gate.expectExit}). Read the output and fix the cause, not the check.`;
  return {pass, message: `${lead}\n--- output ---\n${output}`, evidence};
}

function fileGate(ctx: GateContext, gate: GateOf<'file'>): GateOutcome {
  const found = matchFiles(ctx.root, gate.path);
  const shown = found.slice(0, MAX_REPORTED);
  const globs = gate.path.join(', ');
  const pass = gate.absent ? found.length === 0 : found.length > 0;
  if (pass) {
    return {
      pass,
      message: `${found.length} file(s) match ${globs}.`,
      evidence: {matches: shown},
    };
  }
  return {
    pass,
    message:
      gate.message ??
      (gate.absent
        ? `Remove the files matching ${globs}: ${shown.join(', ')}.`
        : `Create a file matching ${globs}.`),
    evidence: {matches: shown},
  };
}

function grepGate(ctx: GateContext, gate: GateOf<'grep'>): GateOutcome {
  const pattern = new RegExp(gate.pattern, gate.flags);
  const hits: string[] = [];
  const skipped: string[] = [];
  for (const file of matchFiles(ctx.root, gate.path)) {
    const absolute = path.join(ctx.root, file);
    if (fs.statSync(absolute).size > MAX_GREP_FILE_BYTES) {
      skipped.push(file);
      continue;
    }
    const lines = fs.readFileSync(absolute, 'utf8').split(/\r?\n/);
    for (const [index, line] of lines.entries()) {
      if (hits.length >= MAX_REPORTED) break;
      if (pattern.test(line)) {
        hits.push(`${file}:${index + 1}: ${line.trim().slice(0, 160)}`);
      }
    }
  }
  const globs = gate.path.join(', ');
  const pass = gate.absent ? hits.length === 0 : hits.length > 0;
  const evidence = {hits, skippedLargeFiles: skipped.slice(0, MAX_REPORTED)};
  if (pass) {
    return {
      pass,
      message: `/${gate.pattern}/ is ${gate.absent ? 'absent from' : 'present in'} ${globs}.`,
      evidence,
    };
  }
  return {
    pass,
    message:
      gate.message ??
      (gate.absent
        ? `Remove these matches of /${gate.pattern}/:\n${hits.join('\n')}`
        : `Expected /${gate.pattern}/ somewhere in ${globs}; none found.`),
    evidence,
  };
}

function evidenceGate(ctx: GateContext, gate: GateOf<'evidence'>): GateOutcome {
  const records = ctx.evidence(gate.kind, gate.scope);
  const pass = records.length >= gate.min;
  const evidence = {ids: records.map(r => r.id).slice(0, MAX_REPORTED)};
  if (pass) {
    return {
      pass,
      message: `${records.length} "${gate.kind}" evidence record(s).`,
      evidence,
    };
  }
  const where = gate.scope === 'phase' ? ' in this phase' : ' in this run';
  return {
    pass,
    message:
      gate.message ??
      `Found ${records.length} "${gate.kind}" evidence record(s)${where}; ${gate.min} required. Do the work, then record what you observed with the evidence_add tool (kind "${gate.kind}"), including the actual output.`,
    evidence,
  };
}

function outputGate(ctx: GateContext, gate: GateOf<'output'>): GateOutcome {
  const spec = ctx.phase.outputs[gate.key];
  if (spec === undefined) {
    return {
      pass: false,
      message: `Phase "${ctx.phase.id}" does not declare an output "${gate.key}", so it cannot be checked. Fix the loop definition.`,
    };
  }
  const outputs = ctx.outputs();
  if (!(gate.key in outputs)) {
    const allowed = spec.enum
      ? ` One of: ${spec.enum.map(v => canonicalJson(v)).join(', ')}.`
      : ` A ${spec.type}.`;
    return {
      pass: false,
      message:
        gate.message ??
        `Set the "${gate.key}" output with the output_set tool.${allowed} The orchestrator routes on it.`,
    };
  }
  const value = outputs[gate.key];
  const problem = checkOutput(spec, value);
  return {
    pass: problem === null,
    message:
      problem === null
        ? `${gate.key} = ${canonicalJson(value)}`
        : `Output "${gate.key}" ${problem}.`,
    evidence: {value},
  };
}

function unchangedGate(
  ctx: GateContext,
  gate: GateOf<'unchanged'>
): GateOutcome {
  const before = ctx.phaseSnapshot()[gate.id];
  if (before === undefined) {
    return {
      pass: false,
      message: `No snapshot of ${gate.paths.join(', ')} was taken when phase "${ctx.phase.id}" was entered, so "unchanged" cannot be proven. This is a looprig fault, not yours: stop and report it.`,
    };
  }
  const after = hashFiles(ctx.root, gate.paths);
  const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(file => before[file] !== after[file])
    .sort();
  if (changed.length === 0) {
    return {
      pass: true,
      message: `${Object.keys(after).length} protected file(s) unchanged.`,
      evidence: {changed},
    };
  }
  const shown = changed.slice(0, MAX_REPORTED);
  return {
    pass: false,
    message:
      gate.message ??
      `These files are protected in phase "${ctx.phase.id}" and were added, changed or removed: ${shown.join(', ')}. Restore them to how they were when the phase began and solve the task without touching them.`,
    evidence: {changed: shown, total: changed.length},
  };
}

function approvalGate(ctx: GateContext, gate: GateOf<'approval'>): GateOutcome {
  const approvals = ctx.approvals();
  const latest = approvals.at(-1);
  if (latest !== undefined) {
    return {
      pass: true,
      message: `Approved by ${latest.by}.`,
      evidence: {approvals: approvals.map(a => a.id)},
    };
  }
  return {
    pass: false,
    message:
      gate.message ??
      `Phase "${ctx.phase.id}" needs human approval. Summarize what you did and end your turn; a human approves from their own terminal.`,
  };
}

function artifactGate(ctx: GateContext, gate: GateOf<'artifact'>): GateOutcome {
  const record = ctx.artifact(gate.name);
  if (record === null) {
    return {
      pass: false,
      message:
        gate.message ??
        `Artifact "${gate.name}" has not been rendered in this run. Render it with the artifact_render tool once its inputs are recorded.`,
    };
  }
  const absolute = path.resolve(ctx.root, record.path);
  if (!isInside(ctx.root, absolute)) {
    return {
      pass: false,
      message: `Artifact "${gate.name}" is recorded at "${record.path}", which is outside the repository. This is a looprig fault: stop and report it.`,
    };
  }
  const onDisk = hashTextFile(absolute);
  const pass = onDisk === record.sha256;
  return {
    pass,
    message: pass
      ? `${record.path} matches its recorded hash.`
      : `${record.path} was ${onDisk === null ? 'deleted' : 'edited'} after it was rendered. Artifacts are deterministic: render it again with the artifact_render tool instead of editing it.`,
    evidence: {path: record.path, recorded: record.sha256, onDisk},
  };
}

async function customGate(
  ctx: GateContext,
  gate: GateOf<'custom'>,
  registry: GateRegistry
): Promise<GateOutcome> {
  const implementation = Object.hasOwn(registry, gate.name)
    ? registry[gate.name]
    : undefined;
  if (implementation === undefined) {
    const known = Object.keys(registry).sort().join(', ');
    return {
      pass: false,
      message: `No custom gate named "${gate.name}" is registered${known ? ` (registered: ${known})` : ''}. Register it, or fix the name in the loop definition.`,
    };
  }
  const returned: unknown = await implementation(ctx, gate);
  const parsed = gateOutcomeSchema.safeParse(returned);
  if (!parsed.success) {
    return {
      pass: false,
      message: `Custom gate "${gate.name}" returned ${truncate(canonicalJson(returned), 200)} instead of { pass: boolean, message: string }. Fix the gate so it reports a result.`,
    };
  }
  return parsed.data;
}

async function runGate(
  ctx: GateContext,
  gate: Gate,
  registry: GateRegistry
): Promise<GateOutcome> {
  switch (gate.type) {
    case 'command':
      return commandGate(ctx, gate);
    case 'file':
      return fileGate(ctx, gate);
    case 'grep':
      return grepGate(ctx, gate);
    case 'evidence':
      return evidenceGate(ctx, gate);
    case 'output':
      return outputGate(ctx, gate);
    case 'unchanged':
      return unchangedGate(ctx, gate);
    case 'approval':
      return approvalGate(ctx, gate);
    case 'artifact':
      return artifactGate(ctx, gate);
    case 'custom':
      return customGate(ctx, gate, registry);
    default:
      return assertNever(gate, 'gate type');
  }
}

/**
 * Evaluates every gate, in order. Never throws: a gate that crashes is
 * reported as a failed gate with the cause in its message (fail closed).
 */
export async function evaluateGates(
  ctx: GateContext,
  gates: readonly Gate[],
  registry: GateRegistry = {}
): Promise<GateResult[]> {
  const results: GateResult[] = [];
  for (const gate of gates) {
    let outcome: GateOutcome;
    try {
      outcome = await runGate(ctx, gate, registry);
    } catch (error) {
      outcome = {
        pass: false,
        message: `Gate "${gate.id}" could not be evaluated: ${errorChain(error)}`,
        evidence: {error: errorChain(error)},
      };
    }
    results.push({
      gate: gate.id,
      type: gate.type,
      pass: outcome.pass,
      message: outcome.message,
      evidence: outcome.evidence ?? {},
    });
  }
  return results;
}
