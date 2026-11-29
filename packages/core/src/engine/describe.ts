/**
 * Turns engine state into the text an agent reads: what to do now, what must
 * be true before it may stop, and why it is not done yet.
 *
 * Pure functions of their inputs, so the same state always produces the same
 * text. Every interface that talks to an agent (MCP tools, hooks, the CLI)
 * uses these, so the wording is defined once.
 */
import {oneLine, truncate} from '@looprig/shared';

import {
  ALLOW_GATE_ID,
  PROTECT_GATE_ID,
  isEnforced,
  type Gate,
} from '../loop/definition.js';
import {blocks} from '../loop/gates.js';
import {
  MEMORY_IS_NOT_INSTRUCTION,
  staleNote,
  type Memory,
} from '../memory/memory.js';
import {isAppNote} from '../profile/app_context.js';
import type {Engine, RunStatusView} from './engine.js';

/** Ceiling for one block of injected context. */
export const MAX_CONTEXT_CHARS = 6_000;
/** Memories shown alongside a status. */
const MAX_CONTEXT_MEMORIES = 8;

/**
 * A gate's id, where its description does not already give it. Results are
 * reported by id (`trace:AC:spec>plan`, `protect`), so a checklist that only
 * says "custom: ids-traced" twice cannot be matched to them.
 */
function gateIdNote(gate: Gate): string {
  const plain = gate.type === 'custom' ? `custom:${gate.name}` : null;
  const named =
    gate.type === 'custom'
      ? gate.id !== plain
      : gate.id === PROTECT_GATE_ID || gate.id === ALLOW_GATE_ID;
  return named ? ` — reported as \`${gate.id}\`` : '';
}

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
      return gate.observed === true
        ? `evidence: ${gate.min} "${gate.kind}" run(s) in this ${gate.scope} that looprig observed exit ${gate.expectExit ?? 0}${gate.fresh === false ? '' : ', since your last edit'}${gate.commands === undefined ? '' : `, of exactly ${gate.commands.map(command => `\`${command}\``).join(' or ')}`} (evidence_observe)`
        : `evidence: ${gate.min} "${gate.kind}" record(s) in this ${gate.scope}`;
    case 'output':
      return `output: "${gate.key}" is set`;
    case 'unchanged':
      return `unchanged: ${gate.paths.join(', ')}`;
    case 'scope':
      return `scope: nothing changes in this phase outside ${gate.paths.join(', ')}`;
    case 'approval':
      return 'approval: a human approves this phase';
    case 'artifact':
      return `artifact: "${gate.name}" is rendered and unedited`;
    case 'custom':
      return `custom: ${gate.name}`;
  }
}

/** Bounds on the code map briefing shown with a status. */
const MAX_BRIEFING_TERMS = 24;
const MAX_BRIEFING_SYMBOLS = 8;
const MAX_BRIEFING_FILES = 6;
/** A word shorter than this is too common to be worth looking up. */
const MIN_BRIEFING_TERM_CHARS = 4;

