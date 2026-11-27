// Gates: deterministic exit criteria for a phase.
//
// A gate returns { pass, message, evidence }. When it fails, `message` is sent to
// the agent verbatim, so it is written as a prompt: what is wrong and what to do.
// A gate that throws is a failed gate — gates fail closed.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { importFresh } from './config.js';
import { checkOutput } from './loops.js';
import { hashFiles, matchFiles, sha256, tailLines } from './util.js';

export const builtinGates = {
  /** { type: 'command', run: 'npm test', expectExit?: 0, timeoutMs?, cwd? } */
  async command(ctx, g) {
    const r = ctx.exec(g.run, { cwd: g.cwd, timeoutMs: g.timeoutMs });
    const expected = g.expectExit ?? 0;
    const pass = r.code === expected;
    const output = tailLines(r.output, g.tailLines ?? 40);
    return {
      pass,
      message: pass
        ? `\`${g.run}\` exited ${r.code}.`
        : `${g.message || `\`${g.run}\` exited ${r.code} (expected ${expected}). Read the output and fix the cause, not the check.`}\n--- output ---\n${output}`,
      evidence: { exit: r.code, timedOut: r.timedOut, output },
    };
  },

  /** { type: 'file', path: 'docs/adr/*.md', absent?: false } */
  async file(ctx, g) {
    const found = matchFiles(ctx.root, g.path);
    const pass = g.absent ? found.length === 0 : found.length > 0;
    return {
      pass,
      message: pass
        ? `${found.length} file(s) match ${g.path}.`
        : g.message || (g.absent ? `Remove the files matching ${g.path}: ${found.slice(0, 10).join(', ')}.` : `Create a file matching ${g.path}.`),
      evidence: { matches: found.slice(0, 50) },
    };
  },

  /** { type: 'grep', path: 'src/**', pattern: 'TODO', flags?, absent?: false } */
  async grep(ctx, g) {
    const re = new RegExp(g.pattern, g.flags || '');
    const hits = [];
    for (const f of matchFiles(ctx.root, g.path)) {
      const lines = fs.readFileSync(path.join(ctx.root, f), 'utf8').split(/\r?\n/);
      lines.forEach((line, i) => {
        if (re.test(line) && hits.length < 50) hits.push(`${f}:${i + 1}: ${line.trim().slice(0, 160)}`);
      });
    }
    const pass = g.absent ? hits.length === 0 : hits.length > 0;
    return {
      pass,
      message: pass
        ? `/${g.pattern}/ ${g.absent ? 'absent' : 'present'} in ${g.path}.`
        : g.message || (g.absent ? `Remove these matches of /${g.pattern}/:\n${hits.join('\n')}` : `Expected /${g.pattern}/ somewhere in ${g.path}; none found.`),
      evidence: { hits },
    };
  },

  /** { type: 'evidence', kind: 'reproduction', scope?: 'phase' | 'run', min?: 1 } */
  async evidence(ctx, g) {
    const rows = ctx.evidence(g.kind, g.scope || 'phase');
    const pass = rows.length >= (g.min ?? 1);
    return {
      pass,
      message: pass
        ? `${rows.length} "${g.kind}" evidence record(s).`
        : g.message ||
          `No "${g.kind}" evidence recorded${(g.scope || 'phase') === 'phase' ? ' in this phase' : ''}. Do the work, then record it: \`looprig evidence add ${g.kind} "<what you observed>"\` (or the evidence_add tool) with the actual output.`,
      evidence: { ids: rows.map((r) => r.id) },
    };
  },

  /** { type: 'output', key: 'kind' } — implicit for required phase outputs. */
  async output(ctx, g) {
    const spec = ctx.phase.outputs[g.key] || { type: 'string' };
    const value = ctx.outputs()[g.key];
    if (value === undefined) {
      const allowed = spec.enum ? ` One of: ${spec.enum.map((e) => JSON.stringify(e)).join(', ')}.` : '';
      return {
        pass: false,
        message: g.message || `Set the "${g.key}" output: \`looprig output set ${g.key} <value>\` (or the output_set tool).${allowed} The orchestrator routes on it.`,
        evidence: {},
      };
    }
    const err = checkOutput(spec, value);
    return { pass: !err, message: err ? `Output "${g.key}" ${err}.` : `${g.key} = ${JSON.stringify(value)}`, evidence: { value } };
  },

  /** { type: 'unchanged', paths: ['test/**'] } — files must match their hashes at phase entry. */
  async unchanged(ctx, g) {
    const before = ctx.phaseSnapshot()[g.id] || {};
    const after = hashFiles(ctx.root, g.paths);
    const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((f) => before[f] !== after[f]).sort();
    return {
      pass: changed.length === 0,
      message: changed.length
        ? g.message || `These files are protected in phase "${ctx.phase.id}" and were changed: ${changed.join(', ')}. Restore them (e.g. \`git checkout -- <file>\`) and solve the task without editing them.`
        : `${Object.keys(after).length} protected file(s) unchanged.`,
      evidence: { changed },
    };
  },

  /** { type: 'approval' } — a human ran `looprig approve` during this phase. */
  async approval(ctx, g) {
    const rows = ctx.approvals();
    return {
      pass: rows.length > 0,
      message: rows.length
        ? `Approved by ${rows[rows.length - 1].by || 'a human'}.`
        : g.message || `Phase "${ctx.phase.id}" needs human approval. Summarize what you did and stop; a human runs \`looprig approve\`.`,
      evidence: { approvals: rows.map((r) => r.id) },
    };
  },

  /** { type: 'artifact', name: 'run-report' } — rendered in this run, and the file on disk is unmodified. */
  async artifact(ctx, g) {
    const row = ctx.artifact(g.name);
    if (!row) {
      return {
        pass: false,
        message: g.message || `Artifact "${g.name}" has not been rendered in this run. Run \`looprig artifact render ${g.name}\` (or artifact_render) once its inputs are recorded.`,
        evidence: {},
      };
    }
    let disk = null;
    try {
      disk = sha256(fs.readFileSync(path.join(ctx.root, row.path)));
    } catch {}
    const pass = disk === row.sha256;
    return {
      pass,
      message: pass ? `${row.path} matches its recorded hash.` : `${row.path} was ${disk ? 'edited' : 'deleted'} after rendering. Artifacts are deterministic: re-render with \`looprig artifact render ${g.name}\` instead of editing.`,
      evidence: { path: row.path, recorded: row.sha256, disk },
    };
  },

  /** { type: 'custom', module: '.looprig/gates/x.mjs', options? } or { type: 'custom', check: fn } */
  async custom(ctx, g) {
    const fn = g.check || (await importFresh(path.resolve(ctx.root, g.module)));
    return (typeof fn === 'function' ? fn : fn.check)(ctx, g);
  },
};

