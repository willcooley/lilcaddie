/**
 * Gates: deterministic exit criteria for a phase.
 *
 * FAILURE DIRECTION: CLOSED. A gate that throws, times out, returns something
 * malformed, or names an unregistered custom gate is a FAILED gate. An
 * unevaluated gate never counts as passed. `evaluateGates` never throws.
 *
 * A gate has three outcomes, not two: it passed, it failed, or it could not
 * be judged (`evaluated: false`). The third still fails closed. It exists so
 * the policy can tell "do the work again" from "nothing you do will change
 * this": the first spends an attempt, the second goes straight to a human.
 *
 * A gate in observe mode is evaluated and recorded like any other, and its
 * result is marked `enforced: false`: it never blocks a phase.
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
  describeValue,
  errorChain,
  compileGlob,
  hashFiles,
  hashTextFile,
  isDirectory,
  isInside,
  matchFiles,
  resolveProgram,
  tailLines,
  truncate,
} from '@looprig/shared';

import type {EvidenceSource} from '../store/schema.js';
import {commandRunner, execOnRunner} from './remote_exec.js';
import {
  DEFAULT_GATE_TIMEOUT_MS,
  checkOutput,
  isEnforced,
  normalizeCommand,
  type Gate,
  type GateOf,
  type GateType,
  type Phase,
} from './definition.js';

/** Most matches or paths a gate reports; bounds what is stored and sent. */
const MAX_REPORTED = 50;
/** Files larger than this are skipped by the grep gate. */
const MAX_GREP_FILE_BYTES = 2 * 1024 * 1024;
/** How much of one line the grep gate's pattern is run over. */
const MAX_GREP_LINE_CHARS = 10_000;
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
  /**
   * False when the command was never started: the shell could not be
   * spawned, it found no such program, or the runner it was sent to did not
   * answer. `code` is then not an exit code of the command, and must not be
   * compared with one a gate expects. Absent means it ran.
   */
  readonly ran?: boolean | undefined;
}

/**
 * What a shell exits with when it found no program by the name it was
 * given: 127 from a POSIX shell, 9009 from `cmd.exe`. A program may exit
 * with either itself; treating that as "did not run" only ever sends a gate
 * to a person, never past one.
 */
const NOT_FOUND_EXIT_CODES: ReadonlySet<number> = new Set([127, 9009]);

/**
 * What `cmd.exe` prints when it found no program by the name it was given.
 * It then exits 1, like any failing command, so the words are the only
 * sign. They are English: under another display language a missing program
 * is not told apart from a failing one, as it was not before.
 */
const WINDOWS_NOT_FOUND =
  'is not recognized as an internal or external command';

/** Whether a result is of a command that ran at all. */
export function didRun(result: ExecResult): boolean {
  return (
    result.ran !== false &&
    !NOT_FOUND_EXIT_CODES.has(result.code) &&
    !(result.code === 1 && result.output.includes(WINDOWS_NOT_FOUND))
  );
}

/** What a gate reports. */
export interface GateOutcome {
  readonly pass: boolean;
  readonly message: string;
  readonly evidence?: Readonly<Record<string, unknown>> | undefined;
  /**
   * False when the gate could not be judged at all: a tool it needs is not
   * installed, or there is no baseline to compare with. Such a gate still
   * fails, whatever `pass` says. What differs is what comes next: the agent
   * cannot make it judgeable by trying again, so no attempt is spent and the
   * run goes to a human. Absent means it was judged.
   */
  readonly evaluated?: boolean | undefined;
}

export interface GateResult {
  readonly gate: string;
  readonly type: GateType;
  /** What the gate found. False whenever `evaluated` is false. */
  readonly pass: boolean;
  /** False when the gate could not be judged; see {@link GateOutcome}. */
  readonly evaluated: boolean;
  /** False for a gate in observe mode: its result is recorded, never acted on. */
  readonly enforced: boolean;
  readonly message: string;
  readonly evidence: Readonly<Record<string, unknown>>;
}

