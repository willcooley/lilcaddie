// The engine. Everything that changes state goes through a Rig, and every change
// is one transaction: ledger event + projection update together.
//
// Concepts:
//   cursor  — the single pointer to "where are we": loop, run, phase. Moved only by
//             compare-and-swap; every move is a ledger event. One per store ("main").
//   run     — one execution of a loop. Phases advance only when every exit gate passes.
//   policy  — on gate failure: retry → then escalate | abort | goto (pure, see decisions.js).
//   route   — between runs, the orchestrator picks the next loop (see orchestrator.js).
import fs from 'node:fs';
import path from 'node:path';
import { loadArtifactTemplate, renderArtifact } from './artifacts.js';
import { loadProject } from './config.js';
import { renderPrompt, renderStatus } from './context.js';
import { openDb, tx } from './db.js';
import { classifyDecision, decideAfterGates } from './decisions.js';
import { evaluateGates, execCommand } from './gates.js';
import { appendEvent, queryEvents, verifyChain } from './ledger.js';
import { checkOutput, loadCustomGates, loadLoops } from './loops.js';
import { recallMemories, writeMemory } from './memory.js';
import { DONE, HALT, gitFingerprint, loadOrchestrator, selectRoute, stateFingerprint } from './orchestrator.js';
import { renderTemplate } from './template.js';
import { RigError, canonical, hashFiles, matchFiles, newId, now, parseJsonSafe, readText, sha256, truncate, writeText } from './util.js';

export const LIVE = ['active', 'paused', 'escalated'];
export const TERMINAL = ['completed', 'failed', 'aborted'];

/** Env vars that mean "this process was spawned by an agent harness". */
const AGENT_ENV = ['LOOPRIG_DRIVER', 'CLAUDECODE', 'GEMINI_CLI', 'CODEX_SANDBOX', 'OPENCODE'];

export class Rig {
  static async open(cwd = process.cwd(), { actor = 'cli', allowUninitialized = false } = {}) {
    const project = await loadProject(cwd);
    if (!project.initialized && !allowUninitialized) {
      throw new RigError(`No .looprig/ directory found at or above ${cwd}.`, { code: 'E_NOT_INITIALIZED', hint: 'Run `looprig init` at the repository root.' });
    }
    const loops = await loadLoops(project);
    const gates = await loadCustomGates(project);
    const orchestrator = await loadOrchestrator(project, loops);
    const db = openDb(project.paths.db);
    return new Rig({ project, db, loops, gates, orchestrator, actor });
  }

  constructor({ project, db, loops, gates, orchestrator, actor }) {
    Object.assign(this, { project, db, loops, gates, orchestrator, actor });
  }

  get root() {
    return this.project.root;
  }
  get config() {
    return this.project.config;
  }
  get paths() {
    return this.project.paths;
  }

  close() {
    try {
      this.db.close();
    } catch {}
  }

  event(kind, payload = {}, runId = null) {
    return appendEvent(this.db, { runId, kind, actor: this.actor, payload });
  }

  loop(name) {
    const l = this.loops.get(name);
    if (!l) {
      throw new RigError(`Unknown loop "${name}".`, {
        hint: this.loops.size ? `Known loops: ${[...this.loops.keys()].join(', ')}.` : 'Define one in .looprig/loops/<name>.mjs (`looprig init` creates an example).',
      });
    }
    return l;
  }

  // ================================================================ cursor

  cursor(id = 'main') {
    let row = this.db.prepare('SELECT * FROM cursors WHERE id = ?').get(id);
    if (!row) {
      tx(this.db, () => {
        this.db.prepare("INSERT OR IGNORE INTO cursors (id, epoch, status, hops, version, updated_at) VALUES (?, 1, 'idle', 0, 0, ?)").run(id, now());
      });
      row = this.db.prepare('SELECT * FROM cursors WHERE id = ?').get(id);
    }
    return row;
  }

  /** Compare-and-swap the cursor (call inside tx). Throws E_CURSOR_CONFLICT if it moved since expectVersion. */
  _moveCursor(id, expectVersion, fields, payload = {}) {
    const cur = this.db.prepare('SELECT * FROM cursors WHERE id = ?').get(id);
    if (!cur || cur.version !== expectVersion) {
      throw new RigError(`Cursor "${id}" moved underneath this operation (expected v${expectVersion}, found v${cur?.version}).`, {
        code: 'E_CURSOR_CONFLICT',
        hint: 'Another agent or process advanced it. Re-read `looprig status` and retry.',
      });
    }
    const next = { ...cur, ...fields };
    this.db
      .prepare('UPDATE cursors SET epoch=?, status=?, loop=?, run_id=?, phase=?, route=?, goal=?, hops=?, reason=?, version=version+1, updated_at=? WHERE id=? AND version=?')
      .run(next.epoch, next.status, next.loop, next.run_id, next.phase, next.route, next.goal, next.hops, next.reason, now(), id, expectVersion);
    this.event(
      'cursor.moved',
      {
        cursor: id,
        epoch: next.epoch,
        version: expectVersion + 1,
        from: { status: cur.status, loop: cur.loop, run: cur.run_id, phase: cur.phase },
        to: { status: next.status, loop: next.loop, run: next.run_id, phase: next.phase },
        ...payload,
      },
      next.run_id,
    );
    return next;
  }

