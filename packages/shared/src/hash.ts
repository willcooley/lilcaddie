import {createHash} from 'node:crypto';

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue =
  JsonPrimitive | readonly JsonValue[] | {readonly [key: string]: JsonValue};

export const GENESIS_HASH = '0'.repeat(64);

export function sha256(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

/**
 * Stable JSON: object keys sorted, `undefined` dropped, functions replaced by
 * a fingerprint of their source. Equal values always produce equal bytes,
 * which is what hash chains and deterministic artifacts depend on.
 */
export function canonicalJson(value: unknown): string {
  const normalized = normalize(value);
  // JSON.stringify returns undefined (not a string) for a top-level undefined
  // or symbol, although its type says `string`. Map both to JSON null so this
  // function always returns valid JSON.
  if (normalized === undefined || typeof normalized === 'symbol') return 'null';
  return JSON.stringify(normalized);
}

function normalize(value: unknown): unknown {
  if (typeof value === 'function') {
    return `fn:${sha256(value.toString()).slice(0, 16)}`;
  }
  if (Array.isArray(value)) return value.map(normalize);
  if (value instanceof Date) return value.toISOString();
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)
    );
    for (const [key, v] of entries) {
      if (v !== undefined) out[key] = normalize(v);
    }
    return out;
  }
  if (typeof value === 'bigint') return value.toString();
  return value;
}