/** Evaluate every gate of a phase. Never throws; a crashing gate is a failing gate. */
export async function evaluateGates(ctx, gates, registry = {}) {
  const results = [];
  for (const g of gates) {
    const impl = registry[g.type] || builtinGates[g.type];
    let r;
    if (!impl) {
      r = { pass: false, message: `Unknown gate type "${g.type}". Define it in .looprig/gates/${g.type}.mjs or looprig.config.mjs → gates.` };
    } else {
      try {
        r = await impl(ctx, g);
      } catch (e) {
        r = { pass: false, message: `Gate "${g.id}" crashed: ${e.message}`, evidence: { error: String(e.stack || e).slice(0, 2000) } };
      }
    }
    results.push({
      gate: g.id,
      type: g.type,
      pass: Boolean(r?.pass),
      message: String(r?.message ?? (r?.pass ? 'ok' : 'failed')),
      evidence: r?.evidence ?? {},
    });
  }
  return results;
}

/** Run a shell command for a gate. Bounded output, bounded time. */
export function execCommand(root, cmd, { cwd, timeoutMs = 10 * 60_000, env } = {}) {
  const r = spawnSync(cmd, {
    cwd: cwd ? path.resolve(root, cwd) : root,
    shell: true,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, ...env, LOOPRIG_GATE: '1' },
    windowsHide: true,
  });
  const timedOut = r.error?.code === 'ETIMEDOUT';
  return {
    code: r.status ?? (timedOut ? 124 : 1),
    timedOut,
    stdout: r.stdout || '',
    stderr: r.stderr || '',
    output: `${r.stdout || ''}${r.stderr ? `\n${r.stderr}` : ''}${r.error && !timedOut ? `\n${r.error.message}` : ''}${timedOut ? `\n[timed out after ${timeoutMs}ms]` : ''}`,
  };
}
