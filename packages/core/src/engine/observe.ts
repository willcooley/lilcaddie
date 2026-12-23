import * as path from 'node:path';

import {desc, eq} from 'drizzle-orm';

import {
  LilCaddieError,
  compileGlob,
  namedFew,
  oneLine,
  tailLines,
  truncate,
  withoutSecrets,
  type RunId,
} from '@lilcaddie/shared';
import {observableRun} from '../loop/definition.js';
import {didRun, execCommand} from '../loop/gates.js';
import {
  worktreeFingerprint,
  worktreeState,
  type WorktreeState,
} from '../orchestrator/worktree.js';
import {artifacts, evidence} from '../store/schema.js';
import {
  MAX_EVIDENCE_DATA_CHARS,
  MAX_OBSERVED_OUTPUT_LINES,
  MAX_SUMMARY_CHARS,
  emit,
  fileMatches,
  findRun,
  observeInputSchema,
  parseInput,
  positionOf,
  requireActive,
  type EngineContext,
  type ObserveInput,
} from './context.js';
import {assertTurn} from './roles.js';
import {phaseEnteredSeq} from './runs.js';

const MAX_WRITTEN_PATHS = 500;
const MAX_OBSERVE_MOVED_NAMED = 10;

const NO_TESTS_RAN: readonly RegExp[] = [
  /\b(?:ran|running|collected|executed)\s+0\s+(?:tests?|items|specs?|examples)\b/i,
  /\b0\s+(?:tests?|specs?|examples)\s+(?:ran|run|passed|executed|collected|found)\b/i,
  /\bno\s+tests?\s+(?:found|ran|were\s+run|to\s+run|collected|files?\s+found)\b/i,
  /\btests?:?\s+0\s+(?:total|passed)\b/i,
  /\b0\s+passing\b/i,
];

const NARROWED: readonly RegExp[] = [
  /(?:^|\s)-k(?:\s|=)/,
  /(?:^|\s)--(?:filter|grep|testNamePattern|test-name-pattern)(?:\s|=)/,
  /\S::\S/,
];

export function weakness(command: string, output: string): string | null {
  if (NO_TESTS_RAN.some(pattern => pattern.test(output))) {
    return 'Its output says no tests ran, so exiting 0 shows nothing was tested.';
  }
  if (NARROWED.some(pattern => pattern.test(command))) {
    return 'The command selects part of a suite, so it shows that part passes and nothing about the rest.';
  }
  return null;
}

/** Each file lilcaddie wrote for this run, with the hash of what it last wrote there, whether or not the file is still so. */
function lastWritten(
  ctx: EngineContext,
  runId: RunId
): ReadonlyMap<string, string> {
  const latest = new Map<string, string>();
  for (const row of ctx.store.db
    .select({path: artifacts.path, sha256: artifacts.sha256})
    .from(artifacts)
    .where(eq(artifacts.runId, runId))
    .orderBy(desc(artifacts.id))
    .limit(MAX_WRITTEN_PATHS)
    .all()) {
    if (!latest.has(row.path)) latest.set(row.path, row.sha256);
  }
  return latest;
}

/** The files lilcaddie wrote for this run that are still as it wrote them. */
export function writtenPaths(ctx: EngineContext, runId: RunId): string[] {
  return [...lastWritten(ctx, runId)]
    .filter(([file, sha]) => fileMatches(ctx.root, file, sha))
    .map(([file]) => file);
}

export function freshnessFingerprint(
  ctx: EngineContext,
  runId: RunId
): string | null {
  return worktreeFingerprint(ctx.root, writtenPaths(ctx, runId));
}

/** What movedBetween names where the checked-out commit moved. */
const MOVED_HEAD = 'HEAD';

/** A test of whether a file is one an observed command's gate says it writes. */
function outputsOf(patterns: readonly string[]): (file: string) => boolean {
  const matchers = patterns.map(pattern => compileGlob(pattern));
  return file => matchers.some(matcher => matcher.test(file));
}

export function withoutWritten(
  ctx: EngineContext,
  runId: RunId,
  files: readonly string[]
): string[] {
  const written = new Set(writtenPaths(ctx, runId));
  return files.filter(file => !written.has(file));
}

/**
 * The files that differ between the tree as it was and the tree now, other than those lilcaddie wrote for
 * this run and those in `wrote`; `HEAD` where the checked-out commit moved. Empty where the tree as it was
 * is not known, and null where it is known and the tree now cannot be read.
 */
