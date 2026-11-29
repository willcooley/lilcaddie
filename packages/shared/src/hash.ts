/**
 * Hashing primitives. Deterministic: same input, same bytes, same hash.
 */
import {createHash} from 'node:crypto';

import {LooprigError} from './errors.js';

export const GENESIS_HASH = '0'.repeat(64);

export function sha256(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

/**
 * Stable JSON: object keys sorted, `undefined` dropped, functions replaced by
 * a fingerprint of their source. Equal values always produce equal bytes,
 * which is what hash chains and deterministic artifacts depend on.
 *
 * Different values must also produce different bytes, so a value JSON cannot
 * represent is refused rather than quietly turned into another one:
 * `JSON.stringify` writes `NaN` and `Infinity` as `null`, and a `Map` or `Set`
 * as `{}`, and each would then hash the same as the value it was mistaken for.
 *
 * @throws LooprigError `E_INVALID_INPUT` for a non-finite number, a `Map` or a
 *     `Set`, anywhere in `value`. The message says where.
 */
export function canonicalJson(value: unknown): string {
  const normalized = normalize(value, '$');
  // JSON.stringify returns undefined (not a string) for a top-level undefined
  // or symbol, although its type says `string`. Map both to JSON null so this
  // function always returns valid JSON.
  if (normalized === undefined || typeof normalized === 'symbol') return 'null';
  return JSON.stringify(normalized);
}

/**
 * A value as text for a message: its canonical JSON, or a plain description
 * where it has none. Never throws, so it is safe on a value that is being
 * reported precisely because it is malformed. Never hash the result.
 */
export function describeValue(value: unknown): string {
  try {
    return canonicalJson(value);
  } catch {
    // The value has no canonical form; say what it is instead.
    return typeof value === 'number'
      ? String(value)
      : Object.prototype.toString.call(value);
  }
}

function unrepresentable(what: string, where: string): never {
  throw new LooprigError(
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
      // Defined, not assigned: assigning to `__proto__` would set the
      // object's prototype and the key would be gone from what is hashed,
      // so two different values would have the same canonical form.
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
