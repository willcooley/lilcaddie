// The orchestrator. Its sole purpose is routing: given what the store and the
// repository deterministically say (artifacts, recorded outputs, run outcomes,
// gate results), choose the next sequence and move the cursor there.
//
// It never does work, never calls a model, and never guesses. Routes are data:
// an ordered list where the first matching `when` wins. Every move records the
// full evaluation trace, so "why did it go to bugfix?" is answered from the ledger.
//
//   export default defineOrchestrator({
//     routes: [
//       { id: 'triage', when: { not: { run: 'triage' } },              to: 'triage' },
//       { id: 'bug',    when: { output: 'triage.kind', equals: 'bug' }, to: 'bugfix' },
//       { id: 'done',   when: { artifact: 'run-report' },              to: '$done' },
//     ],
//   });
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { importFresh } from './config.js';
import { evaluateGates } from './gates.js';
import { RigError, canonical, sha256 } from './util.js';

export const DONE = '$done';
export const HALT = '$halt';

const COND_KEYS = ['all', 'any', 'not', 'always', 'artifact', 'file', 'output', 'run', 'last', 'gate'];

export async function loadOrchestrator(project, loops) {
  for (const name of ['orchestrator.mjs', 'orchestrator.js', 'orchestrator.json']) {
    const file = path.join(project.paths.dir, name);
    if (!fs.existsSync(file)) continue;
    const def = name.endsWith('.json') ? JSON.parse(fs.readFileSync(file, 'utf8')) : await importFresh(file);
    return normalizeOrchestrator(def, loops, `.looprig/${name}`);
  }
  if (project.config.orchestrator?.routes) return normalizeOrchestrator(project.config.orchestrator, loops, 'looprig.config → orchestrator');
  return null;
}

export function normalizeOrchestrator(def, loops, source = 'orchestrator') {
  if (!def || !Array.isArray(def.routes) || def.routes.length === 0) {
    throw new RigError(`${source}: needs a non-empty routes array.`, { hint: "routes: [{ id: 'start', when: true, to: '<loop>' }]" });
  }
  const ids = new Set();
  const routes = def.routes.map((r, i) => {
    const id = r.id || `route-${i + 1}`;
    if (ids.has(id)) throw new RigError(`${source}: duplicate route id "${id}".`);
    ids.add(id);
    if (!r.to) throw new RigError(`${source}: route "${id}" needs "to" (a loop name, "${DONE}" or "${HALT}").`);
    if (r.to !== DONE && r.to !== HALT && !loops.has(r.to)) {
      throw new RigError(`${source}: route "${id}" goes to unknown loop "${r.to}".`, { hint: `Known loops: ${[...loops.keys()].join(', ') || '(none)'}.` });
    }
    const when = r.when ?? true;
    validateCondition(when, `${source} route "${id}"`);
    return { id, when, to: r.to, goal: r.goal ?? null, reason: r.reason ?? null };
  });
  return Object.freeze({ routes, maxHops: def.maxHops ?? null, source, hash: sha256(canonical(routes)).slice(0, 16) });
}

function validateCondition(c, where) {
  if (c === true || c === false) return;
  if (!c || typeof c !== 'object' || Array.isArray(c)) throw new RigError(`${where}: condition must be an object or true/false, got ${JSON.stringify(c)}.`);
  const key = COND_KEYS.find((k) => k in c);
  if (!key) throw new RigError(`${where}: unknown condition ${JSON.stringify(c)}.`, { hint: `Use one of: ${COND_KEYS.join(', ')}.` });
  if (key === 'all' || key === 'any') {
    if (!Array.isArray(c[key])) throw new RigError(`${where}: "${key}" takes an array of conditions.`);
    c[key].forEach((s) => validateCondition(s, where));
  }
  if (key === 'not') validateCondition(c.not, where);
  if (key === 'gate' && !['command', 'file', 'grep'].includes(c.gate?.type)) {
    throw new RigError(`${where}: route gates must be command, file or grep (stateless checks).`);
  }
}

