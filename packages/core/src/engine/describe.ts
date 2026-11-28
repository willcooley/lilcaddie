/**
 * Turns engine state into the text an agent reads: what to do now, what must
 * be true before it may stop, and why it is not done yet.
 *
 * Pure functions of their inputs, so the same state always produces the same
 * text. Every interface that talks to an agent (MCP tools, hooks, the CLI)
 * uses these, so the wording is defined once.
 */
import {truncate} from '@looprig/shared';

import type {Gate} from '../loop/definition.js';
import type {Memory} from '../memory/memory.js';
import type {Engine, RunStatusView} from './engine.js';

/** Ceiling for one block of injected context. */
export const MAX_CONTEXT_CHARS = 6_000;
/** Memories shown alongside a status. */
const MAX_CONTEXT_MEMORIES = 8;

/** A one-line description of a gate, for checklists. */
export function describeGate(gate: Gate): string {
  switch (gate.type) {
    case 'command':
      return `command: \`${gate.run}\` exits ${gate.expectExit}`;
    case 'file':
      return `file: ${gate.path.join(', ')} ${gate.absent ? 'absent' : 'exists'}`;
    case 'grep':
      return `grep: /${gate.pattern}/ ${gate.absent ? 'absent from' : 'in'} ${gate.path.join(', ')}`;
    case 'evidence':
      return `evidence: ${gate.min} "${gate.kind}" record(s) in this ${gate.scope}`;
    case 'output':
      return `output: "${gate.key}" is set`;
    case 'unchanged':
      return `unchanged: ${gate.paths.join(', ')}`;
    case 'approval':
      return 'approval: a human approves this phase';
    case 'artifact':
      return `artifact: "${gate.name}" is rendered and unedited`;
    case 'custom':
      return `custom: ${gate.name}`;
  }
}

/** Of those, how many may be memories attached to the files being changed. */
const MAX_CONTEXT_PATH_MEMORIES = 4;

/**
 * Memories worth showing with a status: those attached to the files that
 * differ from the last commit, then those matching the goal and current
 * instructions, then the most recent, scoped to the repo and the loop.
 */
export function relevantMemories(
  engine: Engine,
  view: RunStatusView
): Memory[] {
  const scopes =
    view.run === null ? ['repo'] : ['repo', `loop:${view.run.loop}`];
  const query = [view.run?.goal, view.phase?.instructions]
    .filter(part => part !== null && part !== undefined && part !== '')
    .join(' ');
  const chosen = new Map<string, Memory>();
  const candidates = [
    ...engine.recallForChangedFiles(MAX_CONTEXT_PATH_MEMORIES),
    ...(query === ''
      ? []
      : engine.recall({query, scopes, limit: MAX_CONTEXT_MEMORIES})),
    ...engine.recall({scopes, limit: MAX_CONTEXT_MEMORIES}),
  ];
  for (const memory of candidates) {
    if (chosen.size >= MAX_CONTEXT_MEMORIES) break;
    if (!chosen.has(memory.id)) chosen.set(memory.id, memory);
  }
  return [...chosen.values()];
}

function memoryLines(memories: readonly Memory[]): string[] {
  if (memories.length === 0) return [];
  return [
    '## Memory from earlier sessions',
    '',
    ...memories.map(
      memory =>
        `- (${memory.kind}${memory.scope === 'repo' ? '' : `, ${memory.scope}`}) ${memory.content}`
    ),
    '',
  ];
}

/**
 * Describes where things stand, as instructions to an agent.
 *
 * @param view From {@link Engine.status}.
 * @param memories From {@link relevantMemories}.
 */
