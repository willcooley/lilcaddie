/**
 * Observed evidence: a command looprig runs itself.
 *
 * Evidence an agent reports is the agent's word. Here looprig runs the
 * command, so the exit code is one it saw, and it records how the working
 * tree stood when the command finished. A gate that asks for observed
 * evidence counts a run only while the tree is still that tree: a run made
 * before the last edit proves nothing about the code as it is now.
 *
 * looprig runs only a command that a gate of the current phase names, in
 * the directory that gate names: the trust a `command` gate has, because a
 * person wrote it into the loop. An agent asks for the run; it never
 * chooses what is run. What this adds is that nobody can claim a result.
 */
import * as path from 'node:path';

import {desc} from 'drizzle-orm';

import {LooprigError, tailLines, truncate, type RunId} from '@looprig/shared';
import {observableRun} from '../loop/definition.js';
import {didRun, execCommand} from '../loop/gates.js';
import {worktreeFingerprint} from '../orchestrator/worktree.js';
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

/** Paths looprig wrote, left out of a fingerprint; bounds the pathspec. */
const MAX_WRITTEN_PATHS = 500;

/**
 * Signs in a command's output that it ran no tests at all. A run that exits
 * 0 having tested nothing is true and proves nothing.
 */
const NO_TESTS_RAN: readonly RegExp[] = [
  /\b(?:ran|running|collected|executed)\s+0\s+(?:tests?|items|specs?|examples)\b/i,
  /\b0\s+(?:tests?|specs?|examples)\s+(?:ran|run|passed|executed|collected|found)\b/i,
  /\bno\s+tests?\s+(?:found|ran|were\s+run|to\s+run|collected|files?\s+found)\b/i,
  /\btests?:?\s+0\s+(?:total|passed)\b/i,
  /\b0\s+passing\b/i,
];

/**
 * Signs in a command line that it runs part of a suite, not all of it.
 * Matched on whole arguments, so a path that merely contains `-k` is not one.
 */
const NARROWED: readonly RegExp[] = [
  /(?:^|\s)-k(?:\s|=)/,
  /(?:^|\s)--(?:filter|grep|testNamePattern|test-name-pattern)(?:\s|=)/,
  /\S::\S/,
];

/**
 * Says why a run that exited as hoped still proves little, or null when
 * nothing suggests it. These are signals, not proof: a gate counts a weak run
 * unless it was told to refuse one, because a hint is not grounds to block.
 */
export function weakness(command: string, output: string): string | null {
  if (NO_TESTS_RAN.some(pattern => pattern.test(output))) {
    return 'Its output says no tests ran, so exiting 0 shows nothing was tested.';
  }
  if (NARROWED.some(pattern => pattern.test(command))) {
    return 'The command selects part of a suite, so it shows that part passes and nothing about the rest.';
  }
  return null;
}

/**
 * Every path that holds, now, exactly what looprig last rendered there: its
 * own writing, not the user's.
 *
 * A path is left out of the tree's fingerprint only while that is true. One
 * that was rendered to once and has since been edited is the user's (or the
 * agent's) again, and counts as a change like any other: otherwise having
 * something rendered over a file would hide every later edit to it.
 */
function writtenPaths(ctx: EngineContext): string[] {
  const latest = new Map<string, string>();
  for (const row of ctx.store.db
    .select({path: artifacts.path, sha256: artifacts.sha256})
    .from(artifacts)
    .orderBy(desc(artifacts.id))
    .limit(MAX_WRITTEN_PATHS)
    .all()) {
    if (!latest.has(row.path)) latest.set(row.path, row.sha256);
  }
  return [...latest]
    .filter(([file, sha]) => fileMatches(ctx.root, file, sha))
    .map(([file]) => file);
}

/**
 * The working tree's fingerprint for judging freshness: everything git sees,
 * except the artifacts looprig renders itself. Without that exception a
 * report rendered just before the gates are judged would make every earlier
 * run look stale.
 *
 * @returns null when it cannot be taken (not a git working tree).
 */
export function freshnessFingerprint(ctx: EngineContext): string | null {
  return worktreeFingerprint(ctx.root, writtenPaths(ctx));
}

/** Drops the paths looprig writes itself from a list of changed files. */
export function withoutWritten(
  ctx: EngineContext,
  files: readonly string[]
): string[] {
  const written = new Set(writtenPaths(ctx));
  return files.filter(file => !written.has(file));
}

/** What {@link observe} saw and recorded. */
export interface Observation {
  readonly id: number;
  readonly seq: number;
  readonly exitCode: number;
  readonly timedOut: boolean;
  /** The end of what the command printed. */
  readonly output: string;
  /** Null when the working tree could not be fingerprinted. */
  readonly fingerprint: string | null;
  readonly weak: string | null;
}

/**
 * Implements `Engine.observe`: runs a command and records what it did as
 * evidence of the current phase.
 *
 * A failing command is recorded too; the record says what happened, not what
 * was hoped for. A command that timed out is recorded with the timeout's
 * exit code, which no gate expects.
 */
export async function observe(
  ctx: EngineContext,
  input: ObserveInput,
  runId?: RunId
): Promise<Observation> {
  const parsed = parseInput(observeInputSchema, input, 'command to observe');
  const run = requireActive(ctx, runId);
  // Validated before anything is started (ENGINEERING.md D2): the command
  // comes from an agent, and only one a gate of the phase names is run.
  const wanted = observableRun(
    positionOf(ctx, run).phase,
    parsed.kind,
    parsed.command
  );
  if (!wanted.allowed) {
    throw new LooprigError(wanted.why, {
      code: 'E_INVALID_INPUT',
      hint: wanted.hint,
    });
  }
  if (
    parsed.cwd !== undefined &&
    path.normalize(parsed.cwd) !== path.normalize(wanted.cwd ?? '.')
  ) {
    throw new LooprigError(
      `\`${parsed.command}\` is observed in "${wanted.cwd ?? '.'}", where its gate says it runs, not in "${parsed.cwd}".`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Leave the working directory out: the gate names it.',
      }
    );
  }
  const result = await execCommand(ctx.root, parsed.command, {
    cwd: wanted.cwd,
    timeoutMs: parsed.timeoutMs,
  });
  if (!didRun(result)) {
    // Not recorded: a gate that expects a failing exit would count it.
    throw new LooprigError(
      `\`${parsed.command}\` could not be run, so there is no result to record.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `Stop and tell the user: the program it names is not installed or not on the PATH, or the machine that runs commands did not answer. It said: ${tailLines(result.output, 5)}`,
      }
    );
  }
  // Taken after the command, so files the command itself wrote are part of
  // the tree the run is evidence for.
  const fingerprint = freshnessFingerprint(ctx);
  const output = tailLines(result.output, MAX_OBSERVED_OUTPUT_LINES);
  const weak = result.timedOut ? null : weakness(parsed.command, result.output);
  const summary = truncate(
    result.timedOut
      ? `\`${parsed.command}\` was stopped for running too long.`
      : `\`${parsed.command}\` exited ${result.code}.`,
    MAX_SUMMARY_CHARS
  );
  const data = truncate(output, MAX_EVIDENCE_DATA_CHARS);
  return ctx.store.write(tx => {
    // The command took time: the run may have moved on, or ended, meanwhile.
    const phase = findRun(tx, run.id);
    if (phase?.status !== 'active') {
      throw new LooprigError(
        `Run ${run.id} stopped being active while \`${parsed.command}\` ran, so nothing was recorded.`,
        {
          code: 'E_NOT_ACTIVE',
          hint: 'Read the status, and run the command again once a run is active.',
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