  resetCursor({ goal = null, id = 'main' } = {}) {
    const cur = this.cursor(id);
    const run = cur.run_id ? this.db.prepare('SELECT * FROM runs WHERE id = ?').get(cur.run_id) : null;
    if (run && LIVE.includes(run.status)) {
      throw new RigError(`Run ${run.id} is still ${run.status}.`, { hint: 'Finish it or `looprig abort` before resetting the cursor.' });
    }
    tx(this.db, () =>
      this._moveCursor(id, cur.version, { epoch: cur.epoch + 1, status: 'idle', loop: null, run_id: null, phase: null, route: null, goal, hops: 0, reason: null }, { via: 'reset' }),
    );
    return this.cursor(id);
  }

  setGoal(goal, id = 'main') {
    const cur = this.cursor(id);
    tx(this.db, () => this._moveCursor(id, cur.version, { goal }, { via: 'goal' }));
  }

  // ================================================================= runs

  getRun(id) {
    const r = this.db.prepare('SELECT * FROM runs WHERE id = ?').get(id);
    if (!r) throw new RigError(`No run "${id}".`, { hint: 'List runs with `looprig runs`.' });
    return r;
  }

  currentRun(cursorId = 'main') {
    const c = this.cursor(cursorId);
    return c.run_id ? this.db.prepare('SELECT * FROM runs WHERE id = ?').get(c.run_id) || null : null;
  }

  resolveRun(runId) {
    const r = runId ? this.getRun(runId) : this.currentRun();
    if (!r) throw new RigError('There is no current run.', { hint: 'Start one with `looprig start <loop>`, or `looprig route` to let the orchestrator choose.' });
    return r;
  }

  requireActive(runId) {
    const r = this.resolveRun(runId);
    if (r.status !== 'active') {
      throw new RigError(`Run ${r.id} is ${r.status}, not active.`, {
        code: 'E_NOT_ACTIVE',
        hint: r.status === 'escalated' ? 'A human must `looprig approve` or `looprig abort`.' : r.status === 'paused' ? 'Run `looprig resume` first.' : 'Start a new run.',
      });
    }
    return r;
  }

  listRuns({ limit = 20 } = {}) {
    return this.db.prepare('SELECT * FROM runs ORDER BY started_at DESC, rowid DESC LIMIT ?').all(limit);
  }