export function movedBetween(
  ctx: EngineContext,
  runId: RunId,
  before: WorktreeState | null,
  wrote: ReadonlySet<string> = new Set()
): string[] | null {
  if (before === null) return [];
  const after = worktreeState(ctx.root);
  if (after === null) return null;
  if (after.head !== before.head) return [MOVED_HEAD];
  const excused = [...writtenPaths(ctx, runId), ...wrote];
  const excusedFile = (file: string): boolean =>
    excused.some(own => file === own || file.startsWith(`${own}/`));
  const files = new Set([
    ...Object.keys(before.dirty),
    ...Object.keys(after.dirty),
  ]);
  return [...files]
    .filter(
      file => before.dirty[file] !== after.dirty[file] && !excusedFile(file)
    )
    .sort();
}

/** The first `limit` of the files that moved, each on one line, and how many more there are. */
export function namedMoved(moved: readonly string[], limit: number): string {
  return namedFew(moved.map(oneLine), limit);
}

const OBSERVE_AGAIN =
  "Stop editing, wait for any other session writing here, then observe the command again. If the command itself writes files git does not ignore, ignore them, or ask the person who owns the loop file to name them in the gate's `writes`.";

const CHECK_GIT =
  'Check that git answers in this repository (`git status`), then observe the command again.';

const GIT_UNREAD = `${CHECK_GIT} If the command itself moves or removes the repository, it cannot be observed.`;

// The fingerprint names to git each file lilcaddie wrote for this run, so enough of them overflow its command line.
const FINGERPRINT_UNTAKEN = `Either git was given more files than its command line holds (lilcaddie names to it each file it wrote for this run), or git could not answer. ${CHECK_GIT} If git answers and the refusal stays, this run has written too many files for a command to be observed: a person can abort it with \`lilcaddie abort\` and start a new one.`;

/** The refusal of an observation whose command did not run on one unchanging tree; nothing is recorded. */
function changedWhileRunning(what: string): LilCaddieError {
  return new LilCaddieError(
    `${what} changed while the command ran, so nothing was recorded: its result would stand for files it did not run on.`,
    {code: 'E_CONCURRENT', hint: OBSERVE_AGAIN}
  );
}

/**
 * What a refusal names where the fingerprint moved and no file's content did:
 * git's record of a file changed (staged, or its mode). Only a file changed
 * from `HEAD` before or after can be one of those, so those are named,
 * other than the files lilcaddie wrote for this run.
 */
function heldByGit(
  ctx: EngineContext,
  before: WorktreeState | null,
  own: ReadonlySet<string>
): string {
  const after = worktreeState(ctx.root);
  const files = [
    ...new Set([
      ...Object.keys(before?.dirty ?? {}),
      ...Object.keys(after?.dirty ?? {}),
    ]),
  ]
    .filter(file => !own.has(file))
    .sort();
  if (files.length === 0) return 'The work';
  const named = namedMoved(files, MAX_OBSERVE_MOVED_NAMED);
  return files.length === 1
    ? `What git holds of ${named}`
    : `What git holds of one or more of ${named}`;
}

export interface Observation {
  readonly id: number;
  readonly seq: number;
  readonly exitCode: number;
  readonly timedOut: boolean;
  readonly output: string;
  readonly fingerprint: string | null;
  readonly weak: string | null;
}

