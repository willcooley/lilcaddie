// Per-tool-call path guard. This runs once per tool call, so it is the one
// latency-critical path in looprig: it reads a small JSON file the engine writes
// on phase entry (.looprig/state/guards.json) and never opens SQLite.
//
// It is also the seam for a native client: the stdin/stdout contract below is
// all a Rust (or Go) replacement has to implement. See docs/ARCHITECTURE.md.
//
// Bash commands that touch protected files are not parsed here; the phase's
// `unchanged` gate catches those deterministically when the agent stops.
import fs from 'node:fs';
import path from 'node:path';
import { globToRegExp, toPosix } from './util.js';

export async function runGuardHook(harness) {
  try {
    const raw = await readAll();
    const input = raw.trim() ? JSON.parse(raw) : {};
    const verdict = evaluateGuard(harness, input);
    if (verdict) process.stdout.write(JSON.stringify(verdict));
  } catch (e) {
    process.stderr.write(`looprig guard error (allowing the call): ${e.message}\n`);
  }
  return 0;
}

/** Pure-ish core, exported for tests: returns the harness's deny payload, or null to allow. */
export function evaluateGuard(harness, input) {
  const cwd = input.cwd || process.cwd();
  const root = findRoot(cwd);
  if (!root) return null;
  const file = process.env.LOOPRIG_DB
    ? path.join(path.dirname(path.resolve(process.env.LOOPRIG_DB)), 'guards.json')
    : path.join(root, '.looprig', 'state', 'guards.json');
  let guards;
  try {
    guards = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  if (!guards?.protect?.length) return null;
  const res = guards.protect.map(globToRegExp);
  const hit = targetPaths(input.tool_name, input.tool_input || input.args || {}, root, cwd).find((p) => res.some((r) => r.test(p)));
  if (!hit) return null;
  const reason = `looprig: "${hit}" is protected during phase "${guards.phase}" of loop "${guards.loop}". Solve the task without modifying it.`;
  if (harness === 'gemini' || harness === 'opencode') return { decision: 'deny', reason };
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } };
}

export function targetPaths(tool, input, root, cwd) {
  const out = [];
  for (const k of ['file_path', 'filePath', 'path', 'absolute_path', 'notebook_path', 'target_file']) {
    if (typeof input[k] === 'string') out.push(input[k]);
  }
  for (const e of Array.isArray(input.edits) ? input.edits : []) if (typeof e?.file_path === 'string') out.push(e.file_path);
  // Codex apply_patch: file names live in the patch envelope.
  const patchText = [input.patch, input.input, typeof input.command === 'string' ? input.command : Array.isArray(input.command) ? input.command.join(' ') : '']
    .filter((s) => typeof s === 'string')
    .join('\n');
  for (const m of patchText.matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm)) out.push(m[1].trim());
  return out.map((p) => toPosix(path.relative(root, path.resolve(cwd, p)))).filter((p) => p && !p.startsWith('..'));
}

function findRoot(start) {
  if (process.env.LOOPRIG_ROOT) return path.resolve(process.env.LOOPRIG_ROOT);
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, '.looprig'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

async function readAll() {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}
