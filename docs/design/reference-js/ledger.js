// The ledger: an append-only, hash-chained event log.
//
// hash(n) = sha256(hash(n-1) + "\n" + canonical({seq, run_id, kind, actor, payload, created_at}))
//
// Tampering with any row breaks every hash after it; `looprig ledger verify` finds it.
// The chain is global (one per store) so verification is a single linear scan.
import { GENESIS, canonical, now, sha256, parseJsonSafe } from './util.js';

export function appendEvent(db, { runId = null, kind, actor = 'looprig', payload = {}, idemKey = null }) {
  if (idemKey) {
    const existing = db.prepare('SELECT * FROM events WHERE idem_key = ?').get(idemKey);
    if (existing) return rowToEvent(existing);
  }
  const last = db.prepare('SELECT seq, hash FROM events ORDER BY seq DESC LIMIT 1').get();
  const seq = last ? last.seq + 1 : 1;
  const prevHash = last ? last.hash : GENESIS;
  const createdAt = now();
  const hash = chainHash(prevHash, { seq, run_id: runId, kind, actor, payload, created_at: createdAt });
  db.prepare(
    `INSERT INTO events (seq, run_id, kind, actor, payload, created_at, prev_hash, hash, idem_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(seq, runId, kind, actor, canonical(payload), createdAt, prevHash, hash, idemKey);
  return { seq, runId, kind, actor, payload, createdAt, prevHash, hash };
}

function chainHash(prevHash, body) {
  return sha256(`${prevHash}\n${canonical(body)}`);
}

export function verifyChain(db) {
  let prev = GENESIS;
  let expectedSeq = 1;
  let count = 0;
  for (const row of db.prepare('SELECT * FROM events ORDER BY seq').iterate()) {
    count++;
    const problem =
      row.seq !== expectedSeq
        ? `sequence gap: expected ${expectedSeq}, found ${row.seq}`
        : row.prev_hash !== prev
          ? 'prev_hash does not match the previous event'
          : chainHash(prev, {
                seq: row.seq,
                run_id: row.run_id,
                kind: row.kind,
                actor: row.actor,
                payload: JSON.parse(row.payload),
                created_at: row.created_at,
              }) !== row.hash
            ? 'content does not match its hash (edited after write)'
            : null;
    if (problem) return { ok: false, count, brokenAt: row.seq, problem };
    prev = row.hash;
    expectedSeq++;
  }
  return { ok: true, count, head: prev };
}

export function rowToEvent(row) {
  return {
    seq: row.seq,
    runId: row.run_id,
    kind: row.kind,
    actor: row.actor,
    payload: parseJsonSafe(row.payload, {}),
    createdAt: row.created_at,
    prevHash: row.prev_hash,
    hash: row.hash,
  };
}

/**
 * Query the ledger. `after` is a seq cursor: pass the last seq you saw to page forward.
 * `text` matches against kind and payload (substring).
 */
export function queryEvents(db, { runId, kind, text, after = 0, limit = 50 } = {}) {
  const where = ['seq > ?'];
  const args = [after];
  if (runId) {
    where.push('run_id = ?');
    args.push(runId);
  }
  if (kind) {
    where.push(kind.endsWith('*') ? 'kind LIKE ?' : 'kind = ?');
    args.push(kind.endsWith('*') ? `${kind.slice(0, -1)}%` : kind);
  }
  if (text) {
    where.push('(payload LIKE ? OR kind LIKE ?)');
    args.push(`%${text}%`, `%${text}%`);
  }
  args.push(Math.min(Math.max(1, limit), 500));
  const rows = db.prepare(`SELECT * FROM events WHERE ${where.join(' AND ')} ORDER BY seq LIMIT ?`).all(...args);
  const events = rows.map(rowToEvent);
  return { events, next: events.length ? events[events.length - 1].seq : after };
}
