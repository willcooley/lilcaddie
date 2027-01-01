import {
  type Engine,
  type GateResult,
  blocks,
  shownMemories,
} from '@lilcaddie/core';
import {truncate} from '@lilcaddie/shared';

import {type CliIo, type Options, type Parsed} from './command.js';

export const JSON_OPTION = 'json';

export const JSON_OPTIONS: Options = {[JSON_OPTION]: {type: 'boolean'}};

export const JSON_SCHEMA_VERSION = 1;

const MAX_AGENT_TEXT_CHARS = 4_000;

export const JSON_KINDS = [
  'status',
  'loops',
  'validate',
  'check',
  'advance',
  'doctor',
  'conformance',
  'ledger',
  'ledger-verify',
  'activity',
  'activity-summary',
  'memory',
  'work',
  'brief',
  'guard',
  'waivers',
  'standards',
  'design',
  'design-build',
  'report',
  'bundle',
  'usage',
  'ci',
  'pr-evidence',
  'landing',
  'gate-test',
  'rehearsal',
  'replay',
  'tune-replay',
  'harness-trial',
  'bundle-check',
  'sandbox-kept',
  'error',
] as const;
export type JsonKind = (typeof JSON_KINDS)[number];

export interface AgentText {
  readonly untrusted: true;
  readonly text: string;
}

export function wantsJson(args: Parsed): boolean {
  return args.values[JSON_OPTION] === true;
}

export function agentText(text: string): AgentText {
  return {untrusted: true, text: truncate(text, MAX_AGENT_TEXT_CHARS)};
}

export function agentTextOrNull(text: string | null): AgentText | null {
  return text === null ? null : agentText(text);
}

export function schemaName(kind: JsonKind): string {
  return `lilcaddie.${kind}/${JSON_SCHEMA_VERSION}`;
}

export function printJson(
  io: CliIo,
  kind: JsonKind,
  body: Readonly<Record<string, unknown>>
): void {
  io.out(JSON.stringify({schema: schemaName(kind), ...body}, null, 2));
}

export function gateJson(result: {
  readonly gate: string;
  readonly pass: boolean;
  readonly evaluated: boolean;
  readonly enforced: boolean;
  readonly message: string;
}): Readonly<Record<string, unknown>> {
  return {
    gate: result.gate,
    pass: result.pass,
    evaluated: result.evaluated,
    enforced: result.enforced,
    blocks: blocks(result),
    message: result.message,
  };
}

export function evaluatedGateJson(
  result: GateResult
): Readonly<Record<string, unknown>> {
  return {...gateJson(result), type: result.type};
}

export function statusJson(engine: Engine): Readonly<Record<string, unknown>> {
  const view = engine.status();
  const {cursor, run, phase} = view;
  const shown = shownMemories(engine, view);
  return {
    notReady: view.notReady,
    cursor: {
      id: cursor.id,
      epoch: cursor.epoch,
      status: cursor.status,
      hops: cursor.hops,
    },
    run:
      run === null
        ? null
        : {
            id: run.id,
            loop: run.loop,
            status: run.status,
            phase: run.phase,
            attempt: run.attempt,
            maxAttempts: view.maxAttempts,
            iteration: run.iteration,
            evaluations: view.evaluations,
            maxIterations: view.maxIterations,
            goal: agentTextOrNull(run.goal),
            ticket: view.ticket,
            reason: run.reason,
            startedAt: run.startedAt,
          },
    phase:
      phase === null
        ? null
        : {
            id: phase.id,
            title: phase.title,
            instructions: phase.instructions,
            skill: phase.skill ?? null,
            protect: phase.protect,
          },
    gates: view.lastResults.map(gateJson),
    drift: view.drift,
    invariants: view.invariants,
    outputs: Object.entries(view.outputs).map(([key, value]) => ({
      key,
      untrusted: true,
      value,
    })),
    pendingDecisions: view.pendingDecisions.map(decision => ({
      id: decision.id,
      reversibility: decision.reversibility,
      confidence: decision.confidence,
      question: agentText(decision.question),
      chosen: agentText(decision.chosen),
    })),
    decisionsNotShown: shown.faded,
    memories: shown.memories.map(memory => ({
      id: memory.id,
      kind: memory.kind,
      scope: memory.scope,
      content: agentText(memory.content),
    })),
  };
}
