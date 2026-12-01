import {LilCaddieError} from './errors.js';

export function requireWhole(value: number, name: string): number {
  if (!Number.isInteger(value)) {
    throw new LilCaddieError(
      `${name} must be a whole number, got ${String(value)}.`,
      {code: 'E_INVALID_INPUT', hint: 'Pass a whole number such as 20.'}
    );
  }
  return value;
}

export function pageLimit(
  requested: number | undefined,
  fallback: number,
  max: number
): number {
  if (requested === undefined) return fallback;
  return Math.min(Math.max(1, requireWhole(requested, 'limit')), max);
}
