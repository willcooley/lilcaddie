// A deliberately tiny, deterministic template language for artifacts.
//
//   {{path.to.value}}          value (objects → JSON, arrays of scalars → comma list)
//   {{value | json}}           filters: json, len, upper, lower, trim, mark (truthy → "x"), passfail
//   {{#each list}}…{{/each}}   iterate; inside, fields resolve against the item first, {{this}}, {{@index}}, {{@number}}
//   {{#if x}}…{{else}}…{{/if}} and {{#unless x}}…{{/unless}}
//
// No clock, no randomness, no I/O: output depends only on (template, data).
import { canonical } from './util.js';

const TOKEN = /\{\{\s*([#/]?)\s*([^}]*?)\s*\}\}/g;

export function renderTemplate(src, data) {
  return renderNodes(parse(String(src)), [data]);
}

function parse(src) {
  const root = { kind: 'root', main: [] };
  root.target = root.main;
  const stack = [root];
  let last = 0;
  for (const m of src.matchAll(TOKEN)) {
    const top = stack[stack.length - 1];
    if (m.index > last) top.target.push({ t: 'text', v: src.slice(last, m.index) });
    last = m.index + m[0].length;
    const [, sigil, body] = m;
    if (sigil === '#') {
      const [kind, ...rest] = body.split(/\s+/);
      if (!['each', 'if', 'unless'].includes(kind)) throw new Error(`template: unknown block "{{#${kind}}}"`);
      const node = { t: 'block', kind, path: rest.join(' '), main: [], alt: [] };
      node.target = node.main;
      top.target.push(node);
      stack.push(node);
    } else if (sigil === '/') {
      if (top === root || top.kind !== body) throw new Error(`template: unexpected "{{/${body}}}"`);
      stack.pop();
    } else if (body === 'else') {
      if (top === root) throw new Error('template: "{{else}}" outside a block');
      top.target = top.alt;
    } else {
      top.target.push({ t: 'var', expr: body });
    }
  }
  if (stack.length > 1) throw new Error(`template: unclosed "{{#${stack[stack.length - 1].kind}}}"`);
  if (last < src.length) root.main.push({ t: 'text', v: src.slice(last) });
  return root.main;
}

function renderNodes(nodes, scope) {
  let out = '';
  for (const n of nodes) {
    if (n.t === 'text') out += n.v;
    else if (n.t === 'var') out += format(evalExpr(n.expr, scope));
    else {
      const v = lookup(n.path, scope);
      if (n.kind === 'each') {
        const list = Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : [];
        if (list.length === 0) out += renderNodes(n.alt, scope);
        list.forEach((item, i) => {
          out += renderNodes(n.main, [...scope, { '@index': i, '@number': i + 1 }, item]);
        });
      } else {
        const truthy = Array.isArray(v) ? v.length > 0 : Boolean(v);
        out += renderNodes((n.kind === 'if') === truthy ? n.main : n.alt, scope);
      }
    }
  }
  return out;
}

function evalExpr(expr, scope) {
  const [path, ...filters] = expr.split('|').map((s) => s.trim());
  let v = lookup(path, scope);
  for (const f of filters) v = applyFilter(f, v);
  return v;
}

function applyFilter(f, v) {
  switch (f) {
    case 'json':
      return canonical(v ?? null);
    case 'len':
      return Array.isArray(v) || typeof v === 'string' ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0;
    case 'upper':
      return String(v ?? '').toUpperCase();
    case 'lower':
      return String(v ?? '').toLowerCase();
    case 'trim':
      return String(v ?? '').trim();
    case 'mark':
      return v ? 'x' : ' ';
    case 'passfail':
      return v ? 'PASS' : 'FAIL';
    default:
      throw new Error(`template: unknown filter "${f}"`);
  }
}

function lookup(path, scope) {
  if (path === 'this' || path === '.') return scope[scope.length - 1];
  const parts = path.split('.');
  for (let i = scope.length - 1; i >= 0; i--) {
    const frame = scope[i];
    if (frame && typeof frame === 'object' && parts[0] in frame) {
      return parts.reduce((acc, k) => (acc == null ? undefined : acc[k]), frame);
    }
  }
  return undefined;
}

function format(v) {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.every((x) => x === null || typeof x !== 'object') ? v.join(', ') : canonical(v);
  if (typeof v === 'object') return canonical(v);
  return String(v);
}