/** Evaluate one condition. Returns { value, trace } where trace is a human-readable reason. */
export async function evalCondition(c, facts) {
  if (c === true || c === false) return { value: c, trace: String(c) };
  if ('always' in c) return { value: Boolean(c.always), trace: `always ${Boolean(c.always)}` };
  if ('all' in c) {
    const parts = [];
    for (const s of c.all) {
      const r = await evalCondition(s, facts);
      parts.push(r.trace);
      if (!r.value) return { value: false, trace: `all[${parts.join(' & ')}]` };
    }
    return { value: true, trace: `all[${parts.join(' & ')}]` };
  }
  if ('any' in c) {
    const parts = [];
    for (const s of c.any) {
      const r = await evalCondition(s, facts);
      parts.push(r.trace);
      if (r.value) return { value: true, trace: `any[${parts.join(' | ')}]` };
    }
    return { value: false, trace: `any[${parts.join(' | ')}]` };
  }
  if ('not' in c) {
    const r = await evalCondition(c.not, facts);
    return { value: !r.value, trace: `not(${r.trace})` };
  }
  if ('artifact' in c) {
    const a = facts.artifacts[c.artifact];
    const present = Boolean(a?.valid);
    const want = c.exists ?? true;
    return { value: present === want, trace: `artifact ${c.artifact} ${present ? 'present' : a ? 'stale' : 'absent'}` };
  }
  if ('file' in c) {
    const n = facts.files(c.file).length;
    const want = c.exists ?? true;
    return { value: n > 0 === want, trace: `file ${c.file} ×${n}` };
  }
  if ('output' in c) {
    const v = facts.outputs[c.output];
    let value;
    if ('equals' in c) value = canonical(v ?? null) === canonical(c.equals);
    else if ('in' in c) value = c.in.some((x) => canonical(x) === canonical(v ?? null));
    else value = (v !== undefined) === (c.exists ?? true);
    return { value, trace: `output ${c.output}=${v === undefined ? 'unset' : JSON.stringify(v)}` };
  }
  if ('run' in c) {
    const runs = facts.runs.filter((r) => r.loop === c.run);
    const latest = runs[runs.length - 1];
    let value;
    if ('status' in c) value = Boolean(latest) && [].concat(c.status).includes(latest.status);
    else if ('atLeast' in c) value = runs.length >= c.atLeast;
    else value = Boolean(latest) === (c.exists ?? true);
    return { value, trace: `run ${c.run} ${latest ? `${latest.status} ×${runs.length}` : 'never'}` };
  }
  if ('last' in c) {
    const latest = facts.runs[facts.runs.length - 1];
    const value = latest?.loop === c.last && (!c.status || [].concat(c.status).includes(latest.status));
    return { value, trace: `last ${latest ? `${latest.loop}:${latest.status}` : 'none'}` };
  }
  if ('gate' in c) {
    const [r] = await evaluateGates(facts.gateCtx, [{ id: 'route-gate', ...c.gate }]);
    return { value: r.pass === (c.pass ?? true), trace: `gate ${c.gate.type}:${c.gate.run || c.gate.path} ${r.pass ? 'pass' : 'fail'}` };
  }
  return { value: false, trace: 'unknown' };
}

/** First matching route wins. Returns the route (or null) plus the trace of every route evaluated. */
export async function selectRoute(orchestrator, facts) {
  const traces = [];
  for (const r of orchestrator.routes) {
    const res = await evalCondition(r.when, facts);
    traces.push({ route: r.id, to: r.to, matched: res.value, why: res.trace });
    if (res.value) return { route: r, traces };
  }
  return { route: null, traces };
}

/**
 * Fingerprint of the state routing depends on, excluding run history: outputs,
 * artifacts and the git worktree. Taking the same route from the same
 * fingerprint twice means nothing changed in between — a no-progress cycle.
 */
export function stateFingerprint(facts) {
  const artifacts = Object.fromEntries(Object.entries(facts.artifacts).map(([k, v]) => [k, v.valid ? v.sha : null]));
  return sha256(canonical({ outputs: facts.outputs, artifacts, worktree: facts.worktree })).slice(0, 16);
}

export function gitFingerprint(root) {
  const git = (args) => spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true });
  const head = git(['rev-parse', 'HEAD']);
  if (head.status !== 0) return null;
  const diff = git(['diff', 'HEAD', '--no-color', '--', '.', ':(exclude).looprig/state']);
  const untracked = git(['ls-files', '--others', '--exclude-standard', '--', '.', ':(exclude).looprig/state'])
    .stdout.split('\n')
    .filter(Boolean)
    .sort()
    .map((f) => {
      try {
        return `${f}:${sha256(fs.readFileSync(path.join(root, f)))}`;
      } catch {
        return f;
      }
    });
  return sha256(`${head.stdout}\n${diff.stdout}\n${untracked.join('\n')}`).slice(0, 16);
}
