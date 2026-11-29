/**
 * Hook adapter: one lifecycle, translated for each harness.
 *
 *   session-start      inject loop state, memory and what the application
 *                      is as context
 *   prompt             the person sent a prompt: record it, and how many
 *                      tokens the session has used so far
 *   stop               the agent wants to finish: evaluate the gates and, if
 *                      the phase is not done, send it back with the reason
 *   pre-tool           refuse an edit to a path the current phase protects;
 *                      send a run a gate wants observed through looprig
 *   pre-search         the agent is about to search: answer from the code
 *                      map alongside, or point it at the map; never refuses
 *   post-tool          record the harness's own tool call in the activity
 *   post-tool-failure  record, as a failure
 *
 * The harness runs `looprig hook <harness> <event>` with its hook payload on
 * stdin and reads a JSON reply from stdout.
 *
 * FAILURE DIRECTION: OPEN. A hook must never trap or break the agent. Any
 * failure here — no project, a broken definition, a locked store, a payload
 * this code does not understand — yields an empty reply, which every harness
 * treats as "carry on". Gates still fail closed: the stop hook only sends the
 * agent back when a gate has positively failed.
 *
 * An agent cannot be held forever: every refusal to stop spends the run's
 * attempt and iteration budget, and an exhausted budget escalates and lets
 * the agent stop.
 */
import * as path from 'node:path';
import {z} from 'zod';

import {
  codeMapBriefing,
  describeAppBrief,
  isOnboarding,
  describeFailure,
  describeReferences,
  describeStatus,
  describeSymbols,
  PROMPT_ACTIVITY,
  TOKENS_ACTIVITY,
  logActivity,
  openProject,
  openRecord,
  tokenReadingSchema,
  type PromptRecord,
  type TokenReading,
  recordExposure,
  relevantMemories,
  wantedRunIn,
  type Engine,
  type GateRegistry,
} from '@looprig/core';
import {
  ENV,
  envFlag,
  errorChain,
  firstLine,
  globToRegExp,
  isInside,
  nowIso,
  stripBom,
  toPosix,
  truncate,
  type HarnessId,
  type HookEvent,
} from '@looprig/shared';

import {installedHookCommand} from './install.js';
import {readTranscriptUsage, totalTokens} from './tokens.js';

/** What a hook writes to stdout: a JSON object, or nothing. */
export interface HookReply {
  readonly output: Readonly<Record<string, unknown>> | null;
  /** For stderr: why a hook did nothing, when that is worth knowing. */
  readonly note?: string | undefined;
}

export interface HookOptions {
  /** Used when the payload carries no `cwd` of its own. */
  readonly cwd: string;
  /**
   * Where a transcript may be read from. Defaults to the user's home
   * directory. Only tests pass it.
   */
  readonly transcriptRoots?: readonly string[] | undefined;
  readonly gates?: GateRegistry | undefined;
}

const NOTHING: HookReply = {output: null};
const MAX_REASON_CHARS = 6_000;
const MAX_ERROR_CHARS = 500;

/** A prompt is kept to this length, inside what an activity record holds. */
const MAX_PROMPT_CHARS = 1_500;
/** Earlier readings looked through to find this session's last one. */
const TOKEN_READINGS_SCANNED = 200;

/** The name a pointer to the code map is recorded under in the activity. */
const MAP_POINTER = 'hook:pre-search';
/** Pointers given in one window before the hook goes quiet. */
const MAX_MAP_POINTERS = 3;
/** The window: also how long a use of the map keeps the hook quiet. */
const MAP_QUIET_MS = 30 * 60 * 1000;
/** Recent activity examined to decide whether to point at the map. */
const MAP_ACTIVITY_SCANNED = 200;
/** What one search is answered with. */
const MAX_MAP_ANSWERS = 8;
/** A search for a plain name, which the map can answer directly. */
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]{2,}$/;

/**
 * The fields looprig reads from a hook payload. Harnesses send more, and
 * differ from each other; everything is optional and nothing else is trusted.
 */
