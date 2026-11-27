// Memory: what the repo has learned, held outside any harness.
//
// Scopes: "repo", "loop:<name>", "path:<glob>". Writing with a `key` supersedes
// the previous active memory with the same scope+key, so facts can be corrected
// without deleting history (the ledger keeps every version).
import { tx } from './db.js';
import { appendEvent } from './ledger.js';
import { RigError, newId, now, parseJsonSafe } from './util.js';

export const MEMORY_KINDS = ['fact', 'correction', 'decision', 'learning', 'preference', 'warning'];

export function writeMemory(db, { content, kind = 'fact', scope = 'repo', key = null, tags = [], sourceRun = null, actor = 'looprig' }) {
  if (!content || !String(content).trim()) throw new RigError('Memory content is empty.', { hint: 'Write one self-contained sentence a future session can act on.' });
  if (!MEMORY_KINDS.includes(kind)) throw new RigError(`Unknown memory kind "${kind}".`, { hint: `Use one of: ${MEMORY_KINDS.join(', ')}.` });
  if (!/^(repo|loop:[a-z][a-z0-9-]*|path:.+)$/.test(scope)) throw new RigError(`Invalid memory scope "${scope}".`, { hint: 'Use "repo", "loop:<name>" or "path:<glob>".' });
  tags = [].concat(tags || []).map(String).filter(Boolean).sort();
  return tx(db, () => {
    const id = newId('m');
    const prev = key ? db.prepare('SELECT id FROM memories WHERE scope = ? AND key = ? AND superseded_by IS NULL').get(scope, key) : null;
    const ev = appendEvent(db, {
      runId: sourceRun,
      kind: 'memory.written',
      actor,
      payload: { id, scope, kind, key, content: String(content).trim(), tags, supersedes: prev?.id ?? null },
    });
    db.prepare(
      `INSERT INTO memories (id, scope, kind, key, content, tags, source_run, superseded_by, event_seq, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    ).run(id, scope, kind, key, String(content).trim(), JSON.stringify(tags), sourceRun, ev.seq, now());
    db.prepare('INSERT INTO memories_fts (memory_id, key, content, tags) VALUES (?, ?, ?, ?)').run(id, key || '', String(content).trim(), tags.join(' '));
    if (prev) db.prepare('UPDATE memories SET superseded_by = ? WHERE id = ?').run(id, prev.id);
    return { id, supersedes: prev?.id ?? null, seq: ev.seq };
  });
}

/** Recall active memories. With `query`, ranked by BM25 over key/content/tags; otherwise most recent first. */
export function recallMemories(db, { query, scopes, kind, limit = 10 } = {}) {
  const where = ['m.superseded_by IS NULL'];
  const args = [];
  if (scopes?.length) {
    where.push(`m.scope IN (${scopes.map(() => '?').join(', ')})`);
    args.push(...scopes);
  }
  if (kind) {
    where.push('m.kind = ?');
    args.push(kind);
  }
  limit = Math.min(Math.max(1, limit), 100);
  const tokens = String(query || '').toLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) || [];
  let rows;
  if (tokens.length) {
    const match = [...new Set(tokens)].slice(0, 24).map((t) => `"${t}"`).join(' OR ');
    rows = db
      .prepare(
        `SELECT m.*, bm25(memories_fts) AS score FROM memories_fts
         JOIN memories m ON m.id = memories_fts.memory_id
         WHERE memories_fts MATCH ? AND ${where.join(' AND ')}
         ORDER BY score, m.event_seq DESC LIMIT ?`,
      )
      .all(match, ...args, limit);
  } else {
    rows = db.prepare(`SELECT m.* FROM memories m WHERE ${where.join(' AND ')} ORDER BY m.event_seq DESC LIMIT ?`).all(...args, limit);
  }
  return rows.map((r) => ({
    id: r.id,
    scope: r.scope,
    kind: r.kind,
    key: r.key,
    content: r.content,
    tags: parseJsonSafe(r.tags, []),
    sourceRun: r.source_run,
    createdAt: r.created_at,
  }));
}