export async function observe(
  ctx: EngineContext,
  input: ObserveInput,
  runId?: RunId
): Promise<Observation> {
  const parsed = parseInput(observeInputSchema, input, 'command to observe');
  const run = requireActive(ctx, runId);
  const {phase} = positionOf(ctx, run);
  assertTurn(ctx, run, phase);
  const wanted = observableRun(phase, parsed.kind, parsed.command);
  if (!wanted.allowed) {
    throw new LilCaddieError(wanted.why, {
      code: 'E_INVALID_INPUT',
      hint: wanted.hint,
    });
  }
  if (
    parsed.cwd !== undefined &&
    path.resolve(ctx.root, parsed.cwd) !==
      path.resolve(ctx.root, wanted.cwd ?? '.')
  ) {
    throw new LilCaddieError(
      `\`${parsed.command}\` is observed in "${wanted.cwd ?? '.'}", where its gate says it runs, not in "${parsed.cwd}".`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Leave the working directory out: the gate names it.',
      }
    );
  }
  const entered = phaseEnteredSeq(ctx.store.db, run.id);
  const tree = worktreeState(ctx.root);
  // Leaves out every file lilcaddie wrote for this run, as it stands or not, so that one put back as lilcaddie wrote it is not the work changing.
  const own = new Set(lastWritten(ctx, run.id).keys());
  const writes = outputsOf(wanted.writes);
  // The command's own files as they stood before it ran are left out of this fingerprint and the one after, which leaves out those it made too.
  const outputsBefore = Object.keys(tree?.dirty ?? {}).filter(writes);
  const held = worktreeFingerprint(ctx.root, [...own, ...outputsBefore]);
  if (tree !== null && held === null) {
    throw new LilCaddieError(
      'The fingerprint of the work could not be taken from git before the command ran, so the command was not run and nothing was recorded: without it a result cannot be tied to the files it ran on.',
      {code: 'E_CONCURRENT', hint: FINGERPRINT_UNTAKEN}
    );
  }
  const result = await execCommand(ctx.root, parsed.command, {
    cwd: wanted.cwd,
    timeoutMs: parsed.timeoutMs,
  });
  if (!didRun(result)) {
    throw new LilCaddieError(
      `\`${parsed.command}\` could not be run, so there is no result to record.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `Stop and tell the user: the program it names is not installed or not on the PATH, or the machine that runs commands did not answer. It said: ${tailLines(result.output, 5)}`,
      }
    );
  }
  // Taken after the command, where a file it put back as lilcaddie wrote it is left out as the gate leaves it out,
  // and before the checks below, so that a tree moved after it was taken is refused rather than recorded.
  const fingerprint = freshnessFingerprint(ctx, run.id);
  const between = movedBetween(ctx, run.id, tree);
  if (between === null) {
    throw new LilCaddieError(
      'The work could be read before the command ran and cannot be read after it, so nothing was recorded: its result could stand for files it did not run on.',
      {code: 'E_CONCURRENT', hint: GIT_UNREAD}
    );
  }
  const moved = between.filter(file => file === MOVED_HEAD || !writes(file));
  // The command is left out of the message: it may name files that did not change.
  if (moved.length > 0) {
    throw changedWhileRunning(namedMoved(moved, MAX_OBSERVE_MOVED_NAMED));
  }
  const outputsAfter = Object.keys(worktreeState(ctx.root)?.dirty ?? {}).filter(
    writes
  );
  const leftOut = new Set([...own, ...outputsBefore, ...outputsAfter]);
  const heldAfter = worktreeFingerprint(ctx.root, [...leftOut]);
  if (tree !== null && (heldAfter === null || fingerprint === null)) {
    // Git took the same files before the command, so their number cannot be why.
    throw new LilCaddieError(
      'The fingerprint of the work could not be taken from git after the command ran, so nothing was recorded: without it the result cannot be tied to the files it ran on.',
      {code: 'E_CONCURRENT', hint: CHECK_GIT}
    );
  }
  if (heldAfter !== held) {
    throw changedWhileRunning(heldByGit(ctx, tree, leftOut));
  }
  const output = withoutSecrets(
    tailLines(result.output, MAX_OBSERVED_OUTPUT_LINES)
  );
  const weak = result.timedOut ? null : weakness(parsed.command, result.output);
  const summary = truncate(
    result.timedOut
      ? `\`${parsed.command}\` was stopped for running too long.`
      : `\`${parsed.command}\` exited ${result.code}.`,
    MAX_SUMMARY_CHARS
  );
  const data = truncate(output, MAX_EVIDENCE_DATA_CHARS);
  return ctx.store.write(tx => {
    const phase = findRun(tx, run.id);
    if (phase?.status !== 'active') {
      throw new LilCaddieError(
        `Run ${run.id} stopped being active while \`${parsed.command}\` ran, so nothing was recorded.`,
        {
          code: 'E_NOT_ACTIVE',
          hint: 'Read the status, and run the command again once a run is active.',
        }
      );
    }
    if (
      phase.phaseIndex !== run.phaseIndex ||
      phase.phase !== run.phase ||
      phaseEnteredSeq(tx, run.id) !== entered
    ) {
      throw new LilCaddieError(
        phase.phase === run.phase
          ? `Run ${run.id} left phase "${run.phase}" and entered it again while \`${parsed.command}\` ran, so nothing was recorded.`
          : `Run ${run.id} moved from phase "${run.phase}" to "${phase.phase}" while \`${parsed.command}\` ran, so nothing was recorded.`,
        {
          code: 'E_CONCURRENT',
          hint: 'Another session advanced it first. Read the status, and run the command again if the new phase needs it.',
        }
      );
    }
    const event = emit(
      ctx,
      tx,
      'evidence.added',
      {
        kind: parsed.kind,
        summary,
        data,
        phase: phase.phase,
        source: 'observed',
        command: parsed.command,
        exitCode: result.code,
        timedOut: result.timedOut,
        fingerprint,
        weak,
      },
      run.id
    );
    const inserted = tx
      .insert(evidence)
      .values({
        runId: run.id,
        phase: phase.phase,
        kind: parsed.kind,
        summary,
        data,
        source: 'observed',
        command: parsed.command,
        exitCode: result.code,
        fingerprint,
        weak,
        eventSeq: event.seq,
        createdAt: event.createdAt,
      })
      .run();
    return {
      id: Number(inserted.lastInsertRowid),
      seq: event.seq,
      exitCode: result.code,
      timedOut: result.timedOut,
      output,
      fingerprint,
      weak,
    };
  });
}
