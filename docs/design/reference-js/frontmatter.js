// Frontmatter for SKILL.md, commands and artifact templates.
//
// A small YAML subset: scalars, quoted strings, inline lists, block lists,
// one level of nested maps, and | / > block scalars. Enough for Agent Skills
// frontmatter without taking a YAML dependency.
import { lf } from './util.js';

export function splitFrontmatter(text) {
  text = lf(text);
  if (!text.startsWith('---\n')) return { data: {}, body: text, raw: '' };
  const end = text.indexOf('\n---', 3);
  if (end === -1) return { data: {}, body: text, raw: '' };
  const raw = text.slice(4, end + 1);
  let bodyStart = end + 4;
  if (text[bodyStart] === '\n') bodyStart++;
  return { data: parseYamlLite(raw), body: text.slice(bodyStart), raw };
}

export function parseYamlLite(src) {
  const lines = lf(src).split('\n');
  let i = 0;
  const indentOf = (l) => l.match(/^ */)[0].length;
  const blank = (l) => /^\s*$/.test(l) || /^\s*#/.test(l);
  const skipBlank = () => {
    while (i < lines.length && blank(lines[i])) i++;
  };

  function parseMap(indent) {
    const obj = {};
    for (;;) {
      skipBlank();
      if (i >= lines.length) break;
      const line = lines[i];
      const ind = indentOf(line);
      if (ind < indent) break;
      const m = line.slice(ind).match(/^([^:]+?):(?:[ \t]+(.*?))?[ \t]*$/);
      if (ind > indent || !m) {
        i++;
        continue;
      }
      const key = unquote(m[1].trim());
      const rest = (m[2] ?? '').trim();
      i++;
      if (/^[|>][-+]?$/.test(rest)) {
        obj[key] = parseBlockScalar(indent, rest[0]);
      } else if (rest === '') {
        skipBlank();
        const next = lines[i];
        if (next !== undefined && /^\s*-( |$)/.test(next) && indentOf(next) >= indent) obj[key] = parseList(indentOf(next));
        else if (next !== undefined && indentOf(next) > indent) obj[key] = parseMap(indentOf(next));
        else obj[key] = null;
      } else {
        obj[key] = parseScalar(rest);
      }
    }
    return obj;
  }

  function parseList(indent) {
    const arr = [];
    for (;;) {
      skipBlank();
      if (i >= lines.length) break;
      const l = lines[i];
      if (indentOf(l) !== indent || !/^\s*-( |$)/.test(l)) break;
      arr.push(parseScalar(l.trim().slice(1).trim()));
      i++;
    }
    return arr;
  }

  function parseBlockScalar(indent, style) {
    const out = [];
    let blockIndent = null;
    while (i < lines.length) {
      const l = lines[i];
      if (/^\s*$/.test(l)) {
        out.push('');
        i++;
        continue;
      }
      const ind = indentOf(l);
      if (ind <= indent) break;
      if (blockIndent === null) blockIndent = ind;
      out.push(l.slice(Math.min(ind, blockIndent)));
      i++;
    }
    while (out.length && out[out.length - 1] === '') out.pop();
    if (style === '|') return out.join('\n');
    return out
      .join('\n')
      .split(/\n{2,}/)
      .map((p) => p.replace(/\n/g, ' '))
      .join('\n');
  }

  return parseMap(0);
}

function unquote(s) {
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return s.slice(1, -1);
  return s;
}

function parseScalar(s) {
  if (s === '') return '';
  if (s[0] === '"') {
    try {
      return JSON.parse(s.slice(0, s.lastIndexOf('"') + 1));
    } catch {
      return s.slice(1, -1);
    }
  }
  if (s[0] === "'") return s.slice(1, s.lastIndexOf("'")).replace(/''/g, "'");
  if (s[0] === '[' && s.includes(']')) {
    return splitTopLevel(s.slice(1, s.lastIndexOf(']')))
      .map((x) => parseScalar(x.trim()))
      .filter((x) => x !== '');
  }
  const c = s.replace(/\s+#.*$/, '');
  if (/^(true|false)$/i.test(c)) return c.toLowerCase() === 'true';
  if (/^(null|~)$/.test(c)) return null;
  if (/^-?\d+(\.\d+)?$/.test(c)) return Number(c);
  return c;
}

function splitTopLevel(s) {
  const parts = [];
  let cur = '';
  let q = null;
  for (const ch of s) {
    if (q) {
      cur += ch;
      if (ch === q) q = null;
    } else if (ch === '"' || ch === "'") {
      q = ch;
      cur += ch;
    } else if (ch === ',') {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  return parts;
}
