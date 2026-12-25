import {spawn, spawnSync, type ChildProcess} from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {StringDecoder} from 'node:string_decoder';
import {setImmediate} from 'node:timers/promises';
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
  isLilCaddieError,
  lf,
  matchFiles,
  readEnv,
  resolveProgram,
  tailLines,
  truncate,
  whyUnread,
  withoutSecrets,
} from '@lilcaddie/shared';

import type {EvidenceMethod, EvidenceSource} from '../store/schema.js';
import {
  keptReviewSchema,
  type KeptFinding,
  type KeptReview,
} from './kept_review.js';
import {standardsGate} from '../standards/gate.js';
import type {StandardsAccess} from '../standards/record.js';
import {commandRunner, execOnRunner} from './remote_exec.js';
import {
  DEFAULT_GATE_TIMEOUT_MS,
  LONGEST_TIMER_MS,
  NOT_JUDGED,
  checkOutput,
  isEnforced,
  normalizeCommand,
  type Gate,
  type GateOf,
  type GateType,
  type Phase,
} from './definition.js';
import {
  MAX_WAIVER_FIELD_CHARS,
  findingSchema,
  setAside,
  type Finding,
  type WaiverMatch,
} from './waivers.js';

/** The most matches, files or records a gate's message and evidence name. */
export const MAX_REPORTED = 50;
/** The most findings a gate may hand over for waivers to be applied: past it, not every finding was seen, and none is set aside. */
export const MAX_WAIVABLE_FINDINGS = 2_000;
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
  /** Whether it is one of the project's own commands, not one a loop names. A runner asks for the agreement to those. */
  readonly projectCommand?: boolean | undefined;
  /** Whether it is the command of a rule pack that is tried without a run, which needs no loop to be defined. */
  readonly packCommand?: boolean | undefined;
  /** The digest of the definitions it was taken from. A runner runs a loop's or a rule pack's command only where a person agreed to those. */
  readonly definitions?: string | undefined;
}

export interface ExecResult {
  readonly code: number;
  readonly timedOut: boolean;
  readonly output: string;
  readonly ran?: boolean | undefined;
  /** Whether some of the output was dropped, so that `output` is only its end. */
  readonly cut?: boolean | undefined;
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

/** What a gate's verdict rests on. A built-in gate states it under `basis` in its evidence. */
export const GATE_BASES = [
  'observed',
  'reported',
  'exit-code',
  'files',
  'approval',
] as const;
export type GateBasis = (typeof GATE_BASES)[number];

function withBasis(
  basis: GateBasis | typeof NOT_JUDGED,
  outcome: GateOutcome
): GateOutcome {
  return {...outcome, evidence: {...outcome.evidence, basis}};
}

export interface GateOutcome {
  readonly pass: boolean;
  readonly message: string;
  readonly evidence?: Readonly<Record<string, unknown>> | undefined;
  readonly evaluated?: boolean | undefined;
  /**
   * What a failing gate found, one by one, so that a waiver can cover one. The list must hold every reason the gate
   * failed: a gate whose every finding is waived passes. A gate that fails for another reason as well leaves it out.
   */
  readonly findings?: readonly Finding[] | undefined;
  /** True when there were more findings than the gate handed over. */
  readonly findingsCut?: boolean | undefined;
  /** What a gate that read a review document kept of it, for the record of the judging. */
  readonly review?: KeptReview | undefined;
}

export interface GateResult {
  readonly gate: string;
  readonly type: GateType;
  readonly pass: boolean;
  readonly evaluated: boolean;
  readonly enforced: boolean;
  readonly message: string;
  readonly evidence: Readonly<Record<string, unknown>>;
  /** What the gate kept of the review document it read. It goes into the event of the judging. */
  readonly review?: KeptReview | undefined;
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
  /** How whoever recorded it says it was made; null or absent when they did not say. */
  readonly method?: EvidenceMethod | null | undefined;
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
  /** The files changed since the run began, in every phase; null when that cannot be told. */
  runChanges(): readonly string[] | null;
  memories(prefix: string): readonly KeyedMemory[];
  /** The reviewer's instructions issued in this visit to the phase; null when none were. */
  instructions(): IssuedInstructions | null;
  /**
   * Says the gate wrote or deleted this file or folder, a path in the repository. A pass is recorded only for
   * files that did not change while the gates ran; a change the gate made itself is its own and does not count.
   */
  wrote(file: string): void;
  /** The waivers in force for this judging. Without any, every finding counts. */
  readonly waivers?: readonly WaiverMatch[] | undefined;
  /**
   * The findings that reviews kept on earlier visits to this phase, each with the severity and problem it was
   * first kept with. Absent where there is no run behind the judging; a gate reads that as none.
   */
  earlierFindings?(): readonly KeptFinding[];
  /**
   * What a standards gate reads from the store: the library by its hash, the sign-offs, and what earlier judgings of
   * the run recorded. Absent where there is no store behind the judging; a standards gate then cannot be judged.
   */
  standards?(): StandardsAccess;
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
  findings: z.unknown().optional(),
  findingsCut: z.boolean().optional(),
  review: z.unknown().optional(),
});