const payloadSchema = z.looseObject({
  cwd: z.string().min(1).optional(),
  tool_name: z.string().optional(),
  tool_input: z.unknown().optional(),
  tool_response: z.unknown().optional(),
  error: z.unknown().optional(),
  /** What the person typed, on a prompt event. */
  prompt: z.string().optional(),
  /** Where the harness is writing this session's transcript. */
  transcript_path: z.string().optional(),
  session_id: z.string().optional(),
});
type Payload = z.infer<typeof payloadSchema>;

function parsePayload(raw: string): Payload {
  if (raw.trim() === '') return {};
  let json: unknown;
  try {
    json = JSON.parse(stripBom(raw));
  } catch {
    // Not JSON: treated as an empty payload rather than a reason to fail.
    return {};
  }
  const parsed = payloadSchema.safeParse(json);
  return parsed.success ? parsed.data : {};
}

// ------------------------------------------------------------ reply shapes

/** Tells the harness the agent may not stop yet; `reason` is its next prompt. */
function refuseStop(harness: HarnessId, reason: string): HookReply {
  const bounded = truncate(reason, MAX_REASON_CHARS);
  // Gemini CLI's AfterAgent hook uses "deny"; the others use "block".
  return {
    output:
      harness === 'gemini'
        ? {decision: 'deny', reason: bounded}
        : {decision: 'block', reason: bounded},
  };
}

function injectContext(text: string): HookReply {
  return {
    output: {
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext: truncate(text, MAX_REASON_CHARS),
      },
    },
  };
}

/**
 * Adds context to a tool call that is about to run, without deciding
 * anything about it: the call goes ahead exactly as the agent made it.
 */
function adviseTool(harness: HarnessId, text: string): HookReply {
  const bounded = truncate(text, MAX_REASON_CHARS);
  switch (harness) {
    case 'claude':
    case 'codex':
      return {
        output: {
          hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            additionalContext: bounded,
          },
        },
      };
    case 'gemini':
    case 'opencode':
      return {
        output: {
          hookSpecificOutput: {
            hookEventName: 'BeforeTool',
            additionalContext: bounded,
          },
        },
      };
  }
}

function denyTool(harness: HarnessId, reason: string): HookReply {
  switch (harness) {
    case 'claude':
    case 'codex':
      return {
        output: {
          hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            permissionDecision: 'deny',
            permissionDecisionReason: reason,
          },
        },
      };
    case 'gemini':
    case 'opencode':
      return {output: {decision: 'deny', reason}};
  }
}

// ----------------------------------------------------------------- events

async function statusText(engine: Engine): Promise<string> {
  const view = engine.status();
  const memories = relevantMemories(engine, view);
  recordExposure(engine, view, memories, 'harness');
  return describeStatus(view, memories, await codeMapBriefing(engine, view));
}

async function sessionStart(engine: Engine): Promise<HookReply> {
  const view = engine.status();
  const memories = relevantMemories(engine, view);
  // What the application is, so a session does not start blind even when no
  // loop is running and nothing has been remembered yet.
  const application = describeAppBrief(
    engine.appContext(),
    isOnboarding(view.run)
  );
  // Say nothing when there is nothing to say.
  if (view.run === null && memories.length === 0 && application.length === 0) {
    return NOTHING;
  }
  recordExposure(engine, view, memories, 'harness');
  return injectContext(
    describeStatus(
      view,
      memories,
      await codeMapBriefing(engine, view),
      application
    )
  );
}

