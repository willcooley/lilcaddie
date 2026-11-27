// Text views over engine state: CLI status, injected session context, driver
// prompts, and Stop-hook continuation reasons. Pure functions of their inputs,
// so the same state always produces the same prompt.
import { truncate } from './util.js';

export function gateLabel(g) {
  const subject = g.run || g.path || g.kind || g.key || g.name || g.module || (g.paths ? g.paths.join(', ') : '');
  return subject ? `${g.type}: ${subject}` : g.type;
}

export function renderStatus(st) {
  const lines = [];
  const c = st.cursor;
  lines.push(`cursor ${c.id}  epoch ${c.epoch}  ${c.status}${c.loop ? `  → ${c.loop}${c.phase ? `/${c.phase}` : ''}` : ''}  hops ${c.hops}/${c.maxHops}  v${c.version}`);
  if (c.reason) lines.push(`  ${c.reason}`);
  if (!st.run) {
    lines.push('', st.next);
    return lines.join('\n');
  }
  const r = st.run;
  lines.push('', `run ${r.id}  ${r.loop}@${st.loop.version}  ${r.status}`);
  if (r.goal) lines.push(`goal: ${r.goal}`);
  if (r.reason && r.status !== 'active') lines.push(`reason: ${r.reason}`);
  lines.push(`phase ${st.phaseIndex + 1}/${st.phaseCount} "${st.phase.id}"  attempt ${r.attempt}/${st.maxAttempts}  iteration ${r.iteration}/${st.maxIterations}`);
  lines.push('', 'gates:');
  const byGate = new Map(st.lastResults.map((x) => [x.gate, x]));
  for (const g of st.phase.gates) {
    const res = byGate.get(g.id);
    lines.push(`  [${res ? (res.pass ? 'x' : '!') : ' '}] ${gateLabel(g)}${res && !res.pass ? `  — ${firstLine(res.message)}` : ''}`);
  }
  if (Object.keys(st.outputs).length) lines.push('', `outputs: ${Object.entries(st.outputs).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join('  ')}`);
  if (st.pendingDecisions.length) {
    lines.push('', 'awaiting approval:');
    for (const d of st.pendingDecisions) lines.push(`  ${d.id}  ${d.question} → ${d.chosen}  (${d.rule})`);
  }
  lines.push('', st.next);
  return lines.join('\n');
}

/**
 * The context block injected into an agent: at session start, as a driver
 * prompt, or as the reason a Stop hook sends the agent back to work.
 */
export function renderPrompt(st, memories, { mode = 'session', maxChars = 6000 } = {}) {
  const out = [];
  if (!st.run || !['active', 'escalated', 'paused'].includes(st.run.status)) {
    if (!memories.length) return '';
    out.push('# looprig — repository memory', '', ...memories.map(memLine), '', 'No loop is active. Start one with `looprig start <loop>` or let the orchestrator route with `looprig route`.');
    return truncate(out.join('\n'), maxChars);
  }
  const r = st.run;
  const p = st.phase;
  if (mode === 'driver') {
    out.push(
      `You are one iteration of an autonomous looprig run. Work only on the current phase below, then end your turn; looprig evaluates the exit gates and decides what happens next. You are non-interactive: do not ask questions. If you hit a decision only a human can make, record it (\`looprig decide ... --reversibility one-way\`) and stop.`,
      '',
    );
  }
  out.push(`# looprig — ${r.loop} · phase ${st.phaseIndex + 1}/${st.phaseCount}: ${p.title}`);
  if (st.loop.description) out.push(st.loop.description);
  out.push('');
  if (r.goal) out.push(`**Goal:** ${r.goal}`, '');
  out.push(`Run \`${r.id}\` · attempt ${r.attempt + 1}/${st.maxAttempts} · iteration ${r.iteration}/${st.maxIterations}${r.status !== 'active' ? ` · **${r.status.toUpperCase()}**: ${r.reason || ''}` : ''}`, '');
  if (p.instructions) out.push('## Do this now', '', p.instructions, '');
  if (p.skill) out.push(`Use the \`${p.skill}\` skill for this phase.`, '');
  const failures = st.lastResults.filter((x) => !x.pass);
  if (failures.length && (mode !== 'session' || r.attempt > 0)) {
    out.push('## Why you are not done yet', '');
    for (const f of failures) out.push(`- **${f.gate}** — ${f.message}`, '');
  }
  out.push('## Exit gates (all must pass)', '');
  const byGate = new Map(st.lastResults.map((x) => [x.gate, x]));
  for (const g of p.gates) {
    const res = byGate.get(g.id);
    out.push(`- [${res?.pass ? 'x' : ' '}] ${gateLabel(g)}`);
  }
  out.push('');
  const outputs = Object.entries(p.outputs);
  if (outputs.length) {
    out.push('## Outputs to record (the orchestrator routes on these)', '');
    for (const [k, spec] of outputs) {
      const v = st.outputs[k];
      out.push(`- \`${k}\`${spec.enum ? ` ∈ {${spec.enum.join(', ')}}` : ` (${spec.type})`}${v !== undefined ? ` — currently ${JSON.stringify(v)}` : ''}${spec.description ? `: ${spec.description}` : ''}`);
    }
    out.push('');
  }
  if (p.protect.length) out.push(`**Do not modify:** ${p.protect.join(', ')} (protected in this phase; changes fail the gate).`, '');
  if (memories.length) out.push('## Memory (from earlier sessions)', '', ...memories.map(memLine), '');
  out.push(
    '## Recording',
    '',
    'Use the looprig MCP tools, or the CLI if MCP is unavailable:',
    '- evidence: `looprig evidence add <kind> "<summary>"` (evidence_add)',
    '- outputs: `looprig output set <key> <value>` (output_set)',
    '- decisions: `looprig decide "<question>" --chosen <x> --rationale "<why>" --reversibility two-way|one-way --confidence 0.8` (decision_record)',
    '- lessons for future sessions: `looprig memory add "<lesson>" --kind learning` (memory_write)',
  );
  if (st.pendingDecisions.length) out.push('', `Waiting on human approval: ${st.pendingDecisions.map((d) => `${d.id} (${d.question})`).join('; ')}.`);
  return truncate(out.join('\n'), maxChars);
}

/** Short reason a Stop hook returns to keep the agent working. */
export function renderContinuation(adv, st, memories, maxChars) {
  const head =
    adv.outcome === 'advanced'
      ? `looprig: phase "${adv.from}" passed its gates. Continue with the next phase.`
      : adv.outcome === 'started'
        ? `looprig: the orchestrator routed to loop "${st.run.loop}" (${adv.reason}). Continue with it.`
        : `looprig: you are not done — ${adv.decision?.reason || 'exit gates failed'}`;
  return truncate(`${head}\n\n${renderPrompt(st, memories, { mode: 'continue', maxChars })}`, maxChars);
}

function memLine(m) {
  return `- (${m.kind}${m.scope !== 'repo' ? `, ${m.scope}` : ''}) ${m.content}`;
}

function firstLine(s) {
  return String(s).split('\n')[0].slice(0, 140);
}
