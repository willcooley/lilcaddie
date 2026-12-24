import * as fs from 'node:fs';
import * as path from 'node:path';

import {LilCaddieError, type RunId} from '@lilcaddie/shared';

import type {GateOf, Phase} from '../loop/definition.js';
import {execCommand, type GateContext} from '../loop/gates.js';
import {obligationsFile, standardsGate} from '../standards/gate.js';
import {
  assertTrusted,
  currentRun,
  getRun,
  requireLoop,
  type EngineContext,
} from './context.js';
import {gateContext} from './advance.js';
import {standardsAccess} from './standards.js';

/** What a look at the obligations, or a try of their checks, found. Nothing of it is recorded. */
export interface StandardsPreview {
  readonly pass: boolean;
  readonly message: string;
  /** The run it was for, or null when it was for a specification alone. */
  readonly runId: RunId | null;
  /** The obligations as Markdown, where they were resolved. */
  readonly obligations: string | null;
}

const PREVIEW_PHASE: Phase = {
  id: 'standards',
  title: 'Rule packs',
  instructions: '',
  gates: [],
  protect: [],
  artifacts: [],
  outputs: {},
};

/** A judging context with no run behind it: the files, and the record's library and sign-offs. */
function contextWithoutRun(ctx: EngineContext): GateContext {
  return {
    root: ctx.root,
    phase: PREVIEW_PHASE,
    exec: (command, options) => execCommand(ctx.root, command, options),
    evidence: () => [],
    outputs: () => ({}),
    approvals: () => [],
    approvalProblems: () => [],
    artifact: () => null,
    phaseSnapshot: () => ({}),
    fingerprint: () => null,
    changes: () => null,
    runChanges: () => null,
    memories: () => [],
    instructions: () => null,
    standards: () => standardsAccess(ctx, null),
    wrote: () => undefined,
  };
}

/** The standards gate of a run's loop at a stage, with the phase that holds it. */
function gateOfRun(
  ctx: EngineContext,
  runId: RunId | undefined,
  stage: 'resolve' | 'enforce'
): {
  readonly context: GateContext;
  readonly gate: GateOf<'standards'>;
  readonly runId: RunId;
} | null {
  const run = runId === undefined ? currentRun(ctx) : getRun(ctx, runId);
  if (run === null) return null;
  const loop = requireLoop(ctx, run.loop);
  for (const phase of loop.phases) {
    const gate = phase.gates.find(
      (one): one is GateOf<'standards'> =>
        one.type === 'standards' && one.stage === stage
    );
    if (gate !== undefined) {
      return {context: gateContext(ctx, run, phase), gate, runId: run.id};
    }
  }
  return null;
}

/**
 * Resolves the obligations, or runs their checks, as the standards gate would, and records nothing. For a run, the
 * gate of its loop is used, with its specification; without one, the specification named.
 */
export async function previewStandards(
  ctx: EngineContext,
  input: {
    readonly stage: 'resolve' | 'enforce';
    readonly runId?: RunId | undefined;
    readonly spec?: string | undefined;
  }
): Promise<StandardsPreview> {
  // Only the checks run commands: what is owed is read from files.
  if (input.stage === 'enforce') assertTrusted(ctx);
  const ofRun =
    input.spec === undefined ? gateOfRun(ctx, input.runId, input.stage) : null;
  if (ofRun === null && input.spec === undefined) {
    throw new LilCaddieError(
      input.runId === undefined
        ? 'There is no current run whose loop resolves rule-pack obligations.'
        : `The loop of run ${input.runId} has no standards gate at "${input.stage}".`,
      {
        code: 'E_NOT_FOUND',
        hint: 'Name a specification with --spec to see what it would owe, or start a run of a loop that resolves obligations, such as feature.',
      }
    );
  }
  const runId = ofRun?.runId ?? null;
  const file = obligationsFile(runId);
  const judged = ofRun?.context ?? contextWithoutRun(ctx);
  // The file may be an earlier judging's, of another specification: it is the answer only where this one wrote it.
  const written = new Set<string>();
  const context: GateContext = {
    ...judged,
    wrote: relative => {
      written.add(relative);
      judged.wrote(relative);
    },
  };
  const gate: GateOf<'standards'> = ofRun?.gate ?? {
    id: `standards:${input.stage}`,
    type: 'standards',
    stage: input.stage,
    spec: input.spec,
    requireSetup: true,
  };
  const outcome = await standardsGate(context, gate);
  return {
    pass: outcome.pass,
    message: outcome.message,
    runId,
    obligations: written.has(file)
      ? fs.readFileSync(path.join(ctx.root, file), 'utf8')
      : null,
  };
}
