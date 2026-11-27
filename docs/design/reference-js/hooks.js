// Hook adapter: one normalized lifecycle, translated per harness.
//
//   looprig hook <claude|codex|gemini|opencode> <session-start|stop|pre-tool>
//
// stdin is the harness's hook JSON; stdout is the harness's expected reply.
//   session-start → inject loop state + memory (hookSpecificOutput.additionalContext)
//   stop          → evaluate gates; if not done, refuse the stop with a reason that
//                   becomes the agent's next prompt (Claude/Codex: decision "block";
//                   Gemini AfterAgent: decision "deny"; OpenCode plugin: re-prompts)
//   pre-tool      → path guards (src/guard.js; never loads SQLite)
//
// Stop and session-start fail OPEN: a broken hook must never trap or brick the agent.
// Infinite continuation is impossible by construction: every refusal spends attempt
// and iteration budget, and an exhausted budget escalates and lets the agent stop.
import { loadProject } from './config.js';
import { renderContinuation } from './context.js';
import { Rig } from './engine.js';

export const HARNESSES = ['claude', 'codex', 'gemini', 'opencode'];

export async function readStdin(stream = process.stdin) {
  if (stream.isTTY) return '';
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

/** Returns { output: object | null, log?: string }. Never throws. */
export async function handleHook(harness, event, input = {}) {
  if (!HARNESSES.includes(harness)) return { output: null, log: `looprig: unknown harness "${harness}" (expected ${HARNESSES.join(', ')})` };
  const cwd = input.cwd || process.cwd();
  try {
    const project = await loadProject(cwd);
    if (!project.initialized) return { output: null };
    if (event === 'session-start') return await sessionStart(harness, cwd);
    if (event === 'stop') return await stop(harness, cwd);
    return { output: null, log: `looprig: unsupported hook event "${event}"` };
  } catch (e) {
    return {
      output: harness === 'codex' ? null : { systemMessage: `looprig hook error (continuing without gates): ${e.message.split('\n')[0]}` },
      log: `looprig: ${e.stack || e}`,
    };
  }
}

async function sessionStart(harness, cwd) {
  const rig = await Rig.open(cwd, { actor: `hook:${harness}` });
  try {
    const text = rig.prompt('session');
    return { output: text ? { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } } : null };
  } finally {
    rig.close();
  }
}

async function stop(harness, cwd) {
  if (process.env.LOOPRIG_DRIVER === '1') return { output: null }; // `looprig run` owns gating for its iterations
  const rig = await Rig.open(cwd, { actor: `hook:${harness}` });
  try {
    const run = rig.currentRun();
    if (!run || run.status !== 'active') return { output: null };
    const adv = await rig.advance(run.id, { route: true });
    const maxChars = rig.config.context.maxChars;
    const continueWith = (a) => renderContinuation(a, rig.status(), rig.contextMemories(rig.currentRun()), maxChars);
    switch (adv.outcome) {
      case 'advanced':
      case 'goto':
      case 'retry':
        return { output: formatStop(harness, { block: true, reason: continueWith(adv) }) };
      case 'completed':
      case 'failed': {
        const r = adv.routed;
        if (r?.action === 'start') return { output: formatStop(harness, { block: true, reason: continueWith({ outcome: 'started', reason: r.reason }) }) };
        const tail = r && r.action !== 'none' ? ` Orchestrator → ${r.action}${r.reason ? `: ${r.reason}` : ''}.` : '';
        return { output: formatStop(harness, { message: `looprig: run ${adv.run.id} (${adv.run.loop}) ${adv.outcome}.${tail}` }) };
      }
      case 'escalated':
        return { output: formatStop(harness, { message: `looprig: escalated to a human — ${adv.decision.reason} Run \`looprig approve\` to continue or \`looprig abort\`.` }) };
      default:
        return { output: formatStop(harness, { message: adv.message ? `looprig: ${adv.message}` : '' }) };
    }
  } finally {
    rig.close();
  }
}

export function formatStop(harness, { block = false, reason = '', message = '' }) {
  if (block) return harness === 'gemini' ? { decision: 'deny', reason } : { decision: 'block', reason };
  if (!message || harness === 'codex') return null; // Codex: stay quiet unless refusing; extra fields are undocumented
  return { systemMessage: message };
}