export function describeStatus(
  view: RunStatusView,
  memories: readonly Memory[] = []
): string {
  const {cursor, run, loop, phase} = view;
  const lines: string[] = [];

  if (run === null) {
    lines.push(
      '# looprig — no run',
      '',
      cursor.status === 'done' || cursor.status === 'halted'
        ? `The cursor is ${cursor.status}: ${cursor.reason ?? 'no reason recorded'} A human resets it to begin again.`
        : 'No loop is running. Call loop_route to let the orchestrator choose the next loop, or loop_start to start a named one.',
      ''
    );
    lines.push(...memoryLines(memories));
    return truncate(lines.join('\n').trimEnd(), MAX_CONTEXT_CHARS);
  }

  if (loop === null || phase === null) {
    lines.push(
      `# looprig — run ${run.id} (${run.loop}) cannot continue`,
      '',
      loop === null
        ? `Loop "${run.loop}" is no longer defined.`
        : `Loop "${run.loop}" changed after this run started, so its position can no longer be trusted.`,
      'Stop and tell the user: the loop definition must be restored, or the run aborted.'
    );
    return lines.join('\n');
  }

  const position = `phase ${run.phaseIndex + 1}/${loop.phases.length}: ${phase.title}`;
  lines.push(`# looprig — ${run.loop} · ${position}`, '');
  if (run.goal !== null) lines.push(`**Goal:** ${run.goal}`, '');
  lines.push(
    `Run \`${run.id}\` · attempt ${Math.min(run.attempt + 1, view.maxAttempts)}/${view.maxAttempts} · gate evaluations ${run.iteration}/${view.maxIterations}`,
    ''
  );

  switch (run.status) {
    case 'active':
      break;
    case 'escalated':
      lines.push(
        `**Escalated to a human:** ${run.reason ?? 'no reason recorded'}`,
        'You cannot continue this run. Summarize where things stand and end your turn; a human approves or aborts it from their own terminal.',
        ''
      );
      break;
    case 'paused':
      lines.push(
        '**Paused by a human.** Do not continue until it is resumed.',
        ''
      );
      break;
    case 'completed':
    case 'failed':
    case 'aborted':
      lines.push(
        `**This run is ${run.status}:** ${run.reason ?? 'no reason recorded'}`,
        cursor.status === 'done' || cursor.status === 'halted'
          ? `The cursor is ${cursor.status}: ${cursor.reason ?? 'no reason recorded'} A human resets it to begin again.`
          : 'Call loop_route to let the orchestrator choose what comes next, or loop_start to start a named loop.',
        ''
      );
      lines.push(...memoryLines(memories));
      return truncate(lines.join('\n').trimEnd(), MAX_CONTEXT_CHARS);
  }

  if (phase.instructions !== '') {
    lines.push('## Do this now', '', phase.instructions, '');
  }
  if (phase.skill !== undefined) {
    lines.push(`Use the \`${phase.skill}\` skill for this phase.`, '');
  }

  const results = new Map(view.lastResults.map(r => [r.gate, r]));
  const failing = view.lastResults.filter(result => !result.pass);
  if (failing.length > 0) {
    lines.push('## Why you are not done yet', '');
    for (const result of failing) {
      lines.push(`- **${result.gate}** — ${result.message}`, '');
    }
  }

  if (phase.gates.length > 0) {
    lines.push('## Exit gates — all must pass', '');
    for (const gate of phase.gates) {
      const mark = results.get(gate.id)?.pass === true ? 'x' : ' ';
      lines.push(`- [${mark}] ${describeGate(gate)}`);
    }
    lines.push('');
  }

  const outputs = Object.entries(phase.outputs);
  if (outputs.length > 0) {
    lines.push('## Outputs to record with output_set', '');
    for (const [key, spec] of outputs) {
      const allowed =
        spec.enum === undefined
          ? spec.type
          : `one of ${spec.enum.map(value => JSON.stringify(value)).join(', ')}`;
      const current = Object.hasOwn(view.outputs, key)
        ? ` — currently ${JSON.stringify(view.outputs[key])}`
        : '';
      const required = spec.required ? '' : ' (optional)';
      lines.push(`- \`${key}\`: ${allowed}${required}${current}`);
    }
    lines.push('');
  }

  if (phase.protect.length > 0) {
    lines.push(
      `**Do not modify:** ${phase.protect.join(', ')}. These are protected in this phase; any change fails its gate.`,
      ''
    );
  }

  if (view.pendingDecisions.length > 0) {
    lines.push('## Waiting on a human', '');
    for (const decision of view.pendingDecisions) {
      lines.push(`- ${decision.id}: ${decision.question} → ${decision.chosen}`);
    }
    lines.push(
      '',
      'The run cannot complete until these are approved. Do work that does not depend on them, or end your turn.',
      ''
    );
  }

  lines.push(...memoryLines(memories));
  // An escalated or paused run was just told to stop: do not also say "do the work".
  if (run.status === 'active') {
    lines.push(
      '## How to proceed',
      '',
      'Do the work for this phase. Before reading or searching source files, ask the code map: map_search finds where something is defined, map_file outlines a file, and map_affected lists what depends on it. Record what you observe with evidence_add, set outputs with output_set, and record choices with decision_record. When the phase is done, call loop_advance: looprig evaluates the gates and decides what happens next.'
    );
  }
  return truncate(lines.join('\n').trimEnd(), MAX_CONTEXT_CHARS);
}