async function stop(harness: HarnessId, engine: Engine): Promise<HookReply> {
  const run = engine.currentRun();
  if (run?.status !== 'active') return NOTHING;
  const advanced = await engine.advance(run.id);
  switch (advanced.outcome) {
    case 'retry':
      return refuseStop(
        harness,
        `looprig: you are not done — ${advanced.decision.reason}\n\n${await statusText(engine)}`
      );
    case 'advanced':
    case 'goto':
      return refuseStop(
        harness,
        `looprig: ${advanced.decision.reason} Continue with the next phase.\n\n${await statusText(engine)}`
      );
    case 'completed':
    case 'failed': {
      // The run ended: let the orchestrator choose what comes next, and keep
      // the agent working only if it started something.
      const routed = await engine.route();
      if (routed.action !== 'start') return NOTHING;
      return refuseStop(
        harness,
        `looprig: the previous loop ${advanced.outcome}; the orchestrator started "${routed.to ?? ''}" (${routed.reason})\n\n${await statusText(engine)}`
      );
    }
    case 'escalated':
    case 'not-active':
    case 'concurrent':
      // A human is needed, or another process is handling it: let it stop.
      return NOTHING;
  }
}

/**
 * The repository-relative paths a tool call would write to. Reads the shapes
 * the supported harnesses use; a tool it does not recognize yields none.
 */
export function targetPaths(
  toolInput: unknown,
  root: string,
  cwd: string
): string[] {
  if (typeof toolInput !== 'object' || toolInput === null) return [];
  const input = toolInput as Record<string, unknown>;
  const candidates: string[] = [];
  for (const key of [
    'file_path',
    'filePath',
    'path',
    'absolute_path',
    'notebook_path',
    'target_file',
  ]) {
    const value = input[key];
    if (typeof value === 'string') candidates.push(value);
  }
  if (Array.isArray(input['edits'])) {
    for (const edit of input['edits'] as unknown[]) {
      if (typeof edit === 'object' && edit !== null && 'file_path' in edit) {
        const value = edit.file_path;
        if (typeof value === 'string') candidates.push(value);
      }
    }
  }
  // Codex's apply_patch names its files inside the patch text.
  for (const key of ['patch', 'input', 'command']) {
    const value = input[key];
    const text = Array.isArray(value) ? value.join(' ') : value;
    if (typeof text !== 'string') continue;
    for (const match of text.matchAll(
      /^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm
    )) {
      if (match[1] !== undefined) candidates.push(match[1].trim());
    }
  }
  const relative: string[] = [];
  for (const candidate of candidates) {
    const absolute = path.resolve(cwd, candidate);
    if (isInside(root, absolute)) {
      relative.push(toPosix(path.relative(root, absolute)));
    }
  }
  return relative;
}

/**
 * The tools that run a shell line, by the name each harness gives its own.
 * A tool not listed is never taken for one: looprig's `evidence_observe`
 * also carries a `command`, and must not be sent back to itself.
 */
const SHELL_TOOLS: ReadonlySet<string> = new Set([
  'Bash',
  'bash',
  'shell',
  'local_shell',
  'exec_command',
  'shell_command',
  'run_shell_command',
]);

/** The shell line a tool call would run, or null if it is not a shell tool. */
function shellLine(payload: Payload): string | null {
  if (payload.tool_name === undefined || !SHELL_TOOLS.has(payload.tool_name)) {
    return null;
  }
  const input = payload.tool_input;
  if (typeof input !== 'object' || input === null || !('command' in input)) {
    return null;
  }
  const command: unknown = input.command;
  if (typeof command === 'string') return command;
  // Codex passes an argument vector, often `["bash", "-lc", "<line>"]`.
  if (Array.isArray(command)) {
    const words = command.filter(word => typeof word === 'string');
    return words.at(-1) ?? null;
  }
  return null;
}

/**
 * How an agent in this repository can run looprig: the way this harness's
 * hooks were installed to, since that is known to work here. `looprig` when
 * the settings file holds no looprig hook or cannot be read; the hooks may
 * then be installed in the user's own settings, which are not looked at.
 */
function looprigRunner(root: string, harness: HarnessId): string {
  try {
    return installedHookCommand(root, harness) ?? 'looprig';
  } catch {
    return 'looprig';
  }
}