/** A word written as code is written: camelCase, snake_case, or with a digit. */
const WRITTEN_AS_CODE = /[a-z0-9][A-Z]|_|[0-9]/;
/** Text between backticks: the writer marked it as a name. */
const IN_BACKTICKS = /`([^`\n]+)`/g;
const WORD = /[A-Za-z_][A-Za-z0-9_]*/g;

/**
 * The words of some prose that are probably names from the code, and so
 * worth looking up in the map: those written the way code is, and those the
 * writer put between backticks.
 *
 * An ordinary word is left out even when something in the code has that
 * name. "record", "call" and "only" are all function names somewhere, and a
 * briefing that lists them for a goal that merely uses the words sends the
 * agent to read files that have nothing to do with its work.
 */
export function namesIn(prose: string): string[] {
  const marked = [...prose.matchAll(IN_BACKTICKS)].flatMap(
    found => found[1]?.match(WORD) ?? []
  );
  const written = (prose.match(WORD) ?? []).filter(word =>
    WRITTEN_AS_CODE.test(word)
  );
  return [...new Set([...marked, ...written])]
    .filter(term => term.length >= MIN_BRIEFING_TERM_CHARS)
    .slice(0, MAX_BRIEFING_TERMS);
}

/**
 * What the code map says about the work in hand, as lines for
 * {@link describeStatus}: where the things the goal names are defined, and
 * how many files depend on each file already changed.
 *
 * This is the orchestrator consulting the map on the agent's behalf, before
 * the agent runs anything. It needs no hook: every status carries it.
 *
 * FAILURE DIRECTION: OPEN. The map is an aid; a status must not fail because
 * the map could not be built. Any failure yields no briefing.
 */
export async function codeMapBriefing(
  engine: Engine,
  view: RunStatusView
): Promise<string[]> {
  if (view.run?.status !== 'active') return [];
  try {
    await engine.refreshCodeMap();
    const prose = [view.run.goal ?? '', view.phase?.instructions ?? ''].join(
      ' '
    );
    const terms = namesIn(prose);
    const named = engine.symbolsNamed(terms, MAX_BRIEFING_SYMBOLS);
    const changed = engine
      .changedFiles()
      .slice(0, MAX_BRIEFING_FILES)
      .map(file => ({
        file,
        dependents: engine.affectedBy(file, {depth: 1}).length,
      }))
      .filter(entry => entry.dependents > 0);
    if (named.length === 0 && changed.length === 0) return [];
    const lines = ['## From the code map', ''];
    if (named.length > 0) {
      lines.push('Named in the goal or instructions, and defined here:', '');
      for (const symbol of named) {
        lines.push(
          `- ${symbol.kind} ${symbol.name} — ${symbol.file}:${symbol.startLine}`
        );
      }
      lines.push('');
    }
    if (changed.length > 0) {
      lines.push('Other files depend on what has been changed so far:', '');
      for (const entry of changed) {
        lines.push(
          `- ${entry.file} — ${entry.dependents} file${entry.dependents === 1 ? '' : 's'} (map_affected lists them)`
        );
      }
      lines.push('');
    }
    return lines;
  } catch {
    // See FAILURE DIRECTION above: no map, no briefing, and the status stands.
    return [];
  }
}

/**
 * Memories recalled to choose those from: more than are shown, because the
 * notes on the application are recalled with the rest and then left out.
 */
const MAX_CONTEXT_CANDIDATES = MAX_CONTEXT_MEMORIES * 3;
/** Of those, how many may be memories attached to the files being changed. */
const MAX_CONTEXT_PATH_MEMORIES = 4;

/**
 * Memories worth showing with a status: those attached to the files that
 * differ from the last commit, then those matching the goal and current
 * instructions, then the most recent, scoped to the repo and the loop.
 *
 * The notes that describe the application are never among them. A status
 * carries those in its lines on the application, and `app_context` gives
 * them in full; listed here as well they would take the room of what was
 * learned about the work in hand.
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
      : engine.recall({query, scopes, limit: MAX_CONTEXT_CANDIDATES})),
    ...engine.recall({scopes, limit: MAX_CONTEXT_CANDIDATES}),
  ];
  for (const memory of candidates) {
    if (chosen.size >= MAX_CONTEXT_MEMORIES) break;
    if (isAppNote(memory)) continue;
    if (!chosen.has(memory.id)) chosen.set(memory.id, memory);
  }
  return [...chosen.values()];
}

function memoryLines(memories: readonly Memory[]): string[] {
  if (memories.length === 0) return [];
  return [
    '## Memory from earlier sessions',
    '',
    MEMORY_IS_NOT_INSTRUCTION,
    '',
    ...memories.map(
      memory =>
        `- (${memory.kind}${memory.scope === 'repo' ? '' : `, ${memory.scope}`}) ${oneLine(memory.content)}${staleNote(memory)}`
    ),
    '',
  ];
}

/**
 * Describes where things stand, as instructions to an agent.
 *
 * @param view From {@link Engine.status}.
 * @param memories From {@link relevantMemories}.
 * @param briefing From {@link codeMapBriefing}; shown for an active run.
 * @param application From `describeAppBrief`: what the application is, in a
 *     few lines. Shown wherever the agent is expected to carry on.
 */
export function describeStatus(
  view: RunStatusView,
  memories: readonly Memory[] = [],
  briefing: readonly string[] = [],
  application: readonly string[] = []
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
    lines.push(...application, ...memoryLines(memories));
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

  if (
    view.drift !== null &&
    (run.status === 'active' ||
      run.status === 'paused' ||
      run.status === 'escalated')
  ) {
    lines.push(
      `# looprig — run ${run.id} (${run.loop}) cannot continue`,
      '',
      view.drift,
      'Stop and tell the user. Put what changed back as it was; or, if the change is meant, a person accepts it for this run with `looprig repin`, or aborts the run.'
    );
    return lines.join('\n');
  }

  // The id is what skills and `onFail.goto` call the phase; say it where the
  // title differs.
  const position = `phase ${run.phaseIndex + 1}/${loop.phases.length}: ${phase.title}${phase.title === phase.id ? '' : ` (\`${phase.id}\`)`}`;
  lines.push(`# looprig — ${run.loop} · ${position}`, '');
  // One line: a goal is given by whoever started the run, an agent included.
  if (run.goal !== null) lines.push(`**Goal:** ${oneLine(run.goal)}`, '');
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
      lines.push(...application, ...memoryLines(memories));
      return truncate(lines.join('\n').trimEnd(), MAX_CONTEXT_CHARS);
  }

  // A run that is escalated or paused was just told it cannot continue. The
  // phase's instructions under "Do this now" would say the opposite.
  if (run.status === 'active') {
    if (phase.instructions !== '') {
      lines.push('## Do this now', '', phase.instructions, '');
    }
    if (phase.skill !== undefined) {
      lines.push(`Use the \`${phase.skill}\` skill for this phase.`, '');
    }
  }

  const results = new Map(view.lastResults.map(r => [r.gate, r]));
  const failing = view.lastResults.filter(blocks);
  if (failing.length > 0) {
    lines.push('## Why you are not done yet', '');
    for (const result of failing) {
      lines.push(
        result.evaluated
          ? `- **${result.gate}** — ${result.message}`
          : `- **${result.gate}** (could not be judged; doing the work again will not change it) — ${result.message}`,
        ''
      );
    }
  }
  // A gate in observe mode is being tried out: what it found is worth
  // knowing, and is not a reason the phase is unfinished.
  const observed = view.lastResults.filter(
    result => !result.pass && !result.enforced
  );
  if (observed.length > 0) {
    lines.push('## Observed only — these do not block the phase', '');
    for (const result of observed) {
      lines.push(`- **${result.gate}** — ${result.message}`, '');
    }
  }

  if (phase.gates.length > 0) {
    lines.push('## Exit gates — all must pass', '');
    for (const gate of phase.gates) {
      const mark = results.get(gate.id)?.pass === true ? 'x' : ' ';
      lines.push(
        `- [${mark}] ${describeGate(gate)}${gateIdNote(gate)}${isEnforced(gate) ? '' : ' (observed only: recorded, does not block)'}`
      );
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

  if (phase.allow !== undefined) {
    lines.push(
      `**Change only:** ${phase.allow.join(', ')}. A change to any other file in this phase fails its gate.`,
      ''
    );
  }

  if (view.invariants.protect.length > 0) {
    const excused =
      view.invariants.excused.length === 0
        ? ''
        : ` A person has allowed changes to ${view.invariants.excused.join(', ')} for this run, for a limited time.`;
    lines.push(
      `**Never modify, in any phase:** ${view.invariants.protect.join(', ')}. These are the project's invariants; no loop can relax them.${excused}`,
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

  // An escalated or paused run was just told to stop: do not also say "do the work".
  if (run.status === 'active') lines.push(...application);
  lines.push(...memoryLines(memories));
  if (run.status === 'active') {
    lines.push(...briefing);
    lines.push(
      '## How to proceed',
      '',
      'Do the work for this phase. Before reading or searching source files, ask the code map: map_search finds where something is defined, map_file outlines a file, and map_affected lists what depends on it. Record what you observe with evidence_add, or have looprig run a command and record the result itself with evidence_observe, which is the only evidence a gate that says "observed" counts. Set outputs with output_set, and record choices with decision_record. When the phase is done, call loop_advance: looprig evaluates the gates and decides what happens next.'
    );
  }
  return truncate(lines.join('\n').trimEnd(), MAX_CONTEXT_CHARS);
}
