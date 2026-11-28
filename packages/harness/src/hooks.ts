/**
 * Hook adapter: one lifecycle, translated for each harness.
 *
 *   session-start      inject loop state and memory as context
 *   stop               the agent wants to finish: evaluate the gates and, if
 *                      the phase is not done, send it back with the reason
 *   pre-tool           refuse an edit to a path the current phase protects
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
  describeFailure,
  describeStatus,
  logActivity,
  openProject,
  relevantMemories,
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
  stripBom,
  toPosix,
  truncate,
  type HarnessId,
  type HookEvent,
} from '@looprig/shared';

/** What a hook writes to stdout: a JSON object, or nothing. */
export interface HookReply {
  readonly output: Readonly<Record<string, unknown>> | null;
  /** For stderr: why a hook did nothing, when that is worth knowing. */
  readonly note?: string | undefined;
}

export interface HookOptions {
  /** Used when the payload carries no `cwd` of its own. */
  readonly cwd: string;
  readonly gates?: GateRegistry | undefined;
}

const NOTHING: HookReply = {output: null};
const MAX_REASON_CHARS = 6_000;
const MAX_ERROR_CHARS = 500;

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

function statusText(engine: Engine): string {
  const view = engine.status();
  return describeStatus(view, relevantMemories(engine, view));
}

function sessionStart(engine: Engine): HookReply {
  const view = engine.status();
  const memories = relevantMemories(engine, view);
  // Say nothing when there is nothing to say: no run and nothing remembered.
  if (view.run === null && memories.length === 0) return NOTHING;
  return injectContext(describeStatus(view, memories));
}

async function stop(harness: HarnessId, engine: Engine): Promise<HookReply> {
  const run = engine.currentRun();
  if (run?.status !== 'active') return NOTHING;
  const advanced = await engine.advance(run.id);
  switch (advanced.outcome) {
    case 'retry':
      return refuseStop(
        harness,
        `looprig: you are not done — ${advanced.decision.reason}\n\n${statusText(engine)}`
      );
    case 'advanced':
    case 'goto':
      return refuseStop(
        harness,
        `looprig: ${advanced.decision.reason} Continue with the next phase.\n\n${statusText(engine)}`
      );
    case 'completed':
    case 'failed': {
      // The run ended: let the orchestrator choose what comes next, and keep
      // the agent working only if it started something.
      const routed = await engine.route();
      if (routed.action !== 'start') return NOTHING;
      return refuseStop(
        harness,
        `looprig: the previous loop ${advanced.outcome}; the orchestrator started "${routed.to ?? ''}" (${routed.reason})\n\n${statusText(engine)}`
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

function preTool(
  harness: HarnessId,
  engine: Engine,
  payload: Payload,
  root: string,
  cwd: string
): HookReply {
  const view = engine.status();
  if (view.run?.status !== 'active' || view.phase === null) return NOTHING;
  const {protect, id: phaseId} = view.phase;
  if (protect.length === 0) return NOTHING;
  // Windows and macOS resolve TEST.JS to test.js; the refusal must too.
  const ignoreCase =
    process.platform === 'win32' || process.platform === 'darwin';
  const patterns = protect.map(glob => globToRegExp(glob, {ignoreCase}));
  const hit = targetPaths(payload.tool_input, root, cwd).find(target =>
    patterns.some(pattern => pattern.test(target))
  );
  if (hit === undefined) return NOTHING;
  return denyTool(
    harness,
    `looprig: "${hit}" is protected during phase "${phaseId}" of loop "${view.run.loop}". Solve the task without modifying it.`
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
  const payload = parsePayload(rawInput);
  const cwd = payload.cwd ?? options.cwd;
  try {
    if (event === 'post-tool' || event === 'post-tool-failure') {
      return postTool(harness, payload, cwd, event === 'post-tool-failure');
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
          return sessionStart(session.engine);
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
