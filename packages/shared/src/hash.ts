import {createHash} from 'node:crypto';

import {LilCaddieError} from './errors.js';

export const GENESIS_HASH = '0'.repeat(64);

export function sha256(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

export function canonicalJson(value: unknown): string {
  const normalized = normalize(value, '$');
  if (normalized === undefined || typeof normalized === 'symbol') return 'null';
  return JSON.stringify(normalized);
}

export function describeValue(value: unknown): string {
  try {
    return canonicalJson(value);
  } catch {
    return typeof value === 'number'
      ? String(value)
      : Object.prototype.toString.call(value);
  }
}

function unrepresentable(what: string, where: string): never {
  throw new LilCaddieError(
    `${what} at ${where} has no canonical JSON form, so it cannot be recorded or hashed.`,
    {
      code: 'E_INVALID_INPUT',
      hint: 'Use null or a string for a number that is not finite, and a plain object or an array instead of a Map or a Set.',
    }
  );
}

function normalize(value: unknown, where: string): unknown {
  if (typeof value === 'function') {
    return `fn:${sha256(value.toString()).slice(0, 16)}`;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    unrepresentable(String(value), where);
  }
  if (Array.isArray(value)) {
    return value.map((item, index) => normalize(item, `${where}[${index}]`));
  }
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Map) unrepresentable('A Map', where);
  if (value instanceof Set) unrepresentable('A Set', where);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)
    );
    for (const [key, v] of entries) {
      if (v === undefined) continue;
      Object.defineProperty(out, key, {
        value: normalize(v, `${where}.${key}`),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  }
  if (typeof value === 'bigint') return value.toString();
  return value;
}