const findingsSchema = z.array(findingSchema).max(MAX_WAIVABLE_FINDINGS);

function unjudged(
  message: string,
  evidence?: Readonly<Record<string, unknown>>
): GateOutcome {
  return withBasis(NOT_JUDGED, {
    pass: false,
    evaluated: false,
    message,
    evidence,
  });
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

/**
 * How gates run commands in `root`. A gate says where a command runs, for how
 * long and until when; whose it is and what it was taken from is said here.
 */
export function gateExec(
  root: string,
  definitions: () => string,
  sentAs: Pick<ExecOptions, 'packCommand'> = {}
): GateContext['exec'] {
  return (command, {cwd, timeoutMs, signal} = {}) =>
    execCommand(root, command, {
      cwd,
      timeoutMs,
      signal,
      ...sentAs,
      definitions: commandRunner() === undefined ? undefined : definitions(),
    });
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
  const timeoutMs = Math.min(
    options.timeoutMs ?? DEFAULT_GATE_TIMEOUT_MS,
    LONGEST_TIMER_MS
  );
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

    // One decoder for each stream: a character split across two chunks is read whole.
    const capture = (): ((chunk: Buffer) => void) => {
      const decoder = new StringDecoder('utf8');
      return chunk => {
        output += decoder.write(chunk);
        if (output.length > MAX_COMMAND_OUTPUT_CHARS * 2) {
          output = output.slice(-MAX_COMMAND_OUTPUT_CHARS);
          dropped = true;
        }
      };
    };
    child.stdout.on('data', capture());
    child.stderr.on('data', capture());

    const finish = (code: number, note?: string, ran = true): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutTimer);
      clearTimeout(graceTimer);
      options.signal?.removeEventListener('abort', stop);
      let text = output;
      const cut = dropped || text.length > OUTPUT_KEEP_CHARS;
      if (cut) {
        text = `${OUTPUT_DROPPED_NOTE}\n${text.slice(-OUTPUT_KEEP_CHARS)}`;
      }
      if (note !== undefined) text = text === '' ? note : `${text}\n${note}`;
      resolve({
        code,
        timedOut,
        output: text,
        ...(ran ? {} : {ran}),
        ...(cut ? {cut} : {}),
      });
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

const EXIT_CODE_ONLY =
  'Judged by exit code only: lilcaddie did not look at what the command checked.';

async function commandGate(
  ctx: GateContext,
  gate: GateOf<'command'>
): Promise<GateOutcome> {
  const result = await ctx.exec(gate.run, {
    cwd: gate.cwd,
    timeoutMs: gate.timeoutMs,
  });
  const output = withoutSecrets(tailLines(result.output, gate.tailLines));
  const evidence = {exit: result.code, timedOut: result.timedOut, output};
  if (result.ran === false || (gate.expectExit !== 0 && !didRun(result))) {
    return unjudged(
      `\`${gate.run}\` could not be run, so its exit code says nothing about what this gate checks (it expects ${gate.expectExit}). Stop and tell the user: the program it names is not installed or not on the PATH, or the machine that runs commands did not answer.\n--- output ---\n${output}`,
      evidence
    );
  }
  const pass = !result.timedOut && result.code === gate.expectExit;
  if (pass) {
    return {
      pass,
      message: `\`${gate.run}\` exited ${result.code}. ${EXIT_CODE_ONLY}`,
      evidence,
    };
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

export interface GrepMatches {
  /** Each matching line as `file:line: text`, up to the number asked for. */
  readonly hits: readonly string[];
  /** The same matches, one finding each. */
  readonly findings: readonly Finding[];
  /** Files too large to read. */
  readonly skipped: readonly string[];
  /** False when `goOn` said to stop before every file was read. */
  readonly finished: boolean;
}

/** Reads the given files of the repository for a grep gate's pattern, asking `goOn` before each file. */
export function grepLines(
  root: string,
  gate: GateOf<'grep'>,
  files: readonly string[],
  goOn: () => boolean = () => true,
  most: number = MAX_REPORTED
): GrepMatches {
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  const pattern = new RegExp(gate.pattern, gate.flags);
  const findings: Finding[] = [];
  const skipped: string[] = [];
  const matches = (finished: boolean): GrepMatches => ({
    hits: findings.map(findingLine),
    findings,
    skipped,
    finished,
  });
  for (const file of files) {
    if (!goOn()) return matches(false);
    const absolute = path.join(root, file);
    if (fs.statSync(absolute).size > MAX_FILE_READ_BYTES) {
      skipped.push(file);
      continue;
    }
    const lines = fs.readFileSync(absolute, 'utf8').split(/\r?\n/);
    for (const [index, line] of lines.entries()) {
      if (findings.length >= most) break;
      if (pattern.test(line.slice(0, MAX_GREP_LINE_CHARS))) {
        findings.push({
          rule: gate.pattern.slice(0, MAX_WAIVER_FIELD_CHARS),
          file,
          line: index + 1,
          text: line.trim().slice(0, 160),
        });
      }
    }
  }
  return matches(true);
}

/** A finding as a gate's message shows it: `file:line: text`. */
export function findingLine(finding: Finding): string {
  const where =
    finding.line === undefined
      ? finding.file
      : `${finding.file}:${finding.line}`;
  return `${where}: ${finding.text}`;
}

/** What a grep gate that wants its pattern absent says when it is found. */
export function grepFoundMessage(
  gate: GateOf<'grep'>,
  hits: readonly string[]
): string {
  return (
    gate.message ??
    `Remove these matches of /${gate.pattern}/:\n${hits.join('\n')}`
  );
}

function grepGate(ctx: GateContext, gate: GateOf<'grep'>): GateOutcome {
  // One more than can be waived is asked for, so that a list that was cut is known to be.
  const found = grepLines(
    ctx.root,
    gate,
    matchFiles(ctx.root, gate.path),
    undefined,
    gate.absent ? MAX_WAIVABLE_FINDINGS + 1 : MAX_REPORTED
  );
  const hits = found.hits.slice(0, MAX_REPORTED);
  const globs = gate.path.join(', ');
  const pass = gate.absent ? hits.length === 0 : hits.length > 0;
  const evidence = {
    hits,
    skippedLargeFiles: found.skipped.slice(0, MAX_REPORTED),
  };
  if (pass && gate.absent && found.skipped.length > 0) {
    return unjudged(
      `Whether /${gate.pattern}/ is absent from ${globs} cannot be told: ${found.skipped.length} file(s) larger than ${MAX_FILE_READ_BYTES} bytes were not read (${found.skipped.slice(0, MAX_REPORTED).join(', ')}). Stop and tell the user; a person can narrow the gate's \`path\` so that it leaves them out.`,
      evidence
    );
  }
  if (pass) {
    return {
      pass,
      message: `/${gate.pattern}/ is ${gate.absent ? 'absent from' : 'present in'} ${globs}.`,
      evidence,
    };
  }
  if (!gate.absent) {
    return {
      pass,
      message:
        gate.message ??
        `Expected /${gate.pattern}/ somewhere in ${globs}; none found.`,
      evidence,
    };
  }
  const findingsCut = found.findings.length > MAX_WAIVABLE_FINDINGS;
  return {
    pass,
    message: grepFoundMessage(gate, hits),
    evidence,
    findings: found.findings.slice(0, MAX_WAIVABLE_FINDINGS),
    findingsCut,
  };
}

const STATE_THE_METHOD =
  'Record it again and state the method: "separate" when a session that did not write the work made it, "author" when the session that wrote the work did.';

export const SELF_REPORTED =
  'as the agent reported them: lilcaddie did not observe what they describe';

function evidenceGate(ctx: GateContext, gate: GateOf<'evidence'>): GateOutcome {
  if (gate.observed === true) return observedEvidenceGate(ctx, gate);
  const found = ctx.evidence(gate.kind, gate.scope);
  const records: EvidenceRecord[] = [];
  const refused = new Set<string>();
  let noMethod = 0;
  let tooWeak = 0;
  for (const record of found) {
    if (gate.needsMethod === true && record.method == null) noMethod++;
    else if (gate.rejectWeak === true && record.weak != null) {
      tooWeak++;
      refused.add(record.weak);
    } else records.push(record);
  }
  const pass = records.length >= gate.min;
  const evidence = {ids: records.map(r => r.id).slice(0, MAX_REPORTED)};
  if (pass) {
    const caveats = [
      ...new Set(
        records.flatMap(record => (record.weak == null ? [] : [record.weak]))
      ),
    ];
    return {
      pass,
      message:
        `${records.length} "${gate.kind}" evidence record(s), ${SELF_REPORTED}.` +
        (caveats.length > 0 ? ` Caveat: ${caveats.join(' ')}` : ''),
      evidence: {...evidence, selfReported: true},
    };
  }
  const where = gate.scope === 'phase' ? ' in this phase' : ' in this run';
  if (noMethod === 0 && tooWeak === 0) {
    return {
      pass,
      message:
        gate.message ??
        `Found ${records.length} "${gate.kind}" evidence record(s)${where}; ${gate.min} required. Do the work, then record what you observed with the evidence_add tool (kind "${gate.kind}"), including the actual output.`,
      evidence,
    };
  }
  const reasons = [
    noMethod > 0 ? `${noMethod} did not say how it was made` : '',
    tooWeak > 0
      ? `${tooWeak} carry a caveat this gate does not accept (${[...refused].join(' ')})`
      : '',
  ].filter(reason => reason !== '');
  const advice = [
    noMethod > 0 ? STATE_THE_METHOD : '',
    tooWeak > 0 ? 'Record one that does not carry it.' : '',
  ].filter(line => line !== '');
  return {
    pass,
    message:
      gate.message ??
      `Counted ${records.length} of ${found.length} "${gate.kind}" evidence record(s)${where}; ${gate.min} required: ${reasons.join('; ')}. ${advice.join(' ')}`,
    evidence: {...evidence, noMethod, tooWeak},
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
    return withBasis(NOT_JUDGED, {
      pass: false,
      message: `Custom gate "${gate.name}" returned ${truncate(describeValue(returned), 200)} instead of { pass: boolean, message: string }. Fix the gate so it reports a result.`,
    });
  }
  const {findings, review, ...said} = parsed.data;
  // A review that does not fit is left out, as a list that is not a list of findings is: the gate's own verdict stands.
  const kept = keptReviewSchema.safeParse(review);
  const outcome = kept.success ? {...said, review: kept.data} : said;
  // Nothing of a list that is left out can be set aside.
  const listed = findingsSchema.safeParse(findings);
  return listed.success ? {...outcome, findings: listed.data} : outcome;
}

/** The outcome after the waivers in force are applied: a failing gate whose every finding is covered passes. */
function afterWaivers(
  ctx: GateContext,
  gate: string,
  outcome: GateOutcome
): GateOutcome {
  const {findings, findingsCut, ...rest} = outcome;
  const waivers = ctx.waivers ?? [];
  if (
    rest.pass ||
    rest.evaluated === false ||
    findings === undefined ||
    findingsCut === true ||
    waivers.length === 0
  ) {
    return rest;
  }
  const {left, waived} = setAside(findings, gate, waivers);
  if (waived.length === 0) return rest;
  const ids = [...new Set(waived.map(one => one.waiver))].sort();
  const evidence = {
    ...rest.evidence,
    waived: waived
      .slice(0, MAX_REPORTED)
      .map(one => ({...one.finding, waiver: one.waiver})),
    waivedCount: waived.length,
    waivers: ids,
  };
  const by = `waiver(s) ${ids.join(', ')}`;
  if (left.length === 0) {
    return {
      pass: true,
      message: `Passes: ${waived.length} finding(s) set aside by ${by}.`,
      evidence,
      ...(rest.review === undefined ? {} : {review: rest.review}),
    };
  }
  const shown = left.slice(0, MAX_REPORTED).map(findingLine).join('\n');
  return {
    ...rest,
    message: `${rest.message}\nSet aside by ${by}: ${waived.length} finding(s). Not waived: ${left.length} finding(s):\n${shown}`,
    evidence,
  };
}

/**
 * The basis a built-in gate states when it judges; null for a custom gate,
 * whose own code states its basis, since only it knows what it went by.
 */
export function builtInBasis(gate: Gate): GateBasis | null {
  switch (gate.type) {
    case 'command':
      return 'exit-code';
    case 'evidence':
      return gate.observed === true ? 'observed' : 'reported';
    case 'output':
      return 'reported';
    case 'approval':
      return 'approval';
    case 'file':
    case 'grep':
    case 'unchanged':
    case 'scope':
    case 'artifact':
    case 'instructed':
      return 'files';
    case 'standards':
      // Enforce judges cases and commands by what the project's adapter or command said, so it claims no more than that.
      return gate.stage === 'enforce'
        ? 'exit-code'
        : gate.stage === 'approved'
          ? 'approval'
          : 'files';
    case 'custom':
      return null;
    default:
      return assertNever(gate, 'gate type');
  }
}

async function judgeGate(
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
    case 'standards':
      return standardsGate(ctx, gate);
    default:
      return assertNever(gate, 'gate type');
  }
}

async function runGate(
  ctx: GateContext,
  gate: Gate,
  registry: GateRegistry
): Promise<GateOutcome> {
  const outcome = await judgeGate(ctx, gate, registry);
  // A gate that says it did not evaluate judged nothing, whatever basis it stated.
  if (outcome.evaluated === false || outcome.evidence?.['basis'] === NOT_JUDGED)
    return withBasis(NOT_JUDGED, outcome);
  const basis = builtInBasis(gate);
  return basis === null ? outcome : withBasis(basis, outcome);
}

/**
 * How often commands that ended after their gate had answered may start others, before the gate counts as one that
 * does not end.
 */
const MAX_LATE_ROUNDS = 100;

/** Waits for the commands a gate has under way, and for those they start. False where that does not end. */
async function commandsEnded(
  underWay: Array<Promise<ExecResult>>
): Promise<boolean> {
  for (let round = 0; underWay.length > 0; round++) {
    if (round === MAX_LATE_ROUNDS) return false;
    // Each ends by its own time limit. One that failed is for the gate to have looked at.
    await Promise.allSettled(underWay.splice(0));
    // Lets what waited for them go on, which may start another.
    await setImmediate();
  }
  return true;
}

/** The context of one gate, with what the judging has to know of the commands it starts. */
interface GateSession {
  readonly context: GateContext;
  readonly underWay: Array<Promise<ExecResult>>;
  /** Has a command asked for from now on start nothing, and its promise never settle. */
  close(): void;
}

function sessionFor(ctx: GateContext, refusals: LilCaddieError[]): GateSession {
  const underWay: Array<Promise<ExecResult>> = [];
  let closed = false;
  const ask: GateContext['exec'] = async (command, options) => {
    try {
      return await ctx.exec(command, options);
    } catch (error) {
      if (isLilCaddieError(error, 'E_UNTRUSTED')) refusals.push(error);
      throw error;
    }
  };
  return {
    context: {
      ...ctx,
      exec: (command, options) => {
        // An answer or an error would have the gate go on, with nobody left to hear of it.
        if (closed) return new Promise<ExecResult>(() => undefined);
        const asked = ask(command, options);
        underWay.push(asked);
        return asked;
      },
    },
    underWay,
    close: () => {
      closed = true;
    },
  };
}

/**
 * Judges each gate, and takes its answer once every command it started has ended; one it asks for after that is not
 * started. Where a command of one is refused for want of a person's agreement, that refusal is thrown and nothing is
 * judged.
 */
export async function evaluateGates(
  ctx: GateContext,
  gates: readonly Gate[],
  registry: GateRegistry = {}
): Promise<GateResult[]> {
  const refusals: LilCaddieError[] = [];
  const results: GateResult[] = [];
  for (const gate of gates) {
    const session = sessionFor(ctx, refusals);
    let outcome: GateOutcome;
    try {
      outcome = await runGate(session.context, gate, registry);
    } catch (error) {
      outcome = withBasis(NOT_JUDGED, {
        pass: false,
        message: `Gate "${gate.id}" could not be evaluated: ${errorChain(error)}`,
        evidence: {error: errorChain(error)},
      });
    }
    const ended = await commandsEnded(session.underWay);
    session.close();
    if (!ended) {
      outcome = unjudged(
        `Gate "${gate.id}" could not be evaluated: it went on starting commands after it had answered. Have it wait for each \`context.exec\` before it answers.`
      );
    }
    // Whatever the gate made of it: a judging in which a command was refused is none.
    const [refused] = refusals;
    if (refused !== undefined) throw refused;
    results.push(
      toResult(
        gate.id,
        gate.type,
        isEnforced(gate),
        afterWaivers(ctx, gate.id, outcome)
      )
    );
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
    // A string always has a canonical form, so a stated basis survives the evidence it came with.
    const basis = evidence['basis'];
    evidence = {
      unrecorded: errorChain(error),
      ...(typeof basis === 'string' ? {basis} : {}),
    };
  }
  return {
    gate,
    type,
    pass: outcome.pass && evaluated,
    evaluated,
    enforced,
    message: outcome.message,
    evidence,
    ...(outcome.review === undefined ? {} : {review: outcome.review}),
  };
}
