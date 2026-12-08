import * as path from 'node:path';

import {desc} from 'drizzle-orm';

import {
  LilCaddieError,
  tailLines,
  truncate,
  type RunId,
} from '@lilcaddie/shared';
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
import {assertTurn} from './roles.js';
import {phaseEnteredSeq} from './runs.js';

const MAX_WRITTEN_PATHS = 500;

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

/** The files lilcaddie wrote that are still as it wrote them. */
export function writtenPaths(ctx: EngineContext): string[] {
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

export function freshnessFingerprint(ctx: EngineContext): string | null {
  return worktreeFingerprint(ctx.root, writtenPaths(ctx));
}

export function withoutWritten(
  ctx: EngineContext,
  files: readonly string[]
): string[] {
  const written = new Set(writtenPaths(ctx));
  return files.filter(file => !written.has(file));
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
    path.normalize(parsed.cwd) !== path.normalize(wanted.cwd ?? '.')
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
