// MCP server over stdio (newline-delimited JSON-RPC 2.0). Dependency-free.
//
// Every harness looprig targets speaks MCP, so this is the universal interface:
// the agent reads and writes loop state, memory and evidence through these tools,
// and the state lives in SQLite, not in the harness. Tool definitions are static,
// workflow-shaped (not CRUD), and their errors are written as prompts.
import fs from 'node:fs';
import readline from 'node:readline';
import { renderStatus } from './context.js';
import { Rig } from './engine.js';
import { MEMORY_KINDS } from './memory.js';
import { truncate } from './util.js';

export const SUPPORTED_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const obj = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const str = (description, extra = {}) => ({ type: 'string', description, ...extra });

export const TOOLS = [
  {
    name: 'loop_status',
    description:
      'Where the work stands, held outside this harness: the cursor (current loop, run, phase), what to do in this phase, its exit gates and their last results, outputs to record, pending human approvals, and relevant memory. Call this first in every session and after any context reset.',
    inputSchema: obj(),
    annotations: { readOnlyHint: true },
  },
  {
    name: 'loop_route',
    description:
      'Ask the orchestrator to move the cursor to the next sequence. Routing is deterministic: it reads only recorded outputs, artifacts, run outcomes and gates. Only works between runs. Use dry_run to see which route would match and why.',
    inputSchema: obj({ dry_run: { type: 'boolean', description: 'Explain the routing decision without moving the cursor.' } }),
  },
  {
    name: 'loop_start',
    description: 'Start a specific loop and point the cursor at it. Fails while another run is live. Prefer loop_route unless the user named the loop.',
    inputSchema: obj({ loop: str('Loop name, e.g. "bugfix".'), goal: str('One-sentence goal for this run.') }, ['loop']),
  },
  {
    name: 'gate_check',
    description: 'Evaluate the current phase exit gates now, without changing state. Every failing gate says what to do next.',
    inputSchema: obj(),
  },
  {
    name: 'loop_advance',
    description:
      'Evaluate the exit gates and apply the loop policy: advance to the next phase, retry, or escalate to a human. Ending your turn does the same when the Stop hook is installed; call this explicitly in harnesses without hooks.',
    inputSchema: obj(),
  },
  {
    name: 'evidence_add',
    description: 'Record evidence for the current phase (a failing test run, a benchmark, a log excerpt). Evidence gates check for it; include the actual output, not a paraphrase.',
    inputSchema: obj({ kind: str('Lowercase-dashed kind the phase gate expects, e.g. "reproduction".'), summary: str('What you observed, in one or two sentences.'), data: str('Raw output (bounded to 64 KB).') }, ['kind', 'summary']),
  },
  {
    name: 'output_set',
    description: 'Set a declared output of the current phase. Outputs are validated against the loop definition and are what the orchestrator routes on.',
    inputSchema: obj({ key: str('Output key declared by the phase.'), value: { description: 'Value (string, number or boolean) satisfying the declared spec.' } }, ['key', 'value']),
  },
  {
    name: 'decision_record',
    description:
      'Record a decision you made, with rationale. Two-way-door decisions at adequate confidence apply autonomously; one-way-door (irreversible) or low-confidence decisions wait for human approval and block the loop from completing.',
    inputSchema: obj(
      {
        question: str('What was being decided.'),
        chosen: str('The option chosen.'),
        options: { type: 'array', items: { type: 'string' }, description: 'Options considered.' },
        rationale: str('Why, in one or two sentences.'),
        reversibility: str('two-way (cheap to undo) or one-way (expensive or impossible to undo).', { enum: ['two-way', 'one-way'] }),
        confidence: { type: 'number', minimum: 0, maximum: 1, description: '0..1' },
      },
      ['question', 'chosen', 'rationale', 'reversibility'],
    ),
  },
  {
    name: 'memory_write',
    description: 'Persist a lesson for future sessions in any harness: a fact about this repo, a correction you received, a gotcha. With a key, supersedes the previous memory with the same scope and key.',
    inputSchema: obj(
      {
        content: str('One self-contained sentence a future session can act on.'),
        kind: str('Kind of memory.', { enum: MEMORY_KINDS }),
        scope: str('"repo", "loop:<name>" or "path:<glob>". Default repo.'),
        key: str('Stable key to supersede later, e.g. "test-command".'),
        tags: { type: 'array', items: { type: 'string' } },
      },
      ['content'],
    ),
  },
  {
    name: 'memory_recall',
    description: 'Search what earlier sessions learned (full-text, ranked). Use before changing unfamiliar code.',
    inputSchema: obj({ query: str('Words to search for.'), scope: str('Restrict to one scope.'), kind: str('Restrict to one kind.', { enum: MEMORY_KINDS }), limit: { type: 'integer', minimum: 1, maximum: 50 } }),
    annotations: { readOnlyHint: true },
  },
  {
    name: 'artifact_render',
    description: 'Render a deterministic artifact (report, ADR, postmortem) from recorded ledger data. Same data, same bytes. Do not hand-edit rendered artifacts; re-render instead.',
    inputSchema: obj({ name: str('Template name in .looprig/artifacts/.') }, ['name']),
  },
  {
    name: 'ledger_query',
    description: 'Query the append-only ledger: what happened in earlier runs, decisions, gate results. Answers "what happened last time we touched X?". Page forward with after = the returned next.',
    inputSchema: obj({ run_id: str('Filter to one run.'), kind: str('Event kind, e.g. "decision.made" or "gates.*".'), text: str('Substring to match in payloads.'), after: { type: 'integer' }, limit: { type: 'integer', minimum: 1, maximum: 200 } }),
    annotations: { readOnlyHint: true },
  },
];