/** Whether this result keeps its phase from ending. */
export function blocks(result: {
  readonly pass: boolean;
  readonly enforced: boolean;
}): boolean {
  return !result.pass && result.enforced;
}

/** Whether a phase may end: no enforced gate failed or went unjudged. */
export function gatesPass(
  results: ReadonlyArray<{readonly pass: boolean; readonly enforced: boolean}>
): boolean {
  return !results.some(blocks);
}

/**
 * One evidence record, as a gate sees it. Everything but `id` is absent for
 * evidence the agent reported itself.
 */
export interface EvidenceRecord {
  readonly id: number;
  readonly source?: EvidenceSource | undefined;
  /** The command looprig ran, for observed evidence. */
  readonly command?: string | null | undefined;
  /** The exit code looprig saw, for observed evidence. */
  readonly exitCode?: number | null | undefined;
  /** The working tree's fingerprint when the observed command finished. */
  readonly fingerprint?: string | null | undefined;
  /** Why an observed run proves little, or null when nothing says so. */
  readonly weak?: string | null | undefined;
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
  evidence(kind: string, scope: 'phase' | 'run'): readonly EvidenceRecord[];
  /** Outputs recorded so far in this run, by key. */
  outputs(): Readonly<Record<string, unknown>>;
  /** Human approvals granted during the current phase. */
  approvals(): ReadonlyArray<{id: number; by: string}>;
  /**
   * Why approvals recorded for the phase were not counted: not in the
   * ledger as the store has them, or not signed where the project requires
   * a signature. Empty when every approval counted, or there was none.
   */
  approvalProblems(): readonly string[];
  /** The latest render of an artifact in this run, if any. */
  artifact(name: string): {path: string; sha256: string} | null;
  /** Hashes taken at phase entry, by `unchanged` gate id. */
  phaseSnapshot(): Readonly<Record<string, FileHashes>>;
  /**
   * The working tree's fingerprint as it is now, leaving out what looprig
   * writes itself. Null when it cannot be taken (not a git working tree):
   * treat that as "cannot tell", never as "unchanged".
   */
  fingerprint(): string | null;
  /**
   * The files added, changed or removed since the phase was entered, as
   * posix paths relative to the root. Null when that cannot be told: not a
   * git working tree, or no record of how the tree stood at entry.
   */
  changes(): readonly string[] | null;
  /**
   * The repository's active memories whose key starts with `prefix`, by
   * key. `thisRun` says a memory was written during the run being judged,
   * so a gate can require that something was written now, and not merely
   * that it was written once.
   */
  memories(prefix: string): readonly KeyedMemory[];
}

/** A memory as a gate sees it. */
export interface KeyedMemory {
  readonly key: string;
  readonly kind: string;
  readonly content: string;
  readonly createdAt: string;
  readonly thisRun: boolean;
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
  evaluated: z.boolean().optional(),
});

/** A gate that could not be judged: it fails, and says it was not judged. */
function unjudged(
  message: string,
  evidence?: Readonly<Record<string, unknown>>
): GateOutcome {
  return {pass: false, evaluated: false, message, evidence};
}

