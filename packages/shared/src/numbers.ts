/** Checks on numbers that arrive from outside: a command line, a tool call. */
import {LooprigError} from './errors.js';

/**
 * Returns `value` if it is a whole number.
 *
 * `NaN` is what `Number('abc')` gives, and SQLite reads it as "no limit", so
 * a count that is not a whole number is refused rather than passed on.
 *
 * @throws LooprigError `E_INVALID_INPUT`.
 */
export function requireWhole(value: number, name: string): number {
  if (!Number.isInteger(value)) {
    throw new LooprigError(
      `${name} must be a whole number, got ${String(value)}.`,
      {code: 'E_INVALID_INPUT', hint: 'Pass a whole number such as 20.'}
    );
  }
  return value;
}

/**
 * The size of one page of results: `requested` held between 1 and `max`, or
 * `fallback` when nothing was requested.
 *
 * @throws LooprigError `E_INVALID_INPUT` if `requested` is not a whole number.
 */
export function pageLimit(
  requested: number | undefined,
  fallback: number,
  max: number
): number {
  if (requested === undefined) return fallback;
  return Math.min(Math.max(1, requireWhole(requested, 'limit')), max);
}