  startRun(loopName, { goal = null, harness = null, input = null, force = false, via = 'manual', routeInfo = null, cursorId = 'main', expectVersion = null } = {}) {
    const loop = this.loop(loopName);
    const cur = this.cursor(cursorId);
    const existing = cur.run_id ? this.db.prepare('SELECT * FROM runs WHERE id = ?').get(cur.run_id) : null;
    if (existing && LIVE.includes(existing.status) && !force) {
      throw new RigError(`Run ${existing.id} (${existing.loop}) is still ${existing.status}.`, {
        code: 'E_RUN_LIVE',
        hint: 'Finish it, `looprig abort` it, or pass --force to abort it and start fresh.',
      });
    }
    const id = newId('r');
    tx(this.db, () => {
      if (existing && LIVE.includes(existing.status)) this._endRun(existing, 'aborted', `Superseded by ${id} (--force).`);
      const c = this.db.prepare('SELECT * FROM cursors WHERE id = ?').get(cursorId);
      const runGoal = goal ?? c.goal ?? null;
      const t = now();
      this.db
        .prepare(
          `INSERT INTO runs (id, loop, loop_version, loop_hash, goal, status, phase_index, phase, attempt, iteration, harness, cursor_id, cursor_epoch, input, started_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'active', 0, ?, 0, 0, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, loop.name, loop.version, loop.hash, runGoal, loop.phases[0].id, harness, cursorId, c.epoch, input ? canonical(input) : null, t, t);
      this.event('run.started', { loop: loop.name, version: loop.version, hash: loop.hash, goal: runGoal, harness, via }, id);
      this._enterPhase(id, loop, 0);
      this._moveCursor(
        cursorId,
        expectVersion ?? c.version,
        {
          status: 'running',
          loop: loop.name,
          run_id: id,
          phase: loop.phases[0].id,
          route: routeInfo?.route ?? null,
          hops: via === 'route' ? c.hops + 1 : c.hops,
          reason: routeInfo?.reason ?? null,
          goal: c.goal ?? runGoal,
        },
        { via, ...(routeInfo || {}) },
      );
    });
    this._writeGuards();
    return this.getRun(id);
  }

  _enterPhase(runId, loop, index) {
    const phase = loop.phases[index];
    const snapshots = {};
    for (const g of phase.gates) if (g.type === 'unchanged') snapshots[g.id] = hashFiles(this.root, g.paths);
    this.db.prepare('UPDATE runs SET phase_index = ?, phase = ?, attempt = 0, updated_at = ? WHERE id = ?').run(index, phase.id, now(), runId);
    return this.event('phase.entered', { phase: phase.id, index, snapshots }, runId);
  }

  _syncCursorPhase(runId, phase) {
    const c = this.db.prepare('SELECT * FROM cursors WHERE run_id = ?').get(runId);
    if (c) this._moveCursor(c.id, c.version, { phase }, { via: 'phase' });
  }

  _endRun(run, status, reason) {
    const t = now();
    this.db.prepare('UPDATE runs SET status = ?, reason = ?, ended_at = ?, updated_at = ?, lease_owner = NULL, lease_expires = NULL WHERE id = ?').run(status, reason, t, t, run.id);
    this.event(`run.${status}`, { reason }, run.id);
    const c = this.db.prepare('SELECT * FROM cursors WHERE run_id = ?').get(run.id);
    if (c) this._moveCursor(c.id, c.version, { status: 'idle', reason }, { via: 'run-end', outcome: status });
  }

  _setRunStatus(run, status, reason) {
    this.db.prepare('UPDATE runs SET status = ?, reason = ?, updated_at = ? WHERE id = ?').run(status, reason, now(), run.id);
    this.event(`run.${status}`, { reason }, run.id);
  }

  _phaseEntry(runId, phaseId) {
    const row = this.db
      .prepare("SELECT seq, payload FROM events WHERE run_id = ? AND kind = 'phase.entered' AND json_extract(payload, '$.phase') = ? ORDER BY seq DESC LIMIT 1")
      .get(runId, phaseId);
    return row ? { seq: row.seq, payload: JSON.parse(row.payload) } : { seq: 0, payload: {} };
  }

  pause(runId) {
    const run = this.requireActive(runId);
    tx(this.db, () => this._setRunStatus(run, 'paused', 'Paused by a human.'));
    this._writeGuards();
    return this.getRun(run.id);
  }

  resume(runId) {
    const run = this.resolveRun(runId);
    if (run.status !== 'paused') throw new RigError(`Run ${run.id} is ${run.status}, not paused.`);
    tx(this.db, () => this._setRunStatus(run, 'active', 'Resumed.'));
    this._writeGuards();
    return this.getRun(run.id);
  }

  abort(runId, reason = 'Aborted by a human.') {
    const run = this.resolveRun(runId);
    if (TERMINAL.includes(run.status)) throw new RigError(`Run ${run.id} already ${run.status}.`);
    tx(this.db, () => this._endRun(run, 'aborted', reason));
    this._writeGuards();
    return this.getRun(run.id);
  }

  // ================================================================ gates

  gateContext(run, loop, phase) {
    const db = this.db;
    const root = this.root;
    const entry = this._phaseEntry(run.id, phase.id);
    return {
      root,
      run: { id: run.id, loop: run.loop, goal: run.goal, attempt: run.attempt, iteration: run.iteration },
      loop: { name: loop.name, version: loop.version },
      phase,
      exec: (cmd, opts) => execCommand(root, cmd, opts),
      files: (glob) => matchFiles(root, glob),
      read: (rel) => readText(path.join(root, rel)),
      evidence: (kind, scope = 'phase') =>
        scope === 'phase'
          ? db.prepare('SELECT * FROM evidence WHERE run_id = ? AND kind = ? AND event_seq > ? ORDER BY id').all(run.id, kind, entry.seq)
          : db.prepare('SELECT * FROM evidence WHERE run_id = ? AND kind = ? ORDER BY id').all(run.id, kind),
      outputs: () => this.outputsFor(run.id),
      approvals: () => db.prepare('SELECT * FROM approvals WHERE run_id = ? AND phase = ? AND event_seq > ? ORDER BY id').all(run.id, phase.id, entry.seq),
      artifact: (name) => db.prepare('SELECT * FROM artifacts WHERE run_id = ? AND name = ? ORDER BY id DESC LIMIT 1').get(run.id, name) || null,
      phaseSnapshot: () => entry.payload.snapshots || {},
      memory: { recall: (q) => recallMemories(db, q) },
    };
  }

  /** Evaluate the current phase's gates and record the results. Does not change run state. */
  async checkGates(runId) {
    let run = this.resolveRun(runId);
    const loop = this.loop(run.loop);
    const phase = loop.phases[run.phase_index];
    for (const name of phase.artifacts) this.renderArtifact(name, { runId: run.id });
    run = this.getRun(run.id);
    const results = await evaluateGates(this.gateContext(run, loop, phase), phase.gates, this.gates);
    const pending = this.pendingDecisions(run.id);
    tx(this.db, () => {
      const ev = this.event(
        'gates.evaluated',
        { phase: phase.id, attempt: run.attempt, iteration: run.iteration, results: results.map((r) => ({ gate: r.gate, pass: r.pass })) },
        run.id,
      );
      const ins = this.db.prepare('INSERT INTO gate_results (run_id, phase, attempt, gate, pass, message, evidence, event_seq, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const r of results) ins.run(run.id, phase.id, run.attempt, r.gate, r.pass ? 1 : 0, truncate(r.message, 8000), truncate(canonical(r.evidence), 16000), ev.seq, now());
    });
    return { run, loop, phase, results, pending };
  }

  /**
   * The core step: evaluate gates, let the policy decide, apply the decision.
   * Outcomes: advanced | completed | retry | goto | escalated | failed | not-active | concurrent.
   */
  async advance(runId, { route = false } = {}) {
    const start = this.resolveRun(runId);
    if (start.status !== 'active') {
      return { outcome: 'not-active', run: start, results: [], message: `Run ${start.id} is ${start.status}.` };
    }
    const { run, loop, phase, results, pending } = await this.checkGates(start.id);
    const allPass = results.every((r) => r.pass);
    const iteration = run.iteration + 1;
    const attempt = allPass ? run.attempt : run.attempt + 1;
    const decision = decideAfterGates({
      allPass,
      pendingApprovals: pending.length,
      attempt,
      iteration,
      phase,
      policy: this.config.policy,
      budget: loop.budget,
      hasNextPhase: run.phase_index < loop.phases.length - 1,
    });
    let outcome;
    try {
      tx(this.db, () => {
        const upd = this.db.prepare("UPDATE runs SET iteration = ?, attempt = ?, updated_at = ? WHERE id = ? AND iteration = ? AND status = 'active'").run(iteration, attempt, now(), run.id, run.iteration);
        if (upd.changes === 0) throw new RigError('concurrent', { code: 'E_CONCURRENT' });
        this._recordPolicyDecision(run, phase, decision, results, attempt);
        switch (decision.action) {
          case 'advance':
            this._enterPhase(run.id, loop, run.phase_index + 1);
            this._syncCursorPhase(run.id, loop.phases[run.phase_index + 1].id);
            outcome = 'advanced';
            break;
          case 'goto': {
            const idx = loop.phases.findIndex((p) => p.id === decision.target);
            this._enterPhase(run.id, loop, idx);
            this._syncCursorPhase(run.id, decision.target);
            outcome = 'goto';
            break;
          }
          case 'complete':
            this._endRun(run, 'completed', decision.reason);
            outcome = 'completed';
            break;
          case 'retry':
            outcome = 'retry';
            break;
          case 'escalate':
            this._setRunStatus(run, 'escalated', decision.reason);
            outcome = 'escalated';
            break;
          case 'abort':
            this._endRun(run, 'failed', decision.reason);
            outcome = 'failed';
            break;
        }
      });
    } catch (e) {
      if (e.code === 'E_CONCURRENT') {
        return { outcome: 'concurrent', run: this.getRun(run.id), results, message: 'Another process advanced this run while its gates ran. Re-read status.' };
      }
      throw e;
    }
    this._writeGuards();
    const result = { outcome, from: phase.id, decision, results, run: this.getRun(run.id) };
    if (route && (outcome === 'completed' || outcome === 'failed') && this.orchestrator) result.routed = await this.route();
    return result;
  }

  _recordPolicyDecision(run, phase, decision, results, attempt) {
    const id = newId('d');
    const failing = results.filter((r) => !r.pass).map((r) => r.gate);
    const ev = this.event('decision.made', { id, source: 'policy', phase: phase.id, attempt, ...decision, failing }, run.id);
    this.db
      .prepare(
        `INSERT INTO decisions (id, run_id, phase, source, question, chosen, options, rationale, reversibility, confidence, status, rule, event_seq, created_at)
         VALUES (?, ?, ?, 'policy', ?, ?, ?, ?, 'two-way', 1, 'applied', ?, ?, ?)`,
      )
      .run(
        id,
        run.id,
        phase.id,
        `After gates on "${phase.id}" (attempt ${attempt})`,
        decision.target ? `${decision.action}:${decision.target}` : decision.action,
        JSON.stringify(['advance', 'complete', 'retry', 'goto', 'escalate', 'abort']),
        decision.reason + (failing.length ? ` Failing: ${failing.join(', ')}.` : ''),
        decision.rule,
        ev.seq,
        now(),
      );
  }

  // ============================================================ agent ops

  addEvidence({ kind, summary, data = null }, runId) {
    const run = this.requireActive(runId);
    if (!/^[a-z][a-z0-9-]*$/.test(kind || '')) throw new RigError(`Evidence kind "${kind}" is invalid.`, { hint: 'Use a lowercase-dashed kind such as "reproduction" or "benchmark".' });
    if (!summary || !String(summary).trim()) throw new RigError('Evidence needs a summary.', { hint: 'Say what you observed, e.g. "test/foo.test.js fails: expected 3, got 2".' });
    const payload = { kind, summary: truncate(summary, 4000), data: data == null ? null : truncate(typeof data === 'string' ? data : canonical(data), 64_000), phase: run.phase };
    return tx(this.db, () => {
      const ev = this.event('evidence.added', payload, run.id);
      const r = this.db
        .prepare('INSERT INTO evidence (run_id, phase, kind, summary, data, event_seq, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(run.id, run.phase, kind, payload.summary, payload.data, ev.seq, now());
      return { id: Number(r.lastInsertRowid), seq: ev.seq, phase: run.phase };
    });
  }

  outputsFor(runId) {
    const out = {};
    for (const o of this.db.prepare('SELECT key, value FROM outputs WHERE run_id = ? ORDER BY id').all(runId)) out[o.key] = JSON.parse(o.value);
    return out;
  }

  /** Record a deterministic output of the current phase. Value must satisfy the phase's declared spec. */
  setOutput(key, value, runId) {
    const run = this.requireActive(runId);
    const loop = this.loop(run.loop);
    const phase = loop.phases[run.phase_index];
    const spec = phase.outputs[key];
    if (!spec) {
      const declared = Object.keys(phase.outputs);
      throw new RigError(`Phase "${phase.id}" does not declare an output "${key}".`, {
        hint: declared.length ? `Declared outputs: ${declared.join(', ')}.` : 'This phase declares no outputs; add them to the loop definition (phase.outputs) first.',
      });
    }
    if (typeof value === 'string' && spec.type !== 'string') value = parseJsonSafe(value, value);
    const err = checkOutput(spec, value);
    if (err) throw new RigError(`Output "${key}" ${err}.`, { code: 'E_OUTPUT_INVALID' });
    return tx(this.db, () => {
      const ev = this.event('output.set', { key, value, phase: phase.id, loop: loop.name }, run.id);
      this.db.prepare('INSERT INTO outputs (run_id, loop, phase, key, value, event_seq, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(run.id, loop.name, phase.id, key, canonical(value), ev.seq, now());
      return { key, value, seq: ev.seq };
    });
  }

  pendingDecisions(runId) {
    return this.db.prepare("SELECT * FROM decisions WHERE run_id = ? AND status = 'pending-approval' ORDER BY event_seq").all(runId);
  }

  /** Record a decision an agent made. Two-way + confident → applied autonomously; otherwise waits for a human. */
  recordDecision({ question, chosen, options = [], rationale = '', reversibility = 'two-way', confidence = 1 }, runId) {
    if (!question || !chosen) throw new RigError('A decision needs a question and the chosen option.', { hint: 'e.g. question "Which retry strategy?", chosen "exponential backoff".' });
    if (!['two-way', 'one-way'].includes(reversibility)) throw new RigError(`reversibility must be "two-way" or "one-way", got "${reversibility}".`);
    confidence = Number(confidence);
    if (!(confidence >= 0 && confidence <= 1)) throw new RigError('confidence must be a number from 0 to 1.');
    const run = runId ? this.getRun(runId) : this.currentRun();
    const live = run && LIVE.includes(run.status) ? run : null;
    const cls = classifyDecision({ reversibility, confidence }, this.config.policy);
    const id = newId('d');
    tx(this.db, () => {
      const ev = this.event('decision.recorded', { id, source: 'agent', question, chosen, options, rationale, reversibility, confidence, ...cls }, live?.id ?? null);
      this.db
        .prepare(
          `INSERT INTO decisions (id, run_id, phase, source, question, chosen, options, rationale, reversibility, confidence, status, rule, event_seq, created_at)
           VALUES (?, ?, ?, 'agent', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, live?.id ?? null, live?.phase ?? null, question, chosen, JSON.stringify(options), rationale, reversibility, confidence, cls.status, cls.rule, ev.seq, now());
      if (cls.status === 'applied') this._decisionMemory({ question, chosen, rationale }, live);
    });
    return {
      id,
      ...cls,
      message:
        cls.status === 'applied'
          ? `Decision ${id} applied autonomously (${cls.rule}). Proceed.`
          : `Decision ${id} needs human approval (${cls.rule}). Continue with work that does not depend on it, or end your turn; the loop will not complete until a human runs \`looprig approve ${id}\`.`,
    };
  }

  _decisionMemory({ question, chosen, rationale }, run) {
    writeMemory(this.db, {
      content: `${question} → ${chosen}${rationale ? ` (${rationale})` : ''}`,
      kind: 'decision',
      scope: run ? `loop:${run.loop}` : 'repo',
      sourceRun: run?.id ?? null,
      actor: this.actor,
    });
  }

  assertHuman(action) {
    const hit = AGENT_ENV.find((k) => process.env[k]);
    if (hit && process.env.LOOPRIG_ALLOW_AGENT_APPROVAL !== '1') {
      throw new RigError(`Refusing to ${action} from inside an agent process (${hit} is set).`, {
        code: 'E_HUMAN_ONLY',
        hint: 'Approvals come from a human terminal. (This is a guardrail, not a security boundary — see docs/ARCHITECTURE.md.)',
      });
    }
  }

  /**
   * A human says "go ahead". Resolves, in order: a named decision; an escalated run
   * (approving its pending decisions and resetting attempts); a phase approval gate.
   */
  approve({ target = null, note = null, by = 'human' } = {}) {
    this.assertHuman('approve');
    if (target && target.startsWith('d_')) {
      const d = this.db.prepare('SELECT * FROM decisions WHERE id = ?').get(target);
      if (!d) throw new RigError(`No decision "${target}".`);
      if (d.status !== 'pending-approval') throw new RigError(`Decision ${target} is ${d.status}, not pending.`);
      tx(this.db, () => this._resolveDecision(d, 'approved', note, by));
      return { approved: [target] };
    }
    const run = this.resolveRun(target);
    const approved = [];
    tx(this.db, () => {
      for (const d of this.pendingDecisions(run.id)) {
        this._resolveDecision(d, 'approved', note, by);
        approved.push(d.id);
      }
      const ev = this.event('approval.granted', { phase: run.phase, note, by, resumed: run.status === 'escalated' }, run.id);
      this.db.prepare('INSERT INTO approvals (run_id, phase, target, note, by, event_seq, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(run.id, run.phase, target, note, by, ev.seq, now());
      if (run.status === 'escalated') {
        this.db.prepare("UPDATE runs SET status = 'active', attempt = 0, reason = ?, updated_at = ? WHERE id = ?").run(note || 'Approved to continue.', now(), run.id);
        this.event('run.active', { reason: note || 'Approved to continue.' }, run.id);
      }
    });
    this._writeGuards();
    return { approved, run: this.getRun(run.id) };
  }

  reject({ target = null, note = null, by = 'human' } = {}) {
    this.assertHuman('reject');
    if (target && target.startsWith('d_')) {
      const d = this.db.prepare('SELECT * FROM decisions WHERE id = ?').get(target);
      if (!d || d.status !== 'pending-approval') throw new RigError(`Decision ${target} is not pending.`);
      tx(this.db, () => this._resolveDecision(d, 'rejected', note, by));
      return { rejected: [target] };
    }
    return { aborted: this.abort(target, note || 'Rejected by a human.') };
  }

  _resolveDecision(d, status, note, by) {
    this.db.prepare('UPDATE decisions SET status = ?, note = ?, resolved_by = ?, resolved_at = ? WHERE id = ?').run(status, note, by, now(), d.id);
    this.event(`decision.${status}`, { id: d.id, note, by }, d.run_id);
    if (status === 'approved') this._decisionMemory(d, d.run_id ? this.getRun(d.run_id) : null);
  }

  // =============================================================== memory

  writeMemory(opts) {
    const run = this.currentRun();
    return writeMemory(this.db, { ...opts, sourceRun: run && LIVE.includes(run.status) ? run.id : null, actor: this.actor });
  }

  recall(opts) {
    return recallMemories(this.db, opts);
  }

  contextMemories(run) {
    const limit = this.config.context.memories;
    const scopes = run ? ['repo', `loop:${run.loop}`] : ['repo'];
    const phase = run ? this.loops.get(run.loop)?.phases[run.phase_index] : null;
    const query = [run?.goal, phase?.instructions].filter(Boolean).join(' ');
    const seen = new Set();
    const out = [];
    for (const m of [...(query ? this.recall({ query, scopes, limit }) : []), ...this.recall({ scopes, limit })]) {
      if (seen.has(m.id) || out.length >= limit) continue;
      seen.add(m.id);
      out.push(m);
    }
    return out;
  }

  // ============================================================ artifacts

  artifactData(run) {
    if (!run) return { run: null, loop: null, phases: [], decisions: [], evidence: [], outputs: {}, artifacts: [] };
    const loop = this.loops.get(run.loop);
    const latestResults = (phaseId) =>
      this.db
        .prepare('SELECT gate, pass, message FROM gate_results WHERE run_id = ? AND phase = ? AND event_seq = (SELECT MAX(event_seq) FROM gate_results WHERE run_id = ? AND phase = ?) ORDER BY id')
        .all(run.id, phaseId, run.id, phaseId)
        .map((g) => ({ gate: g.gate, pass: Boolean(g.pass), message: String(g.message).split('\n')[0] }));
    return {
      run: { id: run.id, loop: run.loop, goal: run.goal, status: run.status, phase: run.phase, iteration: run.iteration, harness: run.harness, startedAt: run.started_at, endedAt: run.ended_at },
      loop: loop ? { name: loop.name, version: loop.version, description: loop.description, hash: loop.hash } : { name: run.loop },
      phases: (loop?.phases || []).map((p, i) => ({
        id: p.id,
        title: p.title,
        index: i,
        number: i + 1,
        state: i < run.phase_index || run.status === 'completed' ? 'passed' : i === run.phase_index ? 'current' : 'pending',
        gates: latestResults(p.id),
      })),
      decisions: this.db
        .prepare('SELECT id, source, phase, question, chosen, rationale, reversibility, confidence, status, rule FROM decisions WHERE run_id = ? ORDER BY event_seq')
        .all(run.id)
        .map((d) => ({ ...d })),
      evidence: this.db
        .prepare('SELECT id, phase, kind, summary FROM evidence WHERE run_id = ? ORDER BY id')
        .all(run.id)
        .map((e) => ({ ...e })),
      outputs: this.outputsFor(run.id),
      artifacts: this.db
        .prepare('SELECT name, path, sha256 FROM artifacts WHERE run_id = ? ORDER BY id')
        .all(run.id)
        .map((a) => ({ ...a })),
    };
  }

  /** Render an artifact from ledger data. Skips the write when template, data and file are unchanged. */
  renderArtifact(name, { runId = null } = {}) {
    const run = runId ? this.getRun(runId) : this.currentRun();
    const tpl = loadArtifactTemplate(this.project, name);
    const data = this.artifactData(run);
    const out = renderArtifact(this.root, tpl, data);
    const prev = this.db.prepare('SELECT * FROM artifacts WHERE run_id IS ? AND name = ? ORDER BY id DESC LIMIT 1').get(run?.id ?? null, name);
    if (prev && prev.sha256 === out.sha256 && prev.path === out.path && sha256(readText(out.abs) ?? '') === out.sha256) {
      return { name, path: out.path, sha256: out.sha256, unchanged: true };
    }
    writeText(out.abs, out.content);
    tx(this.db, () => {
      const ev = this.event('artifact.rendered', { name, path: out.path, sha256: out.sha256, templateSha: tpl.templateSha, dataSha: out.dataSha, data }, run?.id ?? null);
      this.db
        .prepare('INSERT INTO artifacts (run_id, name, path, sha256, template_sha256, data_sha256, event_seq, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(run?.id ?? null, name, out.path, out.sha256, tpl.templateSha, out.dataSha, ev.seq, now());
    });
    return { name, path: out.path, sha256: out.sha256, unchanged: false };
  }

  /** For every artifact path: is the file unedited, and does re-rendering the stored snapshot reproduce it byte for byte? */
  verifyArtifacts() {
    const rows = this.db
      .prepare('SELECT a.*, e.payload FROM artifacts a JOIN events e ON e.seq = a.event_seq WHERE a.id IN (SELECT MAX(id) FROM artifacts GROUP BY path) ORDER BY a.path')
      .all();
    return rows.map((r) => {
      const disk = readText(path.join(this.root, r.path));
      const onDisk = disk === null ? 'missing' : sha256(disk) === r.sha256 ? 'match' : 'modified';
      let reproducible = null;
      let templateChanged = false;
      try {
        const tpl = loadArtifactTemplate(this.project, r.name);
        templateChanged = tpl.templateSha !== r.template_sha256;
        if (!templateChanged) reproducible = renderArtifact(this.root, tpl, JSON.parse(r.payload).data).sha256 === r.sha256;
      } catch {
        reproducible = false;
      }
      return { name: r.name, path: r.path, runId: r.run_id, onDisk, reproducible, templateChanged, ok: onDisk === 'match' && reproducible !== false };
    });
  }

  // ========================================================= orchestrator

  facts(cursor = this.cursor()) {
    const runs = this.db.prepare('SELECT id, loop, status FROM runs WHERE cursor_id = ? AND cursor_epoch = ? ORDER BY started_at, rowid').all(cursor.id, cursor.epoch);
    const outputs = {};
    const artifacts = {};
    for (const r of runs) {
      for (const o of this.db.prepare('SELECT key, value FROM outputs WHERE run_id = ? ORDER BY id').all(r.id)) {
        const v = JSON.parse(o.value);
        outputs[`${r.loop}.${o.key}`] = v;
        outputs[o.key] = v;
      }
      for (const a of this.db.prepare('SELECT * FROM artifacts WHERE id IN (SELECT MAX(id) FROM artifacts WHERE run_id = ? GROUP BY name)').all(r.id)) {
        const disk = readText(path.join(this.root, a.path));
        artifacts[a.name] = { path: a.path, sha: a.sha256, valid: disk !== null && sha256(disk) === a.sha256 };
      }
    }
    const root = this.root;
    return {
      runs: runs.map((r) => ({ id: r.id, loop: r.loop, status: r.status })),
      outputs,
      artifacts,
      files: (g) => matchFiles(root, g),
      worktree: gitFingerprint(root),
      gateCtx: {
        root,
        phase: { id: '$route', outputs: {} },
        exec: (cmd, opts) => execCommand(root, cmd, opts),
        files: (g) => matchFiles(root, g),
        outputs: () => outputs,
      },
    };
  }

  /**
   * Route: the orchestrator's one job. If no run is live, evaluate routes against the
   * facts and move the cursor — to a new run, to done, or to halted. Deterministic:
   * the same facts select the same route. `dryRun` explains without moving.
   */
  async route({ cursorId = 'main', dryRun = false } = {}) {
    if (!this.orchestrator) {
      return { action: 'none', reason: 'No orchestrator is defined. Add .looprig/orchestrator.mjs, or start loops directly with `looprig start <loop>`.' };
    }
    const cursor = this.cursor(cursorId);
    if (['done', 'halted'].includes(cursor.status)) {
      return { action: cursor.status, reason: cursor.reason, cursor, hint: '`looprig cursor reset` starts a new epoch.' };
    }
    const live = cursor.run_id ? this.db.prepare('SELECT * FROM runs WHERE id = ?').get(cursor.run_id) : null;
    if (live && LIVE.includes(live.status)) {
      return { action: 'stay', run: live, cursor, reason: `Run ${live.id} (${live.loop}) is ${live.status}; the orchestrator routes only between runs.` };
    }
    const facts = this.facts(cursor);
    const { route, traces } = await selectRoute(this.orchestrator, facts);
    const fingerprint = stateFingerprint(facts);
    const maxHops = this.orchestrator.maxHops ?? this.config.orchestrator.maxHops;
    let to = route ? route.to : HALT;
    let reason = route ? route.reason || `route "${route.id}" matched` : 'No route matched the current state.';
    if (route && to !== DONE && to !== HALT) {
      if (cursor.hops >= maxHops) {
        to = HALT;
        reason = `Hop budget exhausted (${cursor.hops}/${maxHops}) before route "${route.id}".`;
      } else if (this._seenRoute(cursor, route.id, fingerprint)) {
        to = HALT;
        reason = `No progress: route "${route.id}" was already taken from this exact state (fingerprint ${fingerprint}). Halting instead of looping.`;
      }
    }
    const decision = { action: to === DONE ? 'done' : to === HALT ? 'halt' : 'start', to, route: route?.id ?? null, reason, fingerprint, traces };
    if (dryRun) return { ...decision, dryRun: true, cursor };
    if (decision.action === 'start') {
      const goal = route.goal ? renderTemplate(route.goal, { goal: cursor.goal, outputs: facts.outputs }).trim() : cursor.goal;
      const run = this.startRun(to, { goal, via: 'route', cursorId, expectVersion: cursor.version, routeInfo: { route: route.id, reason, fingerprint, traces } });
      return { ...decision, run, cursor: this.cursor(cursorId) };
    }
    tx(this.db, () =>
      this._moveCursor(cursorId, cursor.version, { status: to === DONE ? 'done' : 'halted', reason, route: route?.id ?? null }, { via: 'route', route: route?.id ?? null, reason, fingerprint, traces }),
    );
    return { ...decision, cursor: this.cursor(cursorId) };
  }

  _seenRoute(cursor, routeId, fingerprint) {
    return Boolean(
      this.db
        .prepare(
          `SELECT 1 FROM events WHERE kind = 'cursor.moved'
             AND json_extract(payload, '$.cursor') = ? AND json_extract(payload, '$.epoch') = ?
             AND json_extract(payload, '$.via') = 'route' AND json_extract(payload, '$.route') = ?
             AND json_extract(payload, '$.fingerprint') = ? LIMIT 1`,
        )
        .get(cursor.id, cursor.epoch, routeId, fingerprint),
    );
  }

  // ================================================================ views

  status(cursorId = 'main') {
    const cursor = this.cursor(cursorId);
    const maxHops = this.orchestrator?.maxHops ?? this.config.orchestrator.maxHops;
    const base = {
      root: this.root,
      cursor: { id: cursor.id, epoch: cursor.epoch, status: cursor.status, loop: cursor.loop, runId: cursor.run_id, phase: cursor.phase, route: cursor.route, hops: cursor.hops, maxHops, reason: cursor.reason, goal: cursor.goal, version: cursor.version },
      orchestrator: this.orchestrator ? { routes: this.orchestrator.routes.map((r) => ({ id: r.id, to: r.to })), hash: this.orchestrator.hash } : null,
      loops: [...this.loops.keys()],
      run: null,
      next: '',
    };
    const run = cursor.run_id ? this.db.prepare('SELECT * FROM runs WHERE id = ?').get(cursor.run_id) : null;
    if (!run) {
      base.next = this.orchestrator
        ? 'No run yet. `looprig route` lets the orchestrator choose the first loop.'
        : `No run yet. Start one: \`looprig start <loop>\` (loops: ${base.loops.join(', ') || 'none — run looprig init'}).`;
      return base;
    }
    const loop = this.loops.get(run.loop);
    if (!loop) {
      return { ...base, run: publicRun(run), next: `Loop "${run.loop}" is no longer defined in .looprig/loops/. Restore it or \`looprig abort\`.` };
    }
    const phase = loop.phases[run.phase_index];
    const lastResults = this.db
      .prepare('SELECT gate, pass, message FROM gate_results WHERE run_id = ? AND phase = ? AND event_seq = (SELECT MAX(event_seq) FROM gate_results WHERE run_id = ? AND phase = ? AND event_seq > ?) ORDER BY id')
      .all(run.id, phase.id, run.id, phase.id, this._phaseEntry(run.id, phase.id).seq)
      .map((g) => ({ gate: g.gate, pass: Boolean(g.pass), message: g.message }));
    const onFail = { retry: this.config.policy.retry, ...(phase.onFail || {}) };
    const st = {
      ...base,
      run: publicRun(run),
      loop: { name: loop.name, version: loop.version, description: loop.description, hash: loop.hash, changed: loop.hash !== run.loop_hash },
      phase,
      phaseIndex: run.phase_index,
      phaseCount: loop.phases.length,
      maxAttempts: onFail.retry + 1,
      maxIterations: loop.budget.maxIterations ?? this.config.policy.maxIterations,
      lastResults,
      outputs: this.outputsFor(run.id),
      pendingDecisions: this.pendingDecisions(run.id).map((d) => ({ id: d.id, question: d.question, chosen: d.chosen, rule: d.rule })),
    };
    st.next = {
      active: `Work on phase "${phase.id}". When it is done, end your turn (the Stop hook evaluates the gates) or run \`looprig advance\`.`,
      escalated: `Escalated: ${run.reason}. A human decides: \`looprig approve\` to continue, \`looprig abort\` to stop.`,
      paused: 'Paused. `looprig resume` to continue.',
      completed: this.orchestrator ? (cursor.status === 'done' ? 'Done — the orchestrator reached $done.' : 'Run completed. `looprig route` lets the orchestrator choose what comes next.') : 'Run completed.',
      failed: this.orchestrator ? `Run failed: ${run.reason}. \`looprig route\` lets the orchestrator decide what happens next.` : `Run failed: ${run.reason}.`,
      aborted: `Run aborted: ${run.reason}.`,
    }[run.status];
    if (cursor.status === 'halted') st.next = `Cursor halted: ${cursor.reason} \`looprig cursor reset\` to start over.`;
    return st;
  }

  statusText() {
    return renderStatus(this.status());
  }

  prompt(mode = 'session') {
    const st = this.status();
    const run = this.currentRun();
    return renderPrompt(st, this.contextMemories(run && LIVE.includes(run.status) ? run : null), { mode, maxChars: this.config.context.maxChars });
  }

  // =========================================================== leases etc.

  acquireLease(runId, owner, ttlMs = 30 * 60_000) {
    return tx(this.db, () => {
      const run = this.getRun(runId);
      const nowIso = new Date().toISOString();
      if (run.lease_owner && run.lease_owner !== owner && run.lease_expires > nowIso) {
        throw new RigError(`Run ${runId} is being driven by ${run.lease_owner} until ${run.lease_expires}.`, { code: 'E_LEASED', hint: 'Wait for it, or stop that driver. A crashed driver’s lease expires on its own.' });
      }
      const expires = new Date(Date.now() + ttlMs).toISOString();
      this.db.prepare('UPDATE runs SET lease_owner = ?, lease_expires = ? WHERE id = ?').run(owner, expires, runId);
      if (run.lease_owner !== owner) this.event('lease.acquired', { owner, expires, reclaimed: run.lease_owner || null }, runId);
      return expires;
    });
  }

  releaseLease(runId, owner) {
    tx(this.db, () => {
      const r = this.db.prepare('UPDATE runs SET lease_owner = NULL, lease_expires = NULL WHERE id = ? AND lease_owner = ?').run(runId, owner);
      if (r.changes) this.event('lease.released', { owner }, runId);
    });
  }

  recordIteration(runId, info) {
    tx(this.db, () => this.event('iteration.ended', info, runId));
  }

  verifyLedger() {
    return verifyChain(this.db);
  }

  queryLedger(opts) {
    return queryEvents(this.db, opts);
  }

  /** Path guards for the per-tool-call hook: a tiny JSON file, so that hook never opens SQLite. */
  _writeGuards() {
    const run = this.currentRun();
    const phase = run && run.status === 'active' ? this.loops.get(run.loop)?.phases[run.phase_index] : null;
    try {
      if (phase?.protect.length) writeText(this.paths.guards, `${JSON.stringify({ runId: run.id, loop: run.loop, phase: phase.id, protect: phase.protect }, null, 2)}\n`);
      else fs.rmSync(this.paths.guards, { force: true });
    } catch {}
  }
}

export function publicRun(r) {
  return {
    id: r.id,
    loop: r.loop,
    goal: r.goal,
    status: r.status,
    phase: r.phase,
    phaseIndex: r.phase_index,
    attempt: r.attempt,
    iteration: r.iteration,
    harness: r.harness,
    reason: r.reason,
    startedAt: r.started_at,
    endedAt: r.ended_at,
  };
}