/** Kills a child and everything it started. Never throws. */
function killProcessTree(child: ChildProcess): void {
  const pid = child.pid;
  if (pid === undefined) return;
  if (process.platform === 'win32') {
    // The command runs under a shell. Killing only the shell orphans the real
    // process, so ask Windows to end the whole tree while the shell is alive.
    const taskkill = resolveProgram('taskkill');
    if (taskkill === null) {
      // No way to end the tree: end the shell at least.
      child.kill('SIGKILL');
      return;
    }
    spawnSync(taskkill, ['/pid', String(pid), '/T', '/F'], {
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
 * Where a runner is named (looprig in the sandbox), the command is run by
 * the runner, on the person's machine, and its result is given here.
 *
 * @throws LooprigError `E_INVALID_INPUT` if `cwd` escapes the repository or
 *     is not a directory.
 */
export async function execCommand(
  root: string,
  command: string,
  options: ExecOptions = {}
): Promise<ExecResult> {
  const runner = commandRunner();
  if (runner === undefined) return execCommandHere(root, command, options);
  // Checked here as well as there: a gate with a bad `cwd` is told so the
  // same way wherever its command runs.
  assertCwdInside(root, options);
  return execOnRunner(
    runner,
    command,
    options,
    options.timeoutMs ?? DEFAULT_GATE_TIMEOUT_MS
  );
}

/**
 * The directory a command runs in.
 *
 * @throws LooprigError `E_INVALID_INPUT` if it escapes the repository or is
 *     not a directory.
 */
function assertCwdInside(root: string, options: ExecOptions): string {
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
  return cwd;
}

/**
 * {@link execCommand}, always in this process's own machine: what a runner
 * does with the commands it is sent.
 *
 * @throws LooprigError as `execCommand` does.
 */
export async function execCommandHere(
  root: string,
  command: string,
  options: ExecOptions = {}
): Promise<ExecResult> {
  // Validate before spawning anything (ENGINEERING.md D2).
  const cwd = assertCwdInside(root, options);
  const timeoutMs = options.timeoutMs ?? DEFAULT_GATE_TIMEOUT_MS;
  return new Promise<ExecResult>(resolve => {
    // A gate IS a shell command, written in the loop file by a person. It is
    // never taken from anything an agent records: an observed run is checked
    // against the phase's gates before it reaches here (`observableRun`).
    // See the README, "Gates".
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process, javascript.lang.security.audit.spawn-shell-true.spawn-shell-true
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

    const finish = (code: number, note?: string, ran = true): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutTimer);
      clearTimeout(graceTimer);
      let text = output;
      if (dropped || text.length > OUTPUT_KEEP_CHARS) {
        text = `${OUTPUT_DROPPED_NOTE}\n${text.slice(-OUTPUT_KEEP_CHARS)}`;
      }
      if (note !== undefined) text = text === '' ? note : `${text}\n${note}`;
      resolve({code, timedOut, output: text, ...(ran ? {} : {ran})});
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
      finish(1, `[could not run: ${errorChain(error)}]`, false);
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
  const output = tailLines(result.output, gate.tailLines);
  const evidence = {exit: result.code, timedOut: result.timedOut, output};
  if (gate.expectExit !== 0 && !didRun(result)) {
    // A gate that hopes for a failing exit ("the test fails first", "the
    // scanner finds nothing") would be met by a command that never started:
    // a missing program or an unreachable runner also "exits" non-zero.
    return unjudged(
      `\`${gate.run}\` could not be run, so its exit code says nothing about what this gate checks (it expects ${gate.expectExit}). Stop and tell the user: the program it names is not installed or not on the PATH, or the machine that runs commands did not answer.\n--- output ---\n${output}`,
      evidence
    );
  }
  // A killed command proves nothing, whatever exit code was expected.
  const pass = !result.timedOut && result.code === gate.expectExit;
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
  // A grep gate's pattern is written in the loop file, which a person owns.
  // Running it over the repository is what the gate is for.
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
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
      // The pattern is a person's and the line may be an agent's: a line
      // is looked at only so far, so that no line can be made long enough
      // to keep a pattern that backtracks busy for good.
      if (pattern.test(line.slice(0, MAX_GREP_LINE_CHARS))) {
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

/**
 * What a passing evidence gate says when looprig observed nothing itself.
 * Exported for the tests that hold a report to saying it.
 */
export const SELF_REPORTED =
  'as the agent reported them: looprig did not observe what they describe';

function evidenceGate(ctx: GateContext, gate: GateOf<'evidence'>): GateOutcome {
  if (gate.observed === true) return observedEvidenceGate(ctx, gate);
  const records = ctx.evidence(gate.kind, gate.scope);
  const pass = records.length >= gate.min;
  const evidence = {ids: records.map(r => r.id).slice(0, MAX_REPORTED)};
  if (pass) {
    return {
      pass,
      // Said every time, so that a report of the run does not read as
      // though something was checked: this gate counts what was written.
      message: `${records.length} "${gate.kind}" evidence record(s), ${SELF_REPORTED}.`,
      evidence: {...evidence, selfReported: true},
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

/**
 * Evidence looprig observed: a command it ran itself. A run counts when it
 * exited as expected and, unless the gate says otherwise, when nothing in the
 * working tree has changed since. What the agent says about a run it made on
 * its own is never counted here.
 */
function observedEvidenceGate(
  ctx: GateContext,
  gate: GateOf<'evidence'>
): GateOutcome {
  const expectExit = gate.expectExit ?? 0;
  const mustBeFresh = gate.fresh !== false;
  const now = mustBeFresh ? ctx.fingerprint() : null;
  if (mustBeFresh && now === null) {
    return unjudged(
      `Whether an observed "${gate.kind}" run is of the code as it is now cannot be told: that needs a git working tree, and this is not one (or git is not installed). Stop and tell the user; a person can run \`git init\`, or set "fresh": false on this gate.`
    );
  }
  const observed = ctx
    .evidence(gate.kind, gate.scope)
    .filter(record => record.source === 'observed');
  // With `commands`, only a run of exactly one of them is the run asked for.
  const wanted = gate.commands?.map(normalizeCommand);
  const counted: EvidenceRecord[] = [];
  let otherCommand = 0;
  let wrongExit = 0;
  let stale = 0;
  let tooWeak = 0;
  for (const record of observed) {
    if (
      wanted !== undefined &&
      !wanted.includes(normalizeCommand(record.command ?? ''))
    ) {
      otherCommand++;
    } else if (record.exitCode !== expectExit) wrongExit++;
    else if (mustBeFresh && record.fingerprint !== now) stale++;
    else if (gate.rejectWeak === true && record.weak != null) tooWeak++;
    else counted.push(record);
  }
  const evidence = {
    ids: counted.map(record => record.id).slice(0, MAX_REPORTED),
    observed: observed.length,
    otherCommand,
    wrongExit,
    stale,
    tooWeak,
  };
  const caveats = [
    ...new Set(
      counted.flatMap(record => (record.weak == null ? [] : [record.weak]))
    ),
  ];
  if (counted.length >= gate.min) {
    return {
      pass: true,
      message:
        `${counted.length} observed "${gate.kind}" run(s) exited ${expectExit}${mustBeFresh ? ' on the working tree as it is now' : ''}.` +
        (caveats.length > 0 ? ` Caveat: ${caveats.join(' ')}` : ''),
      evidence,
    };
  }
  const where = gate.scope === 'phase' ? ' in this phase' : ' in this run';
  const reasons = [
    otherCommand > 0
      ? `${otherCommand} ran a command other than the one this gate asks for`
      : '',
    wrongExit > 0 ? `${wrongExit} did not exit ${expectExit}` : '',
    stale > 0
      ? `${stale} ran before the last change to the working tree, so prove nothing about it`
      : '',
    tooWeak > 0 ? `${tooWeak} proved too little` : '',
  ].filter(reason => reason !== '');
  return {
    pass: false,
    message:
      gate.message ??
      `Found ${counted.length} observed "${gate.kind}" run(s)${where} that count; ${gate.min} required${reasons.length > 0 ? ` (${reasons.join('; ')})` : ''}. Have looprig run ${wanted === undefined ? 'the command' : `exactly ${wanted.map(command => `\`${command}\``).join(' or ')}`} so it sees the result itself: the evidence_observe tool (kind "${gate.kind}"), or \`looprig observe --kind ${gate.kind} -- ${wanted?.[0] ?? '<command>'}\`${mustBeFresh ? ', after your last edit' : ''}. What you report with evidence_add does not count here.`,
    evidence,
  };
}

function outputGate(ctx: GateContext, gate: GateOf<'output'>): GateOutcome {
  const spec = ctx.phase.outputs[gate.key];
  if (spec === undefined) {
    return unjudged(
      `Phase "${ctx.phase.id}" does not declare an output "${gate.key}", so it cannot be checked. Fix the loop definition.`
    );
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
        ? `${gate.key} = ${describeValue(value)}`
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
    return unjudged(
      `No snapshot of ${gate.paths.join(', ')} was taken when phase "${ctx.phase.id}" was entered, so "unchanged" cannot be proven. This is a looprig fault, not yours: stop and report it.`
    );
  }
  const after = hashFiles(ctx.root, gate.paths);
  const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(file => before[file] !== after[file])
    .sort();
  if (changed.length === 0) {
    return {
      pass: true,
      message:
        Object.keys(after).length === 0
          ? // Said plainly: "0 unchanged" would read as protection.
            `No file matches ${gate.paths.join(', ')}, then or now, so there was nothing to protect. A file added there would be caught; files under node_modules, .git and other skipped folders are never looked at.`
          : `${Object.keys(after).length} protected file(s) unchanged.`,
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

function scopeGate(ctx: GateContext, gate: GateOf<'scope'>): GateOutcome {
  const changed = ctx.changes();
  const globs = gate.paths.join(', ');
  if (changed === null) {
    return unjudged(
      `What changed since phase "${ctx.phase.id}" began cannot be told, so "only ${globs} changed" cannot be proven. That needs a git working tree and a record of how it stood when the phase was entered. Stop and tell the user; a person can run \`git init\` and start the run again, or remove \`allow\` from the phase.`
    );
  }
  const allowed = gate.paths.map(glob => compileGlob(glob));
  const outside = changed.filter(
    file => !allowed.some(pattern => pattern.test(file))
  );
  if (outside.length === 0) {
    return {
      pass: true,
      message: `${changed.length} file(s) changed in this phase, all within ${globs}.`,
      evidence: {changed: changed.slice(0, MAX_REPORTED)},
    };
  }
  const shown = outside.slice(0, MAX_REPORTED);
  return {
    pass: false,
    message:
      gate.message ??
      `Phase "${ctx.phase.id}" may only change ${globs}, and these were added, changed or removed as well: ${shown.join(', ')}. Put them back as they were when the phase began. If one of them really belongs to this work, stop and say so: widening the phase's \`allow\` list is a person's decision.`,
    evidence: {outside: shown, total: outside.length},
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
  const waiting =
    gate.message ??
    `Phase "${ctx.phase.id}" needs human approval. Summarize what you did and end your turn; a human approves from their own terminal.`;
  const problems = ctx.approvalProblems();
  return {
    pass: false,
    // An approval that was refused is said so: otherwise the person who gave
    // it would be asked again without being told why it did not count.
    message:
      problems.length === 0
        ? waiting
        : `${waiting}\n${problems.slice(0, MAX_REPORTED).join('\n')}`,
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
    return unjudged(
      `Artifact "${gate.name}" is recorded at "${record.path}", which is outside the repository. This is a looprig fault: stop and report it.`
    );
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
    return unjudged(
      `No custom gate named "${gate.name}" is registered${known ? ` (registered: ${known})` : ''}. Register it, or fix the name in the loop definition.`
    );
  }
  const returned: unknown = await implementation(ctx, gate);
  const parsed = gateOutcomeSchema.safeParse(returned);
  if (!parsed.success) {
    return {
      pass: false,
      message: `Custom gate "${gate.name}" returned ${truncate(describeValue(returned), 200)} instead of { pass: boolean, message: string }. Fix the gate so it reports a result.`,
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
    case 'scope':
      return scopeGate(ctx, gate);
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
    results.push(toResult(gate.id, gate.type, isEnforced(gate), outcome));
  }
  return results;
}

/**
 * Turns what a gate reported into the result that is recorded. A gate that
 * was not judged has not passed, whatever it claimed, and evidence that
 * cannot be stored is replaced by a note saying so rather than failing the
 * whole evaluation when it is written.
 */
export function toResult(
  gate: string,
  type: GateType,
  enforced: boolean,
  outcome: GateOutcome
): GateResult {
  const evaluated = outcome.evaluated !== false;
  let evidence = outcome.evidence ?? {};
  try {
    canonicalJson(evidence);
  } catch (error) {
    evidence = {unrecorded: errorChain(error)};
  }
  return {
    gate,
    type,
    pass: outcome.pass && evaluated,
    evaluated,
    enforced,
    message: outcome.message,
    evidence,
  };
}