const INSTRUCTIONS =
  'looprig holds this repository’s loop state, gates and memory outside the agent harness. Call loop_status first. Do the current phase; record evidence and outputs as you go; end your turn (or call loop_advance) when the phase is done — looprig decides what happens next.';

export async function serveMcp({ cwd = process.cwd(), input = process.stdin, output = process.stdout } = {}) {
  let client = 'mcp';
  const send = (msg) => output.write(`${JSON.stringify(msg)}\n`);
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      continue;
    }
    for (const m of Array.isArray(msg) ? msg : [msg]) {
      const reply = await dispatch(m, { cwd, setClient: (c) => (client = c), client: () => client });
      if (reply && m.id !== undefined && m.id !== null) send({ jsonrpc: '2.0', id: m.id, ...reply });
    }
  }
}

async function dispatch(m, ctx) {
  switch (m.method) {
    case 'initialize': {
      const requested = m.params?.protocolVersion;
      ctx.setClient(`mcp:${m.params?.clientInfo?.name || 'client'}`);
      return {
        result: {
          protocolVersion: SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'looprig', version: VERSION },
          instructions: INSTRUCTIONS,
        },
      };
    }
    case 'ping':
      return { result: {} };
    case 'tools/list':
      return { result: { tools: TOOLS } };
    case 'tools/call':
      return { result: await callTool(m.params?.name, m.params?.arguments || {}, ctx) };
    case 'resources/list':
      return { result: { resources: [] } };
    case 'resources/templates/list':
      return { result: { resourceTemplates: [] } };
    case 'prompts/list':
      return { result: { prompts: [] } };
    default:
      if (m.method?.startsWith('notifications/')) return null;
      return { error: { code: -32601, message: `Method not found: ${m.method}` } };
  }
}

export async function callTool(name, args, ctx) {
  let rig;
  try {
    rig = await Rig.open(ctx.cwd, { actor: ctx.client() });
    const { text, data } = await runTool(rig, name, args);
    return { content: [{ type: 'text', text: truncate(text, 24_000) }], structuredContent: data ?? undefined };
  } catch (e) {
    return { isError: true, content: [{ type: 'text', text: e.message }] };
  } finally {
    rig?.close();
  }
}

