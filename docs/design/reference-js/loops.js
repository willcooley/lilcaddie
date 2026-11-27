// Loop definitions: named, versioned, hashed sequences of phases with exit gates.
import fs from 'node:fs';
import path from 'node:path';
import { importFresh } from './config.js';
import { RigError, canonical, sha256 } from './util.js';

const NAME = /^[a-z][a-z0-9-]*$/;

/**
 * Normalize and validate a loop definition. Returns a frozen copy with `hash`.
 * The hash covers everything that affects behaviour, so a run records exactly
 * which version of the loop it executed.
 */
export function normalizeLoop(def, source = 'loop definition') {
  if (!def || typeof def !== 'object') throw new RigError(`${source}: expected an object (export default defineLoop({...})).`);
  if (!NAME.test(def.name || '')) {
    throw new RigError(`${source}: loop name "${def.name}" is invalid.`, { hint: 'Use lowercase letters, digits and dashes, e.g. name: "bugfix".' });
  }
  if (!Array.isArray(def.phases) || def.phases.length === 0) {
    throw new RigError(`${source}: loop "${def.name}" has no phases.`, { hint: 'Add phases: [{ id: "reproduce", instructions: "...", gates: [...] }].' });
  }
  const ids = new Set();
  const phases = def.phases.map((p, i) => {
    if (!NAME.test(p.id || '')) throw new RigError(`${source}: phase ${i} has invalid id "${p.id}".`, { hint: 'Phase ids are lowercase-dashed, e.g. "fix".' });
    if (ids.has(p.id)) throw new RigError(`${source}: duplicate phase id "${p.id}".`);
    ids.add(p.id);
    const outputs = normalizeOutputs(p.outputs, `${source} phase "${p.id}"`);
    const gates = (p.gates || []).map((g, j) => {
      if (!g || typeof g.type !== 'string') throw new RigError(`${source}: phase "${p.id}" gate ${j} needs a "type".`);
      return { ...g, id: g.id || gateId(g, j) };
    });
    // Required outputs are an implicit gate: routing depends on them being present.
    for (const [key, spec] of Object.entries(outputs)) {
      if (spec.required) gates.push({ type: 'output', key, id: `output:${key}` });
    }
    if (p.protect?.length) gates.push({ type: 'unchanged', id: 'protect', paths: [].concat(p.protect) });
    return {
      id: p.id,
      title: p.title || p.id,
      instructions: (p.instructions || '').trim(),
      skill: p.skill || null,
      gates,
      onFail: p.onFail || null,
      protect: [].concat(p.protect || []),
      artifacts: [].concat(p.artifacts || []),
      outputs,
    };
  });
  for (const p of phases) {
    const goto = p.onFail?.then?.goto;
    if (goto && !ids.has(goto)) throw new RigError(`${source}: phase "${p.id}" onFail goes to unknown phase "${goto}".`);
  }
  const loop = {
    name: def.name,
    version: String(def.version ?? '1'),
    description: (def.description || '').trim(),
    budget: { maxIterations: def.budget?.maxIterations ?? null },
    phases,
    source,
  };
  const { source: _s, ...hashed } = loop;
  loop.hash = sha256(canonical(hashed)).slice(0, 16);
  return Object.freeze(loop);
}

function gateId(g, j) {
  const subject = g.run || g.path || g.kind || g.name || g.key || g.module || j;
  return `${g.type}:${String(subject).slice(0, 60)}`;
}

function normalizeOutputs(outputs, where) {
  const out = {};
  for (const [key, raw] of Object.entries(outputs || {})) {
    if (!NAME.test(key) && !/^[a-z][a-zA-Z0-9_]*$/.test(key)) throw new RigError(`${where}: output key "${key}" is invalid.`);
    const spec = Array.isArray(raw) ? { enum: raw } : typeof raw === 'string' ? { type: raw } : { ...raw };
    spec.type = spec.type || (spec.enum ? typeof spec.enum[0] : 'string');
    spec.required = spec.required ?? true;
    out[key] = spec;
  }
  return out;
}

/** Validate a value against a phase output spec. Returns an error message (a prompt), or null. */
export function checkOutput(spec, value) {
  if (spec.type === 'number' && typeof value !== 'number') return `must be a number, got ${JSON.stringify(value)}`;
  if (spec.type === 'boolean' && typeof value !== 'boolean') return `must be true or false, got ${JSON.stringify(value)}`;
  if (spec.type === 'string' && typeof value !== 'string') return `must be a string, got ${JSON.stringify(value)}`;
  if (spec.enum && !spec.enum.includes(value)) return `must be one of ${spec.enum.map((e) => JSON.stringify(e)).join(', ')}, got ${JSON.stringify(value)}`;
  if (spec.pattern && !new RegExp(spec.pattern).test(String(value))) return `must match /${spec.pattern}/`;
  return null;
}

export async function loadLoops(project) {
  const dir = project.paths.loops;
  const loops = new Map();
  if (!fs.existsSync(dir)) return loops;
  for (const file of fs.readdirSync(dir).sort()) {
    if (!/\.(mjs|js|json)$/.test(file)) continue;
    const full = path.join(dir, file);
    const rel = `.looprig/loops/${file}`;
    const def = file.endsWith('.json') ? JSON.parse(fs.readFileSync(full, 'utf8')) : await importFresh(full);
    const loop = normalizeLoop(def, rel);
    if (loops.has(loop.name)) throw new RigError(`Two loop files define "${loop.name}" (${loops.get(loop.name).source}, ${rel}).`);
    loops.set(loop.name, loop);
  }
  return loops;
}

export async function loadCustomGates(project) {
  const registry = { ...(project.config.gates || {}) };
  const dir = project.paths.gates;
  if (fs.existsSync(dir)) {
    for (const file of fs.readdirSync(dir).sort()) {
      if (!/\.(mjs|js)$/.test(file)) continue;
      const mod = await importFresh(path.join(dir, file));
      const fn = typeof mod === 'function' ? mod : mod.check;
      if (typeof fn !== 'function') {
        throw new RigError(`.looprig/gates/${file} must export a function.`, { hint: 'export default async function check(ctx, gate) { return { pass: true, message: "ok" } }' });
      }
      registry[file.replace(/\.(mjs|js)$/, '')] = fn;
    }
  }
  return registry;
}