/**
 * A run in the agent's own shell is the agent's word: looprig does not see
 * its exit code, and a hook payload saying it passed could be written by
 * anyone. So when the agent starts a command that a gate of this phase wants
 * observed, it is sent back, once, to run the same command through looprig,
 * which then sees the result itself. Nothing is recorded from the payload.
 */
function routeToObserve(
  harness: HarnessId,
  phase: Parameters<typeof wantedRunIn>[0] & {readonly id: string},
  payload: Payload,
  root: string
): HookReply | null {
  const line = shellLine(payload);
  if (line === null) return null;
  const wanted = wantedRunIn(phase, line);
  if (wanted === null) return null;
  return denyTool(
    harness,
    `looprig: phase "${phase.id}" counts a run of \`${wanted.command}\` only when looprig runs it and sees the exit code itself; a run in your own shell proves nothing to its gate. Run exactly this instead: ${looprigRunner(root, harness)} observe --kind ${wanted.kind} -- ${wanted.command} (or the evidence_observe tool with kind "${wanted.kind}" and that command). You get the same output.`
  );
}

function preTool(
  harness: HarnessId,
  engine: Engine,
  payload: Payload,
  root: string,
  cwd: string
): HookReply {
  const view = engine.status();
  if (view.run?.status !== 'active' || view.phase === null) return NOTHING;
  const routed = routeToObserve(harness, view.phase, payload, root);
  if (routed !== null) return routed;
  const {protect, id: phaseId} = view.phase;
  const {protect: invariants, excused} = view.invariants;
  if (protect.length === 0 && invariants.length === 0) return NOTHING;
  // Windows and macOS resolve TEST.JS to test.js; the refusal must too.
  const ignoreCase =
    process.platform === 'win32' || process.platform === 'darwin';
  const matcher = (globs: readonly string[]) => {
    const patterns = globs.map(glob => globToRegExp(glob, {ignoreCase}));
    return (target: string): boolean =>
      patterns.some(pattern => pattern.test(target));
  };
  const targets = targetPaths(payload.tool_input, root, cwd);
  // The project's invariants come first: no phase can relax them. A path a
  // person's break-glass covers is let through, and judged at the gate.
  const isExcused = matcher(excused);
  const invariantHit = targets
    .filter(matcher(invariants))
    .find(target => !isExcused(target));
  if (invariantHit !== undefined) {
    return denyTool(
      harness,
      `looprig: "${invariantHit}" is protected by this project's invariants, in every phase of every loop. Solve the task without modifying it. If the change is truly needed, stop and tell the user why: only a person can allow it, with \`looprig break-glass\`.`
    );
  }
  const hit = targets.find(matcher(protect));
  if (hit === undefined) return NOTHING;
  return denyTool(
    harness,
    `looprig: "${hit}" is protected during phase "${phaseId}" of loop "${view.run.loop}". Solve the task without modifying it.`
  );
}