async function runTool(rig, name, a) {
  switch (name) {
    case 'loop_status': {
      const st = rig.status();
      return { text: rig.prompt('session') || renderStatus(st), data: { cursor: st.cursor, run: st.run, next: st.next } };
    }
    case 'loop_route': {
      const r = await rig.route({ dryRun: Boolean(a.dry_run) });
      const lines = [`orchestrator: ${r.action}${r.to ? ` → ${r.to}` : ''} — ${r.reason}`];
      for (const t of r.traces || []) lines.push(`  ${t.matched ? '✓' : '·'} ${t.route} → ${t.to}: ${t.why}`);
      if (r.action === 'start' && !r.dryRun) lines.push('', rig.prompt('session'));
      return { text: lines.join('\n'), data: { action: r.action, to: r.to ?? null, route: r.route ?? null, reason: r.reason, run: r.run?.id ?? null } };
    }
    case 'loop_start': {
      const run = rig.startRun(a.loop, { goal: a.goal ?? null, harness: rig.actor });
      return { text: `Started ${run.id} (${run.loop}).\n\n${rig.prompt('session')}`, data: { run: run.id } };
    }
    case 'gate_check': {
      const { results } = await rig.checkGates();
      const pass = results.every((r) => r.pass);
      return {
        text: `${pass ? 'All gates pass.' : 'Not done yet:'}\n${results.map((r) => `${r.pass ? '✓' : '✗'} ${r.gate}${r.pass ? '' : ` — ${r.message}`}`).join('\n')}`,
        data: { pass, results: results.map(({ gate, pass: p, message }) => ({ gate, pass: p, message })) },
      };
    }
    case 'loop_advance': {
      const adv = await rig.advance(undefined, { route: true });
      const tail = adv.routed ? `\norchestrator: ${adv.routed.action}${adv.routed.to ? ` → ${adv.routed.to}` : ''} (${adv.routed.reason})` : '';
      return { text: `${adv.outcome}: ${adv.decision?.reason || adv.message || ''}${tail}\n\n${rig.prompt('continue') || rig.statusText()}`, data: { outcome: adv.outcome, run: adv.run?.id } };
    }
    case 'evidence_add': {
      const r = rig.addEvidence({ kind: a.kind, summary: a.summary, data: a.data ?? null });
      return { text: `Recorded ${a.kind} evidence #${r.id} in phase "${r.phase}".`, data: r };
    }
    case 'output_set': {
      const r = rig.setOutput(a.key, a.value);
      return { text: `${r.key} = ${JSON.stringify(r.value)}`, data: r };
    }
    case 'decision_record': {
      const r = rig.recordDecision({ question: a.question, chosen: a.chosen, options: a.options || [], rationale: a.rationale, reversibility: a.reversibility, confidence: a.confidence ?? 1 });
      return { text: r.message, data: { id: r.id, status: r.status, rule: r.rule } };
    }
    case 'memory_write': {
      const r = rig.writeMemory({ content: a.content, kind: a.kind, scope: a.scope, key: a.key ?? null, tags: a.tags || [] });
      return { text: `Remembered ${r.id}${r.supersedes ? ` (supersedes ${r.supersedes})` : ''}.`, data: r };
    }
    case 'memory_recall': {
      const rows = rig.recall({ query: a.query, scopes: a.scope ? [a.scope] : undefined, kind: a.kind, limit: a.limit ?? 10 });
      return { text: rows.length ? rows.map((m) => `- [${m.id}] (${m.kind}, ${m.scope}) ${m.content}`).join('\n') : 'No matching memories.', data: { memories: rows } };
    }
    case 'artifact_render': {
      const r = rig.renderArtifact(a.name);
      return { text: `${r.unchanged ? 'Unchanged' : 'Rendered'} ${r.path} (sha256 ${r.sha256.slice(0, 12)}).`, data: r };
    }
    case 'ledger_query': {
      const r = rig.queryLedger({ runId: a.run_id, kind: a.kind, text: a.text, after: a.after ?? 0, limit: a.limit ?? 30 });
      return {
        text: r.events.length ? `${r.events.map((e) => `#${e.seq} ${e.createdAt} ${e.kind}${e.runId ? ` [${e.runId}]` : ''} ${truncate(JSON.stringify(e.payload), 300)}`).join('\n')}\n(next: after=${r.next})` : 'No events.',
        data: { next: r.next, count: r.events.length },
      };
    }
    default:
      throw new Error(`Unknown tool "${name}". Available: ${TOOLS.map((t) => t.name).join(', ')}.`);
  }
}
