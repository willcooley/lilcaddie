import {spawn, spawnSync, type ChildProcess} from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  ENV,
  LilCaddieError,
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
  lf,
  matchFiles,
  readEnv,
  resolveProgram,
  tailLines,
  truncate,
  whyUnread,
} from '@lilcaddie/shared';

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

const MAX_REPORTED = 50;
/** The largest file a gate reads: one it searches, or a reviewer's document. */
const MAX_FILE_READ_BYTES = 2 * 1024 * 1024;
const MAX_GREP_LINE_CHARS = 10_000;
const MAX_COMMAND_OUTPUT_CHARS = 64_000;
const OUTPUT_DROPPED_NOTE = '… [earlier output truncated]';
const OUTPUT_KEEP_CHARS = MAX_COMMAND_OUTPUT_CHARS - 200;
const KILL_GRACE_MS = 5_000;
export const TIMEOUT_EXIT_CODE = 124;
const STOPPED_EXIT_CODE = 143;
const STOPPED_NOTE = '[stopped]';

export interface ExecOptions {
  readonly cwd?: string | undefined;
  readonly timeoutMs?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface ExecResult {
  readonly code: number;
  readonly timedOut: boolean;
  readonly output: string;
  readonly ran?: boolean | undefined;
}

const NOT_FOUND_EXIT_CODES: ReadonlySet<number> = new Set([127, 9009]);

const WINDOWS_NOT_FOUND =
  'is not recognized as an internal or external command';

const CMD_BUILTINS: ReadonlySet<string> = new Set(
  'assoc break call cd chdir cls color copy date del dir echo endlocal erase exit for ftype goto if md mkdir mklink move path pause popd prompt pushd rd rem ren rename rmdir set setlocal shift start time title type ver verify vol'.split(
    ' '
  )
);
const DEFAULT_PATHEXT = '.COM;.EXE;.BAT;.CMD';

export interface ProgramSearch {
  readonly cwd: string;
  readonly searchPath: string;
  readonly pathExt?: string | undefined;
}

/**
 * Whether the program a command begins with is nowhere cmd.exe would look.
 * cmd answers a missing program with exit 1 and a sentence in the system's
 * language, so the sentence alone cannot tell "not there" from "failed".
 * False whenever that cannot be told from the command's first word.
 */
export function windowsProgramMissing(
  command: string,
  search: ProgramSearch
): boolean {
  const name = /^\s*([\w.-]+)(?=\s|$)/.exec(command)?.[1];
  if (name === undefined || CMD_BUILTINS.has(name.toLowerCase())) return false;
  const suffixes = [
    '',
    ...(search.pathExt ?? DEFAULT_PATHEXT)
      .split(';')
      .filter(suffix => suffix !== ''),
  ];
  const directories = [
    search.cwd,
    ...search.searchPath.split(';').filter(directory => directory !== ''),
  ];
  return !directories.some(directory =>
    suffixes.some(suffix => {
      try {
        return fs.statSync(path.join(directory, `${name}${suffix}`)).isFile();
      } catch {
        return false;
      }
    })
  );
}

export function didRun(result: ExecResult): boolean {
  return (
    result.ran !== false &&
    !NOT_FOUND_EXIT_CODES.has(result.code) &&
    !(result.code === 1 && result.output.includes(WINDOWS_NOT_FOUND))
  );
}

export interface GateOutcome {
  readonly pass: boolean;
  readonly message: string;
  readonly evidence?: Readonly<Record<string, unknown>> | undefined;
  readonly evaluated?: boolean | undefined;
}

export interface GateResult {
  readonly gate: string;
  readonly type: GateType;
  readonly pass: boolean;
  readonly evaluated: boolean;
  readonly enforced: boolean;
  readonly message: string;
  readonly evidence: Readonly<Record<string, unknown>>;
}

export function blocks(result: {
  readonly pass: boolean;
  readonly enforced: boolean;
}): boolean {
  return !result.pass && result.enforced;
}

export function gatesPass(
  results: ReadonlyArray<{readonly pass: boolean; readonly enforced: boolean}>
): boolean {
  return !results.some(blocks);
}

export interface EvidenceRecord {
  readonly id: number;
  readonly source?: EvidenceSource | undefined;
  readonly command?: string | null | undefined;
  readonly exitCode?: number | null | undefined;
  readonly fingerprint?: string | null | undefined;
  readonly weak?: string | null | undefined;
}

export type FileHashes = Readonly<Record<string, string>>;

export interface GateContext {
  readonly root: string;
  readonly phase: Phase;
  exec(command: string, options?: ExecOptions): Promise<ExecResult>;
  evidence(kind: string, scope: 'phase' | 'run'): readonly EvidenceRecord[];
  outputs(): Readonly<Record<string, unknown>>;
  approvals(): ReadonlyArray<{id: number; by: string}>;
  approvalProblems(): readonly string[];
  artifact(name: string): {path: string; sha256: string} | null;
  phaseSnapshot(): Readonly<Record<string, FileHashes>>;
  fingerprint(): string | null;
  changes(): readonly string[] | null;
  memories(prefix: string): readonly KeyedMemory[];
  /** The reviewer's instructions issued in this visit to the phase; null when none were. */
  instructions(): IssuedInstructions | null;
  /**
   * Says the gate wrote or deleted this file or folder, a path in the repository. A pass is recorded only for
   * files that did not change while the gates ran; a change the gate made itself is its own and does not count.
   */
  wrote(file: string): void;
}

export interface IssuedInstructions {
  /** Where the instructions were written. */
  readonly path: string;
  /** The fingerprint they were issued with. */
  readonly fingerprint: string;
  /** Whether their file is still as it was written. */
  readonly unedited: boolean;
  /** The fingerprint of the specification and change as they are now, or why it cannot be worked out. */
  readonly now: NowFingerprint;
  /** The document the reviewer writes. */
  readonly document: string;
}

export type NowFingerprint =
  {readonly fingerprint: string} | {readonly problem: string};

export interface KeyedMemory {
  readonly key: string;
  readonly kind: string;
  readonly content: string;
  readonly createdAt: string;
  readonly thisRun: boolean;
}

export type CustomGate = (
  context: GateContext,
  gate: GateOf<'custom'>
) => unknown;
export type GateRegistry = Readonly<Record<string, CustomGate>>;

const gateOutcomeSchema = z.object({
  pass: z.boolean(),
  message: z.string().min(1),
  evidence: z.record(z.string(), z.unknown()).optional(),
  evaluated: z.boolean().optional(),
});

function unjudged(
  message: string,
  evidence?: Readonly<Record<string, unknown>>
): GateOutcome {
  return {pass: false, evaluated: false, message, evidence};
}

function killProcessTree(child: ChildProcess): void {
  const pid = child.pid;
  if (pid === undefined) return;
  if (process.platform === 'win32') {
    const taskkill = resolveProgram('taskkill');
    if (taskkill === null) {
      child.kill('SIGKILL');
      return;
    }
    spawnSync(taskkill, ['/pid', String(pid), '/T', '/F'], {
      windowsHide: true,
    });
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

export async function execCommand(
  root: string,
  command: string,
  options: ExecOptions = {}
): Promise<ExecResult> {
  const runner = commandRunner();
  if (runner === undefined) return execCommandHere(root, command, options);
  assertCwdInside(root, options);
  return execOnRunner(
    runner,
    command,
    options,
    options.timeoutMs ?? DEFAULT_GATE_TIMEOUT_MS
  );
}

function assertCwdInside(root: string, options: ExecOptions): string {
  const cwd = path.resolve(root, options.cwd ?? '.');
  if (cwd !== path.resolve(root) && !isInside(root, cwd)) {
    throw new LilCaddieError(
      `Command working directory "${options.cwd}" is outside the repository.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Use a `cwd` relative to the repository root, such as "packages/core".',
      }
    );
  }
  if (!isDirectory(cwd)) {
    throw new LilCaddieError(
      `Command working directory "${options.cwd ?? '.'}" does not exist.`,
      {
        code: 'E_INVALID_INPUT',
        hint: "Create the directory, or correct the gate's `cwd`.",
      }
    );
  }
  return cwd;
}

export type ChildMarks = Parameters<typeof childEnv>[0];

const GATE_MARKS: ChildMarks = {[ENV.gate]: '1'};

export async function execCommandHere(
  root: string,
  command: string,
  options: ExecOptions = {},
  marks: ChildMarks = GATE_MARKS
): Promise<ExecResult> {
  const cwd = assertCwdInside(root, options);
  const timeoutMs = options.timeoutMs ?? DEFAULT_GATE_TIMEOUT_MS;
  return new Promise<ExecResult>(resolve => {
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process, javascript.lang.security.audit.spawn-shell-true.spawn-shell-true
    const child = spawn(command, {
      cwd,
      shell: true,
      env: childEnv(marks),
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let dropped = false;
    let timedOut = false;
    let stopped = false;
    let settled = false;
    let graceTimer: NodeJS.Timeout | undefined;
    const timeoutNote = `[timed out after ${timeoutMs}ms]`;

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
      options.signal?.removeEventListener('abort', stop);
      let text = output;
      if (dropped || text.length > OUTPUT_KEEP_CHARS) {
        text = `${OUTPUT_DROPPED_NOTE}\n${text.slice(-OUTPUT_KEEP_CHARS)}`;
      }
      if (note !== undefined) text = text === '' ? note : `${text}\n${note}`;
      resolve({code, timedOut, output: text, ...(ran ? {} : {ran})});
    };

    const timeoutTimer = setTimeout(() => {
      if (stopped) return;
      timedOut = true;
      killProcessTree(child);
      graceTimer = setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
        finish(TIMEOUT_EXIT_CODE, timeoutNote);
      }, KILL_GRACE_MS);
    }, timeoutMs);

    function stop(): void {
      if (settled || timedOut || stopped) return;
      stopped = true;
      killProcessTree(child);
      graceTimer = setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
        finish(STOPPED_EXIT_CODE, STOPPED_NOTE);
      }, KILL_GRACE_MS);
    }
    options.signal?.addEventListener('abort', stop, {once: true});
    if (options.signal?.aborted === true) stop();

    child.on('error', error => {
      finish(1, `[could not run: ${errorChain(error)}]`, false);
    });
    child.on('close', code => {
      if (timedOut) {
        finish(TIMEOUT_EXIT_CODE, timeoutNote);
      } else if (stopped) {
        finish(STOPPED_EXIT_CODE, STOPPED_NOTE);
      } else if (
        code === 1 &&
        process.platform === 'win32' &&
        windowsProgramMissing(command, {
          cwd,
          searchPath: readEnv('PATH') ?? '',
          pathExt: readEnv('PATHEXT'),
        })
      ) {
        finish(code, undefined, false);
      } else {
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
    return unjudged(
      `\`${gate.run}\` could not be run, so its exit code says nothing about what this gate checks (it expects ${gate.expectExit}). Stop and tell the user: the program it names is not installed or not on the PATH, or the machine that runs commands did not answer.\n--- output ---\n${output}`,
      evidence
    );
  }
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
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  const pattern = new RegExp(gate.pattern, gate.flags);
  const hits: string[] = [];
  const skipped: string[] = [];
  for (const file of matchFiles(ctx.root, gate.path)) {
    const absolute = path.join(ctx.root, file);
    if (fs.statSync(absolute).size > MAX_FILE_READ_BYTES) {
      skipped.push(file);
      continue;
    }
    const lines = fs.readFileSync(absolute, 'utf8').split(/\r?\n/);
    for (const [index, line] of lines.entries()) {
      if (hits.length >= MAX_REPORTED) break;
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

export const SELF_REPORTED =
  'as the agent reported them: lilcaddie did not observe what they describe';

function evidenceGate(ctx: GateContext, gate: GateOf<'evidence'>): GateOutcome {
  if (gate.observed === true) return observedEvidenceGate(ctx, gate);
  const records = ctx.evidence(gate.kind, gate.scope);
  const pass = records.length >= gate.min;
  const evidence = {ids: records.map(r => r.id).slice(0, MAX_REPORTED)};
  if (pass) {
    return {
      pass,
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
      `Found ${counted.length} observed "${gate.kind}" run(s)${where} that count; ${gate.min} required${reasons.length > 0 ? ` (${reasons.join('; ')})` : ''}. Have lilcaddie run ${wanted === undefined ? 'the command' : `exactly ${wanted.map(command => `\`${command}\``).join(' or ')}`} so it sees the result itself: the evidence_observe tool (kind "${gate.kind}"), or \`lilcaddie observe --kind ${gate.kind} -- ${wanted?.[0] ?? '<command>'}\`${mustBeFresh ? ', after your last edit' : ''}. What you report with evidence_add does not count here.`,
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
      `No snapshot of ${gate.paths.join(', ')} was taken when phase "${ctx.phase.id}" was entered, so "unchanged" cannot be proven. This is a lilcaddie fault, not yours: stop and report it.`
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
          ? `No file matches ${gate.paths.join(', ')}, then or now, so there was nothing to protect. A file added there would be caught; files under node_modules, .git and other skipped folders are never looked at.`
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
      `Artifact "${gate.name}" is recorded at "${record.path}", which is outside the repository. This is a lilcaddie fault: stop and report it.`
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

/** The line a reviewer's document carries to show it was written from these instructions. */
export function instructionsLine(fingerprint: string): string {
  return `Instructions: ${fingerprint}`;
}

function instructedGate(
  ctx: GateContext,
  gate: GateOf<'instructed'>
): GateOutcome {
  const issued = ctx.instructions();
  if (issued === null) {
    return {
      pass: false,
      message:
        gate.message ??
        `No instructions were issued for the reviewer in this visit to phase "${ctx.phase.id}". Ask for them with the instructions_issue tool (or \`lilcaddie instructions issue\`), and give them, unchanged, to a session that has not seen the work.`,
    };
  }
  const evidence = {path: issued.path, fingerprint: issued.fingerprint};
  if (!issued.unedited) {
    return {
      pass: false,
      message: `${issued.path} was edited or deleted after lilcaddie wrote it. The reviewer is to be given the instructions as issued: ask for them again with instructions_issue, and hand them over unchanged.`,
      evidence,
    };
  }
  if ('problem' in issued.now) {
    return unjudged(
      `The specification and the change could not be compared with those the instructions were issued for: ${issued.now.problem}`,
      evidence
    );
  }
  const now = issued.now.fingerprint;
  if (now !== issued.fingerprint) {
    return {
      pass: false,
      message: `The specification or the change has changed since the instructions were issued (fingerprint ${issued.fingerprint}, now ${now}). Ask for them again with instructions_issue, and have the review made from the new ones.`,
      evidence: {...evidence, now},
    };
  }
  const absolute = path.resolve(ctx.root, issued.document);
  let text: string | null = null;
  let unread = 'it is outside the repository';
  if (isInside(ctx.root, absolute)) {
    try {
      if (fs.statSync(absolute).size <= MAX_FILE_READ_BYTES) {
        text = fs.readFileSync(absolute, 'utf8');
      } else {
        unread = `it is larger than ${MAX_FILE_READ_BYTES} bytes`;
      }
    } catch (error) {
      unread = whyUnread(error);
    }
  }
  const line = instructionsLine(issued.fingerprint);
  if (
    text === null ||
    !lf(text)
      .split('\n')
      .some(each => each.trim() === line)
  ) {
    return {
      pass: false,
      message: `${issued.document} ${text === null ? `cannot be read (${unread})` : 'does not name the fingerprint of the instructions issued on a line of its own'}: it must carry the line "${line}", to show it was written from them.`,
      evidence: {...evidence, document: issued.document},
    };
  }
  return {
    pass: true,
    message: `${issued.document} was written from the instructions issued in this visit (${issued.fingerprint}), and the specification and change are as they were.`,
    evidence: {...evidence, document: issued.document},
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
    case 'instructed':
      return instructedGate(ctx, gate);
    default:
      return assertNever(gate, 'gate type');
  }
}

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
