// Small, dependency-free helpers shared across looprig.
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const GENESIS = '0'.repeat(64);

export function sha256(input) {
  return createHash('sha256').update(input).digest('hex');
}

/** Stable JSON: sorted keys, undefined dropped, functions fingerprinted. Same value → same bytes. */
export function canonical(value) {
  return JSON.stringify(sortDeep(value));
}

function sortDeep(v) {
  if (typeof v === 'function') return `fn:${sha256(v.toString()).slice(0, 16)}`;
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) {
      if (v[k] !== undefined) out[k] = sortDeep(v[k]);
    }
    return out;
  }
  return v;
}

export function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
}

/** Wall clock, overridable with LOOPRIG_NOW for reproducible tests. */
export function now() {
  return process.env.LOOPRIG_NOW || new Date().toISOString();
}

export function toPosix(p) {
  return p.split(path.sep).join('/').replace(/\\/g, '/');
}

export function readText(p) {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

export function writeText(p, content) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}

export function lf(s) {
  return String(s).replace(/\r\n?/g, '\n');
}

export function truncate(s, max) {
  s = String(s ?? '');
  return s.length <= max ? s : `${s.slice(0, max - 20)}\n… [truncated ${s.length - max + 20} chars]`;
}

export function tailLines(s, n) {
  const lines = lf(s ?? '').trimEnd().split('\n');
  return lines.length <= n ? lines.join('\n') : `… (${lines.length - n} earlier lines)\n${lines.slice(-n).join('\n')}`;
}

export function parseJsonSafe(s, fallback = null) {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
}

/** An error whose message is written as a prompt: what went wrong, and what to do instead. */
export class RigError extends Error {
  constructor(message, { code = 'E_LOOPRIG', hint } = {}) {
    super(hint ? `${message}\n→ ${hint}` : message);
    this.code = code;
  }
}

// ---------------------------------------------------------------- globbing

/** Convert a glob (`**`, `*`, `?`, `{a,b}`) to an anchored RegExp over posix paths. */
export function globToRegExp(glob) {
  const g = toPosix(glob).replace(/^\.\//, '');
  let re = '';
  for (let i = 0; i < g.length; ) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        if (g[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 3;
        } else {
          re += '.*';
          i += 2;
        }
        continue;
      }
      re += '[^/]*';
      i++;
      continue;
    }
    if (c === '?') {
      re += '[^/]';
      i++;
      continue;
    }
    if (c === '{') {
      const end = g.indexOf('}', i);
      if (end > i) {
        const alts = g
          .slice(i + 1, end)
          .split(',')
          .map((a) => a.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*'));
        re += `(?:${alts.join('|')})`;
        i = end + 1;
        continue;
      }
    }
    re += c.replace(/[.+^$()|[\]\\{}]/g, '\\$&');
    i++;
  }
  return new RegExp(`^${re}$`);
}

const SKIP_DIRS = new Set(['.git', 'node_modules', '.hg', '.svn']);

/** Walk files under root (posix, relative, sorted). Skips VCS dirs, node_modules and looprig state. */
export function walkFiles(root) {
  const out = [];
  const visit = (dir, rel) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name) || r === '.looprig/state') continue;
        visit(path.join(dir, e.name), r);
      } else if (e.isFile()) {
        out.push(r);
      }
    }
  };
  visit(root, '');
  return out.sort();
}

export function matchFiles(root, patterns) {
  const res = [].concat(patterns).map(globToRegExp);
  return walkFiles(root).filter((f) => res.some((r) => r.test(f)));
}

export function hashFiles(root, patterns) {
  const map = {};
  for (const f of matchFiles(root, patterns)) {
    map[f] = sha256(fs.readFileSync(path.join(root, f)));
  }
  return map;
}