/** What a search tool call is looking for, in any supported harness's shape. */
function searchedFor(toolInput: unknown): string | null {
  if (typeof toolInput !== 'object' || toolInput === null) return null;
  const input = toolInput as Record<string, unknown>;
  for (const key of ['pattern', 'query', 'regex']) {
    const value = input[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return null;
}

/**
 * The agent is about to search the tree. If it is searching for a plain name
 * the map knows, the answer goes with the search. Otherwise, a few times and
 * only while the agent is not using the map, it is told the map exists.
 *
 * It never refuses and never changes the call: the search runs regardless.
 */
async function preSearch(
  harness: HarnessId,
  engine: Engine,
  payload: Payload
): Promise<HookReply> {
  const wanted = searchedFor(payload.tool_input);
  if (wanted !== null && IDENTIFIER.test(wanted)) {
    await engine.refreshCodeMap();
    const defined = engine.symbolsNamed([wanted], MAX_MAP_ANSWERS);
    if (defined.length > 0) {
      return adviseTool(
        harness,
        [
          `looprig code map — "${wanted}" is defined at:`,
          describeSymbols(wanted, defined),
          '',
          'It is used at (matched by name):',
          describeReferences(
            wanted,
            engine.findReferences(wanted, MAX_MAP_ANSWERS)
          ),
          '',
          'map_refs lists every use; map_affected lists what depends on a file.',
        ].join('\n')
      );
    }
  }

  const now = Date.parse(nowIso());
  const recent = engine
    .activity({limit: MAP_ACTIVITY_SCANNED})
    .filter(row => now - Date.parse(row.createdAt) < MAP_QUIET_MS);
  // The agent already knows: it used the map, or has been told enough.
  const usedMap = recent.some(row => /^map[_ ]/.test(row.name));
  const pointers = recent.filter(row => row.name === MAP_POINTER).length;
  if (usedMap || pointers >= MAX_MAP_POINTERS) return NOTHING;
  engine.recordActivity({
    source: 'harness',
    name: MAP_POINTER,
    args: {searchedFor: wanted},
    ok: true,
    durationMs: 0,
  });
  return adviseTool(
    harness,
    'looprig: this repository has a code map, kept up to date for you. Before searching files, try map_search (where a name is defined), map_refs (where it is used), map_file (what a file holds) or map_affected (what depends on a file). They answer from an index and cost far fewer tokens than reading search results. Your search will still run.'
  );
}

/** A short description of why a tool call failed, from whatever was sent. */
function failureText(payload: Payload): string {
  for (const value of [payload.error, payload.tool_response]) {
    if (typeof value === 'string' && value !== '') return value;
    if (typeof value === 'object' && value !== null) {
      return JSON.stringify(value);
    }
  }
  return 'The harness reported that this tool call failed.';
}

function postTool(
  harness: HarnessId,
  payload: Payload,
  cwd: string,
  failed: boolean
): HookReply {
  if (payload.tool_name === undefined || payload.tool_name === '') {
    return {output: null, note: 'looprig: the payload named no tool.'};
  }
  const outcome = logActivity(
    cwd,
    {
      source: 'harness',
      name: payload.tool_name,
      args: payload.tool_input,
      ok: !failed,
      errorMessage: failed
        ? firstLine(failureText(payload), MAX_ERROR_CHARS)
        : undefined,
      // Harnesses do not report how long a tool took.
      durationMs: 0,
    },
    `harness:${harness}`
  );
  return outcome.recorded || outcome.noProject
    ? NOTHING
    : {
        output: null,
        note: `looprig: could not record the ${payload.tool_name} call: ${outcome.problem}`,
      };
}

/**
 * Records how many tokens the session has used so far, if the payload names
 * a transcript this can read. The reading carries the amount used since the
 * session's last one, which is what a timeline adds up.
 *
 * It never fails the hook: see FAILURE DIRECTION in `tokens.ts`.
 */
function recordTokens(
  harness: HarnessId,
  payload: Payload,
  cwd: string,
  roots: readonly string[] | undefined
): void {
  if (payload.transcript_path === undefined) return;
  const usage = readTranscriptUsage(payload.transcript_path, roots);
  if (usage === null) return;
  const session =
    payload.session_id ?? path.basename(payload.transcript_path, '.jsonl');
  const total = totalTokens(usage);
  let previous = 0;
  try {
    const record = openRecord(cwd);
    try {
      for (const row of record.activity({
        name: TOKENS_ACTIVITY,
        limit: TOKEN_READINGS_SCANNED,
      })) {
        const reading = tokenReadingSchema.safeParse(
          JSON.parse(row.args) as unknown
        );
        if (reading.success && reading.data.session === session) {
          previous = reading.data.total;
          break;
        }
      }
    } finally {
      record.close();
    }
  } catch {
    // No project here, or a record that cannot be read: nothing to add to.
    return;
  }
  // Nothing used since the last reading: do not record the same number twice.
  if (total === previous) return;
  const reading: TokenReading = {
    session,
    input: usage.input,
    output: usage.output,
    cacheRead: usage.cacheRead,
    cacheWrite: usage.cacheWrite,
    total,
    // A transcript that was compacted or replaced can count lower than before.
    delta: Math.max(0, total - previous),
  };
  logActivity(
    cwd,
    {
      source: 'harness',
      name: TOKENS_ACTIVITY,
      args: reading,
      ok: true,
      durationMs: 0,
    },
    `hook:${harness}`
  );
}

/** Records what the person typed. Says nothing back: the prompt goes ahead. */
function prompt(
  harness: HarnessId,
  payload: Payload,
  cwd: string,
  roots: readonly string[] | undefined
): HookReply {
  recordTokens(harness, payload, cwd, roots);
  const text = payload.prompt?.trim() ?? '';
  if (text === '') return NOTHING;
  const outcome = logActivity(
    cwd,
    {
      source: 'harness',
      name: PROMPT_ACTIVITY,
      args: {
        prompt: text.slice(0, MAX_PROMPT_CHARS),
        chars: text.length,
        session: payload.session_id ?? null,
      } satisfies PromptRecord,
      ok: true,
      durationMs: 0,
    },
    `hook:${harness}`
  );
  return outcome.recorded || outcome.noProject
    ? NOTHING
    : {
        output: null,
        note: `looprig: could not record the prompt: ${outcome.problem}`,
      };
}

/**
 * Handles one hook invocation. Never throws: see FAILURE DIRECTION above.
 *
 * @param rawInput The hook payload exactly as the harness wrote it to stdin.
 */
export async function handleHook(
  harness: HarnessId,
  event: HookEvent,
  rawInput: string,
  options: HookOptions
): Promise<HookReply> {
  // A harness that a gate's own command started (a model run by a benchmark
  // gate) is not the agent doing the loop's work. It is told nothing about
  // the run and records nothing in it, and its stop must never judge the
  // gates: that would run the gate that started it, from inside itself.
  if (envFlag(ENV.gate)) return NOTHING;
  const payload = parsePayload(rawInput);
  const cwd = payload.cwd ?? options.cwd;
  try {
    if (event === 'post-tool' || event === 'post-tool-failure') {
      return postTool(harness, payload, cwd, event === 'post-tool-failure');
    }
    if (event === 'prompt') {
      return prompt(harness, payload, cwd, options.transcriptRoots);
    }
    // Before the gates are judged: a run that completes here still gets the
    // tokens of its last turn.
    if (event === 'stop') {
      recordTokens(harness, payload, cwd, options.transcriptRoots);
    }
    // `looprig run` judges the gates for the iterations it drives; a stop
    // hook inside one would evaluate them a second time.
    if (event === 'stop' && envFlag(ENV.driver)) return NOTHING;

    const session = openProject(cwd, {
      actor: `hook:${harness}`,
      gates: options.gates,
    });
    try {
      switch (event) {
        case 'session-start':
          return await sessionStart(session.engine);
        case 'pre-search':
          return await preSearch(harness, session.engine, payload);
        case 'stop':
          return await stop(harness, session.engine);
        case 'pre-tool':
          return preTool(
            harness,
            session.engine,
            payload,
            session.project.root,
            cwd
          );
      }
    } finally {
      session.close();
    }
  } catch (error) {
    // Fail open. The failure is still worth a line on stderr and, where
    // there is a project, an entry in the activity record.
    const failure = describeFailure(error);
    if (failure.errorCode !== 'E_NOT_INITIALIZED') {
      logActivity(
        cwd,
        {
          source: 'harness',
          name: `hook:${event}`,
          ok: false,
          ...failure,
          durationMs: 0,
        },
        `hook:${harness}`
      );
    }
    return {
      output: null,
      note:
        failure.errorCode === 'E_NOT_INITIALIZED'
          ? undefined
          : `looprig hook ${event} did nothing: ${firstLine(errorChain(error), MAX_ERROR_CHARS)}`,
    };
  }
}
